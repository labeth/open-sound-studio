// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// WebUSB stand-in for an HX Stomp 3.80.0 unit (STAND-IN ONLY — NOT real hardware).
// Simulates all three USB stages of hxtra's RAM run:
//   1. Line 6 HX Stomp bulk message stream on port 0xEF (0x0E41:0x4246 -> EnterUpdateMode)
//   2. LPC4350 ROM DFU 1.1 loader (0x1FC9:0x000C -> receives firmware-ramboot.dfu)
//   3. hxtra RAM loader (0x1209:0x0001 -> REQ_INFO, REQ_EMMC_CRC, REQ_ADDR/DATA/CRC, REQ_GO)
// Captures every byte written to simulated SDRAM so tests can verify exact bytes and hand them
// to the Stage (c) HX Stomp simulator.

import {
  crc32,
  parseIn,
  RB,
  type UsbControlSetupLike,
  type UsbDeviceLike,
  type UsbFilter,
  type UsbHostLike,
  type UsbTransferInResultLike,
  type UsbTransferOutResultLike,
} from "./ramrun.ts";

export type StandInPhase = "line6" | "dfu" | "loader" | "running";

export interface StompStandInOptions {
  /** Initial USB phase (default "line6": running stock HX Stomp). */
  initialPhase?: StandInPhase;
  /** Map of `${firstSector}:${count}` -> expected stock eMMC CRC-32; if omitted, echoes valid CRC for known checks. */
  emmcCrcs?: ReadonlyMap<string, number>;
  /** Force an eMMC CRC mismatch (for error-path tests). */
  corruptEmmc?: boolean;
  /** Force a DFU error status (for error-path tests). */
  failDfu?: boolean;
}

const LOCAL = 0x1001;
const REMOTE = 0x03ef;
const F_SYN = 0x01;
const F_DATA = 0x04;
const F_WIN = 0x08;

function concatBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(n));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function leWords(list: readonly number[]): Uint8Array {
  const b = new Uint8Array(4 * list.length);
  const v = new DataView(b.buffer);
  list.forEach((w, i) => v.setUint32(4 * i, w >>> 0, true));
  return b;
}

function pad4(b: Uint8Array): Uint8Array {
  return b.length % 4 ? concatBytes([b, new Uint8Array(4 - (b.length % 4))]) : b;
}

function toUint8(data?: BufferSource): Uint8Array {
  if (!data) return new Uint8Array(0);
  return data instanceof ArrayBuffer
    ? new Uint8Array(data)
    : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function aaReply(cmd: number): { flags: number; body: Uint8Array; enterDfu?: boolean } | null {
  if (cmd === 1) return { flags: F_DATA, body: new Uint8Array([1, 4, 4, 4]) };
  if (cmd === 3) return { flags: F_DATA, body: new Uint8Array(36) };
  if (cmd === 2) return { flags: F_DATA, body: leWords([0]), enterDfu: true };
  return null;
}

function isSelectSvc3(d: Uint8Array): boolean {
  if (d.length !== 9 || d[0] !== 0) return false;
  return d[2] === 3 && d[8] === 3;
}

function isVersionHello(d: Uint8Array): boolean {
  return d.length === 10 && d[0] === 1 && d[4] === 2;
}

function line6DataReply(d: Uint8Array): { flags: number; body: Uint8Array; enterDfu?: boolean } | null {
  if (isSelectSvc3(d)) return { flags: F_WIN, body: new Uint8Array(0) };
  if (isVersionHello(d)) return { flags: F_DATA, body: concatBytes([leWords([1, 2]), new Uint8Array(2)]) };
  return d.length === 4 && d[0] === 0xaa ? aaReply(d[3]) : null;
}

function buildLoaderInfoPacket(): DataView {
  const buf = new Uint8Array(64);
  buf.set([0x52, 0x41, 0x4d, 0x42], 0);
  const v = new DataView(buf.buffer);
  const fields = [
    RB.VERSION,
    3,
    204,
    102,
    0,
    7_733_248,
    0,
    RB.HOOK_BASE,
    RB.STAGE_BASE,
    RB.DESC,
    RB.FREE_END,
    RB.CHUNK,
  ];
  fields.forEach((x, i) => v.setUint32(4 + 4 * i, x >>> 0, true));
  return v;
}

/** Named WebUSB stand-in for an HX Stomp 3.80.0 unit during RAM-run testing. */
export class StompUsbStandIn implements UsbHostLike {
  readonly kind = "StompUsbStandIn (simulated WebUSB unit stand-in, not physical hardware)";
  phase: StandInPhase;
  dfuImage = new Uint8Array(0);
  readonly sdramWrites = new Map<number, Uint8Array>();
  readonly stagesSeen: StandInPhase[] = [];
  emmcChecksVerified = 0;
  goTriggered = false;

  private readonly emmcCrcs?: ReadonlyMap<string, number>;
  private readonly corruptEmmc: boolean;
  private readonly failDfu: boolean;
  private currentDevice: UsbDeviceLike | null = null;

  constructor(opts: StompStandInOptions = {}) {
    this.phase = opts.initialPhase ?? "line6";
    this.emmcCrcs = opts.emmcCrcs;
    this.corruptEmmc = opts.corruptEmmc ?? false;
    this.failDfu = opts.failDfu ?? false;
    this.currentDevice = this.makeDevice(this.phase);
  }

  private transition(next: StandInPhase): void {
    this.phase = next;
    this.stagesSeen.push(next);
    this.currentDevice = next === "running" ? null : this.makeDevice(next);
  }

  async getDevices(): Promise<UsbDeviceLike[]> {
    return this.currentDevice ? [this.currentDevice] : [];
  }

  async requestDevice({ filters }: { filters: UsbFilter[] }): Promise<UsbDeviceLike> {
    if (
      this.currentDevice &&
      filters.some((f) => f.vendorId === this.currentDevice!.vendorId && f.productId === this.currentDevice!.productId)
    ) {
      return this.currentDevice;
    }
    throw new Error("StompUsbStandIn: no matching simulated USB device present");
  }

  private makeDevice(phase: StandInPhase): UsbDeviceLike {
    if (phase === "line6") return this.makeLine6Device();
    if (phase === "dfu") return this.makeDfuDevice();
    return this.makeLoaderDevice();
  }

  private makeLine6Device(): UsbDeviceLike {
    let txSeq = 1;
    const outQueue: Uint8Array[] = [];
    let pendingWaiter: ((buf: Uint8Array) => void) | null = null;
    let closed = false;
    let enteredDfu = false;

    const pushReply = (flags: number, data: Uint8Array) => {
      const sh = leWords([(flags << 24) | (txSeq << 8), 0x4000]);
      const isSyn = (flags & F_SYN) !== 0;
      const body = isSyn ? concatBytes([leWords([512 << 16]), sh, data]) : concatBytes([sh, data]);
      const type = isSyn ? 2 : 1;
      const msg = pad4(concatBytes([leWords([(type << 28) | (2 << 26) | body.length, REMOTE | (LOCAL << 16)]), body]));
      txSeq = (txSeq + 1) & 0xff;
      if (pendingWaiter) {
        const w = pendingWaiter;
        pendingWaiter = null;
        w(msg);
      } else {
        outQueue.push(msg);
      }
    };

    const handleMsg = (flags: number | null, data: Uint8Array) => {
      if (flags === null) return;
      if (flags & F_SYN) {
        pushReply(F_SYN, new Uint8Array(0));
        return;
      }
      if (!(flags & F_DATA)) return;
      const rep = line6DataReply(data);
      if (!rep) return;
      if (rep.enterDfu) enteredDfu = true;
      pushReply(rep.flags, rep.body);
    };

    return {
      vendorId: 0x0e41,
      productId: 0x4246,
      configuration: {
        interfaces: [
          {
            interfaceNumber: 0,
            alternate: {
              interfaceClass: 0xff,
              endpoints: [
                { endpointNumber: 1, direction: "out", type: "bulk", packetSize: 512 },
                { endpointNumber: 1, direction: "in", type: "bulk", packetSize: 512 },
              ],
            },
          },
        ],
      },
      async open() {},
      close: async () => {
        closed = true;
        if (enteredDfu) this.transition("dfu");
      },
      async selectConfiguration() {},
      async claimInterface() {},
      async releaseInterface() {},
      async transferIn(): Promise<UsbTransferInResultLike> {
        if (outQueue.length) {
          const b = outQueue.shift()!;
          return { status: "ok", data: new DataView(b.buffer, b.byteOffset, b.byteLength) };
        }
        if (closed) throw new Error("closed");
        return new Promise((resolve, reject) => {
          pendingWaiter = (b) => resolve({ status: "ok", data: new DataView(b.buffer, b.byteOffset, b.byteLength) });
          if (closed) reject(new Error("closed"));
        });
      },
      async transferOut(_ep: number, data: BufferSource): Promise<UsbTransferOutResultLike> {
        for (const m of parseIn(toUint8(data))) handleMsg(m.flags, m.data);
        return { status: "ok" };
      },
      async controlTransferIn() {
        return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
      },
      async controlTransferOut() {
        return { status: "ok" };
      },
    };
  }

  private makeDfuDevice(): UsbDeviceLike {
    const chunks: Uint8Array[] = [];
    let manifested = false;
    return {
      vendorId: 0x1fc9,
      productId: 0x000c,
      configuration: { interfaces: [{ interfaceNumber: 0 }] },
      async open() {},
      close: async () => {
        if (manifested) this.transition("loader");
      },
      async selectConfiguration() {},
      async claimInterface() {},
      async releaseInterface() {},
      async transferIn() {
        return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
      },
      async transferOut() {
        return { status: "ok" };
      },
      controlTransferIn: async (setup: UsbControlSetupLike): Promise<UsbTransferInResultLike> => {
        if (setup.requestType === "standard" && setup.request === 6) {
          const desc = new Uint8Array([9, 0x21, 0x01, 0, 0, 0x00, 0x08, 0x10, 0x01]);
          return { status: "ok", data: new DataView(desc.buffer) };
        }
        const status = this.failDfu ? 0x0b : 0;
        const state = manifested ? 7 : 5;
        const st = new Uint8Array([status, 0, 0, 0, state, 0]);
        return { status: "ok", data: new DataView(st.buffer) };
      },
      controlTransferOut: async (
        setup: UsbControlSetupLike,
        data?: BufferSource,
      ): Promise<UsbTransferOutResultLike> => {
        if (setup.request === 1) {
          const bytes = toUint8(data);
          if (bytes.length === 0) {
            this.dfuImage = concatBytes(chunks);
            manifested = true;
          } else {
            chunks.push(bytes.slice());
          }
        }
        return { status: "ok" };
      },
    };
  }

  private loaderEmmcCrc(setup: UsbControlSetupLike, reqLen: number): DataView {
    const first = (setup.value | (setup.index << 16)) >>> 0;
    let c = this.emmcCrcs?.get(`${first}:${reqLen}`) ?? 0;
    if (this.corruptEmmc) c = (c ^ 0xdead_beef) >>> 0;
    this.emmcChecksVerified++;
    return new DataView(leWords([c, 0]).buffer);
  }

  private makeLoaderDevice(): UsbDeviceLike {
    const st = { curAddr: 0, writeBase: 0, writeParts: [] as Uint8Array[], reqLen: 0 };
    const flushWrite = () => {
      if (st.writeParts.length > 0) {
        this.sdramWrites.set(st.writeBase, concatBytes(st.writeParts));
        st.writeParts = [];
      }
    };
    const handleIn = (setup: UsbControlSetupLike): DataView => {
      if (setup.request === RB.REQ_INFO) return buildLoaderInfoPacket();
      if (setup.request === RB.REQ_EMMC_CRC) return this.loaderEmmcCrc(setup, st.reqLen);
      if (setup.request === RB.REQ_CRC) {
        flushWrite();
        const data = this.sdramWrites.get(st.curAddr);
        const c = data && data.length === st.reqLen ? crc32(data) : 0;
        return new DataView(leWords([c]).buffer);
      }
      throw new Error(`StompUsbStandIn: unknown vendor IN ${setup.request}`);
    };
    const handleOut = (setup: UsbControlSetupLike, data?: BufferSource): void => {
      const arg = (setup.value | (setup.index << 16)) >>> 0;
      if (setup.request === RB.REQ_ADDR) {
        flushWrite();
        st.curAddr = arg;
        st.writeBase = arg;
      } else if (setup.request === RB.REQ_LEN) {
        st.reqLen = arg;
      } else if (setup.request === RB.REQ_DATA && data) {
        const bytes = toUint8(data);
        st.writeParts.push(bytes.slice());
        st.curAddr += bytes.length;
      } else if (setup.request === RB.REQ_GO) {
        flushWrite();
        if (arg !== RB.GO_KEY) throw new Error("bad GO_KEY");
        this.goTriggered = true;
        this.transition("running");
      }
    };

    return {
      vendorId: 0x1209,
      productId: 0x0001,
      configuration: { interfaces: [{ interfaceNumber: 0 }] },
      async open() {},
      async close() {},
      async selectConfiguration() {},
      async claimInterface() {},
      async releaseInterface() {},
      async transferIn() {
        return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
      },
      async transferOut() {
        return { status: "ok" };
      },
      controlTransferIn: async (setup) => ({ status: "ok", data: handleIn(setup) }),
      controlTransferOut: async (setup, data) => {
        handleOut(setup, data);
        return { status: "ok" };
      },
    };
  }
}
