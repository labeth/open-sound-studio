// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra web/ramrun.js (Copyright (C) 2026 Derek Bui, GPL-3.0-or-later;
// ported to TypeScript for open-sound-studio, 2026-12-30).
//
// Run a built HX Stomp firmware from the unit's RAM over WebUSB, writing nothing to eMMC.
// Power-cycling the HX Stomp returns immediately to the installed stock 3.80.0 firmware.

export interface UsbFilter {
  vendorId: number;
  productId: number;
}

export interface UsbEndpointLike {
  endpointNumber: number;
  direction: "in" | "out";
  type: "bulk" | "interrupt" | "isochronous";
  packetSize: number;
}

export interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: readonly UsbEndpointLike[];
}

export interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate?: UsbAlternateLike;
  alternates?: readonly UsbAlternateLike[];
}

export interface UsbConfigurationLike {
  interfaces: readonly UsbInterfaceLike[];
}

export interface UsbTransferInResultLike {
  status?: string;
  data?: DataView;
}

export interface UsbTransferOutResultLike {
  status?: string;
}

export interface UsbControlSetupLike {
  requestType: "standard" | "class" | "vendor";
  recipient: "device" | "interface" | "endpoint" | "other";
  request: number;
  value: number;
  index: number;
}

export interface UsbDeviceLike {
  vendorId: number;
  productId: number;
  configuration?: UsbConfigurationLike | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferIn(endpointNumber: number, length: number): Promise<UsbTransferInResultLike>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<UsbTransferOutResultLike>;
  controlTransferIn(setup: UsbControlSetupLike, length: number): Promise<UsbTransferInResultLike>;
  controlTransferOut(setup: UsbControlSetupLike, data?: BufferSource): Promise<UsbTransferOutResultLike>;
}

export interface UsbHostLike {
  getDevices(): Promise<UsbDeviceLike[]>;
  requestDevice(options: { filters: UsbFilter[] }): Promise<UsbDeviceLike>;
}

export interface RamRunRegion {
  addr: number;
  label: string;
  bytes: Uint8Array;
}

export interface RamRunPlan {
  regions: RamRunRegion[];
  /** Each entry is [firstSector, count, crc32, entryIndex]. */
  checks: [number, number, number, number][];
}

export type RamRunStage = "reboot" | "dfu" | "loader" | "emmc" | "upload" | "start";
export type RamRunAskStage = "dfu" | "loader";
export type RamRunErrorCode = "busy" | "line6" | "dfu" | "loader" | "sdram" | "crc" | "emmc" | "go" | "gone" | "cancel";

export class RamRunError extends Error {
  readonly code: RamRunErrorCode;
  constructor(code: RamRunErrorCode, message: string) {
    super(message);
    this.name = "RamRunError";
    this.code = code;
  }
}

export interface RamRunOptions {
  plan: RamRunPlan;
  loader: Uint8Array;
  usb: UsbHostLike;
  ask(stage: RamRunAskStage): Promise<void>;
  unask?(): void;
  stage?(stage: RamRunStage): void;
  progress?(fraction: number, label: string): void;
  log?(text: string): void;
  sleep?(ms: number): Promise<void>;
  /** Initial drain duration in ms for the Line 6 message stream (default 1000 ms; tests may shorten). */
  drainMs?: number;
  /** Post-service-select pause in ms (default 425 ms; tests may shorten). */
  servicePauseMs?: number;
}

export const LINE6_FILTERS: UsbFilter[] = [
  { vendorId: 0x0e41, productId: 0x4246 },
  { vendorId: 0x0e41, productId: 0x4253 },
];
export const DFU_FILTERS: UsbFilter[] = [{ vendorId: 0x1fc9, productId: 0x000c }];
export const LOADER_FILTERS: UsbFilter[] = [{ vendorId: 0x1209, productId: 0x0001 }];

export const RB = {
  VERSION: 1,
  HOOK_BASE: 0x2900_0000,
  STAGE_BASE: 0x29e0_0000,
  DESC: 0x29ef_f000,
  FREE_END: 0x29f0_0000,
  REQ_INFO: 0x20,
  REQ_ADDR: 0x21,
  REQ_DATA: 0x22,
  REQ_LEN: 0x23,
  REQ_CRC: 0x24,
  REQ_EMMC_CRC: 0x25,
  REQ_GO: 0x26,
  GO_KEY: 0x60b0,
  CHUNK: 4096,
} as const;

function fail(code: RamRunErrorCode, text: string): RamRunError {
  return new RamRunError(code, text);
}

function hex(n: number, w = 8): string {
  return `0x${(n >>> 0).toString(16).padStart(w, "0")}`;
}

function realSleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb8_8320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffff_ffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffff_ffff) >>> 0;
}

function match(dev: UsbDeviceLike, filters: readonly UsbFilter[]): boolean {
  return filters.some((f) => dev.vendorId === f.vendorId && dev.productId === f.productId);
}

// ---- 1. Restart in update mode (Line 6 port 0xEF bulk stream) ----
const LOCAL = 0x1001;
const REMOTE = 0x03ef;
const RX_BUF = 0x1000;
const F_SYN = 0x01;
const F_FIN = 0x02;
const F_DATA = 0x04;
const F_WIN = 0x08;
const F_HB = 0x10;
const F_HBREQ = 0x20;

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(n));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function words(list: readonly number[]): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(new ArrayBuffer(4 * list.length));
  const v = new DataView(b.buffer);
  list.forEach((w, i) => v.setUint32(4 * i, w >>> 0, true));
  return b;
}

function pad4(b: Uint8Array): Uint8Array<ArrayBuffer> {
  return b.length % 4 ? concat([b, new Uint8Array(4 - (b.length % 4))]) : concat([b]);
}

interface ParsedMsg {
  type: number;
  src: number;
  dst: number;
  flags: number | null;
  seq: number;
  window: number;
  mtu?: number;
  data: Uint8Array;
}

export function parseIn(buf: Uint8Array): ParsedMsg[] {
  const out: ParsedMsg[] = [];
  let off = 0;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  while (off + 8 <= buf.length) {
    const w0 = v.getUint32(off, true);
    const w1 = v.getUint32(off + 4, true);
    const type = w0 >>> 28;
    const len = w0 & 0xffff;
    if (off + 8 + len > buf.length) throw fail("line6", "Truncated message from the HX Stomp.");
    const m: ParsedMsg = {
      type,
      src: w1 & 0xffff,
      dst: w1 >>> 16,
      flags: null,
      seq: 0,
      window: 0,
      data: new Uint8Array(0),
    };
    let p = off + 8;
    if (type === 2) {
      m.mtu = v.getUint32(p, true) >>> 16;
      p += 4;
    }
    if (off + 8 + len - p >= 8) {
      const s0 = v.getUint32(p, true);
      m.flags = s0 >>> 24;
      m.seq = (s0 >>> 8) & 0xff;
      m.window = v.getUint32(p + 4, true);
      m.data = buf.slice(p + 8, off + 8 + len);
    }
    out.push(m);
    off += (8 + len + 3) & ~3;
  }
  return out;
}

interface StreamCfg {
  dev: UsbDeviceLike;
  epOut: number;
  epIn: number;
  mtu: number;
  sleep: (ms: number) => Promise<void>;
  log: (text: string) => void;
}

class Line6Stream {
  txSeq = 1;
  rxSeq: number | null = null;
  consumed = 0;
  sent = 0;
  peerWindow = 0;
  rx = new Uint8Array(0);
  queue: Uint8Array[] = [];
  waiter: (() => void) | null = null;
  closed = false;
  lastTx = Date.now();
  constructor(private cfg: StreamCfg) {}

  private wake(): void {
    const w = this.waiter;
    this.waiter = null;
    w?.();
  }

  startReading(): void {
    const next = () => {
      if (this.closed) return;
      this.cfg.dev.transferIn(this.cfg.epIn, this.cfg.mtu).then(
        (r) => {
          if (r.data?.byteLength) {
            this.queue.push(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength).slice());
            this.wake();
          }
          next();
        },
        () => {
          this.closed = true;
          this.wake();
        },
      );
    };
    next();
  }

  next(ms: number): Promise<Uint8Array | null> {
    if (this.queue.length) return Promise.resolve(this.queue.shift()!);
    if (this.closed) return Promise.resolve(null);
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.waiter = null;
        resolve(this.queue.length ? this.queue.shift()! : null);
      };
      this.waiter = finish;
      void this.cfg.sleep(ms).then(finish);
    });
  }

  async send(flags: number, data: Uint8Array | null, what: string): Promise<void> {
    const payload = data ?? new Uint8Array(0);
    const sh = words([(flags << 24) | (this.txSeq << 8), RX_BUF + this.consumed]);
    const isSyn = (flags & F_SYN) !== 0;
    const body = isSyn ? concat([words([(this.cfg.mtu & 0xffff) << 16]), sh, payload]) : concat([sh, payload]);
    const type = isSyn ? 2 : 1;
    const msg = pad4(concat([words([(type << 28) | (2 << 26) | body.length, LOCAL | ((REMOTE & 0x3ff) << 16)]), body]));
    this.txSeq = (this.txSeq + 1) & 0xff;
    this.sent += payload.length;
    this.lastTx = Date.now();
    this.cfg.log(`out ${what}\n`);
    const r = await this.cfg.dev.transferOut(this.cfg.epOut, msg);
    if (r?.status && r.status !== "ok") throw fail("line6", `bulk OUT ${r.status}`);
  }

  private handleSyn(m: ParsedMsg): void {
    if (this.rxSeq !== null) throw fail("line6", "Unexpected SYN from the HX Stomp.");
    this.rxSeq = m.seq;
    this.peerWindow = m.window;
  }

  private advanceSeq(seq: number): void {
    if (this.rxSeq === null) throw fail("line6", "The HX Stomp answered before connecting.");
    if (((seq - this.rxSeq) & 0xff) !== 1) throw fail("line6", "Sequence gap from the HX Stomp.");
    this.rxSeq = seq;
  }

  private isForUs(m: ParsedMsg): boolean {
    return m.flags !== null && (m.src & 0xff) === (REMOTE & 0xff) && m.dst === LOCAL;
  }

  handle(m: ParsedMsg): void {
    if (!this.isForUs(m)) return;
    const flags = m.flags!;
    if (flags & F_SYN) {
      this.handleSyn(m);
      return;
    }
    this.advanceSeq(m.seq);
    if (flags & (F_DATA | F_WIN)) this.peerWindow = m.window;
    if (flags & F_DATA && m.data.length) this.rx = concat([this.rx, m.data]);
    if (flags & F_FIN) throw fail("line6", "The HX Stomp closed the stream and refused the request.");
  }

  async poll(ms: number): Promise<void> {
    const b = await this.next(ms);
    if (b) {
      for (const m of parseIn(b)) this.handle(m);
    }
    if (this.rxSeq !== null && Date.now() - this.lastTx >= 1000) {
      await this.send(F_HB, null, "heartbeat");
    }
  }

  async until(cond: () => boolean, seconds: number, what: string): Promise<void> {
    const end = Date.now() + seconds * 1000;
    while (!cond()) {
      if (Date.now() > end || this.closed) throw fail("line6", `No answer from the HX Stomp (${what}).`);
      await this.poll(100);
    }
  }

  async write(data: Uint8Array, what: string): Promise<void> {
    await this.until(() => this.sent + data.length <= this.peerWindow, 3, "window");
    await this.send(F_DATA, data, what);
  }

  async read(n: number, what: string): Promise<Uint8Array> {
    await this.until(() => this.rx.length >= n, 3, what);
    const out = this.rx.slice(0, n);
    this.rx = this.rx.slice(n);
    this.consumed += n;
    return out;
  }
}

function u16u16u32(a: number, b: number, c: number): Uint8Array {
  const x = new Uint8Array(8);
  const v = new DataView(x.buffer);
  v.setUint16(0, a, true);
  v.setUint16(2, b, true);
  v.setUint32(4, c, true);
  return x;
}

interface InternalOpts {
  plan: RamRunPlan;
  loader: Uint8Array;
  usb: UsbHostLike;
  ask(stage: RamRunAskStage): Promise<void>;
  unask?: () => void;
  stage: (stage: RamRunStage) => void;
  progress: (fraction: number, label: string) => void;
  log: (text: string) => void;
  sleep: (ms: number) => Promise<void>;
  drainMs: number;
  servicePauseMs: number;
}

async function safeClose(dev: UsbDeviceLike): Promise<void> {
  try {
    await dev.close();
  } catch {
    // resetting or already closed
  }
}

function findBulkEndpoints(dev: UsbDeviceLike): { epIn: UsbEndpointLike; epOut: UsbEndpointLike } {
  const intf = dev.configuration?.interfaces.find((i) => i.interfaceNumber === 0);
  const alt = intf && (intf.alternate ?? intf.alternates?.[0]);
  const bulk = alt ? alt.endpoints.filter((e) => e.type === "bulk") : [];
  if (alt?.interfaceClass !== 0xff || bulk.length !== 2) {
    throw fail("line6", "Interface 0 is not the HX Stomp message interface.");
  }
  return {
    epIn: bulk.find((e) => e.direction === "in")!,
    epOut: bulk.find((e) => e.direction === "out")!,
  };
}

async function openLine6Bulk(dev: UsbDeviceLike): Promise<{ epIn: UsbEndpointLike; epOut: UsbEndpointLike }> {
  await dev.open();
  if (!dev.configuration) await dev.selectConfiguration(1);
  const eps = findBulkEndpoints(dev);
  try {
    await dev.claimInterface(0);
  } catch (e) {
    await safeClose(dev);
    const msg = e instanceof Error ? e.message : String(e);
    throw fail("busy", `Cannot claim interface 0 (close HX Edit and Line 6 Updater): ${msg}`);
  }
  return eps;
}

async function drainIncoming(st: Line6Stream, drainMs: number): Promise<void> {
  if (drainMs <= 0) return;
  const end = Date.now() + drainMs;
  while (Date.now() < end && !st.closed) {
    await st.next(100);
    st.queue = [];
  }
}

async function drainAndConnectLine6(st: Line6Stream, o: InternalOpts): Promise<void> {
  st.startReading();
  await drainIncoming(st, o.drainMs);
  await st.send(F_SYN | F_HBREQ, null, "SYN");
  await st.until(() => st.rxSeq !== null, 3, "connect");
  await st.write(concat([u16u16u32(0, 3, 1), new Uint8Array([3])]), "select service 3");
  if (o.servicePauseMs > 0) {
    const t = Date.now() + o.servicePauseMs;
    while (Date.now() < t) await st.poll(50);
  }
}

async function sendEnterUpdateSequence(st: Line6Stream, o: InternalOpts): Promise<void> {
  await st.write(concat([u16u16u32(1, 0, 2), new Uint8Array(2)]), "version");
  const h = await st.read(8, "hello");
  if (new DataView(h.buffer).getUint32(4, true) !== 2) throw fail("line6", "Not the stock update service.");
  await st.read(2, "hello");
  await st.send(F_WIN, null, "window update");
  await st.write(new Uint8Array([0xaa, 0, 0, 1]), "QueryUpdateProtocolInfo");
  const pi = await st.read(4, "protocol info");
  if (pi[0] >= 2 || [pi[1], pi[2], pi[3]].some((x) => x < 1 || x > 4)) {
    throw fail("line6", `Unexpected protocol info ${Array.from(pi).join(" ")}`);
  }
  await st.send(F_WIN, null, "window update");
  await st.write(new Uint8Array([0xaa, 0, 0, 3]), "QueryDeviceInfo");
  await st.read(36, "device info");
  await st.send(F_WIN, null, "window update");
  await st.write(new Uint8Array([0xaa, 0, 0, 2]), "EnterUpdateMode");
  const res = new DataView((await st.read(4, "result")).buffer).getInt32(0, true);
  if (res < 0) throw fail("line6", `The HX Stomp refused update mode (${res}).`);
  o.log("HX Stomp is restarting in update mode.\n");
}

async function rebootToDfu(dev: UsbDeviceLike, o: InternalOpts): Promise<void> {
  const { epIn, epOut } = await openLine6Bulk(dev);
  const st = new Line6Stream({
    dev,
    epOut: epOut.endpointNumber,
    epIn: epIn.endpointNumber,
    mtu: epIn.packetSize,
    sleep: o.sleep,
    log: o.log,
  });
  o.log(
    `Stomp ${hex(dev.productId, 4)}: interface 0, OUT ${epOut.endpointNumber}, IN ${epIn.endpointNumber}, mtu ${epIn.packetSize}\n`,
  );
  try {
    await drainAndConnectLine6(st, o);
    await sendEnterUpdateSequence(st, o);
  } finally {
    st.closed = true;
    try {
      await dev.releaseInterface(0);
    } catch {
      // resetting
    }
    await safeClose(dev);
  }
}

// ---- 2. Boot ROM DFU upload (DFU 1.1) ----
const DNLOAD = 1;
const GETSTATUS = 3;
const CLRSTATUS = 4;
const DNLOAD_IDLE = 5;
const DFU_ERROR = 10;

function dfuSizeFromConfigDesc(b: Uint8Array): number | null {
  for (let i = 0; i + 1 < b.length && b[i]; i += b[i]) {
    if (b[i + 1] === 0x21 && b[i] >= 7) return b[i + 5] | (b[i + 6] << 8);
  }
  return null;
}

async function dfuTransferSize(dev: UsbDeviceLike): Promise<number> {
  try {
    const r = await dev.controlTransferIn(
      { requestType: "standard", recipient: "device", request: 6, value: 0x0200, index: 0 },
      512,
    );
    if (r.data) {
      const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      return dfuSizeFromConfigDesc(b) ?? 2048;
    }
  } catch {
    // fall back
  }
  return 2048;
}

function dfuSetup(request: number, value: number): UsbControlSetupLike {
  return { requestType: "class", recipient: "interface", request, value, index: 0 };
}

async function dfuGetStatus(dev: UsbDeviceLike): Promise<{ status: number; poll: number; state: number }> {
  const r = await dev.controlTransferIn(dfuSetup(GETSTATUS, 0), 6);
  const d = new Uint8Array(r.data!.buffer, r.data!.byteOffset, r.data!.byteLength);
  return { status: d[0], poll: d[1] | (d[2] << 8) | (d[3] << 16), state: d[4] };
}

async function dfuWaitIdle(dev: UsbDeviceLike, block: number, o: InternalOpts): Promise<void> {
  for (;;) {
    const s = await dfuGetStatus(dev);
    if (s.status !== 0) throw fail("dfu", `DFU status ${s.status} (state ${s.state}) at block ${block}`);
    if (s.state === DNLOAD_IDLE) return;
    await o.sleep(Math.max(s.poll, 1));
  }
}

async function dfuLoad(dev: UsbDeviceLike, image: Uint8Array, o: InternalOpts): Promise<void> {
  await dev.open();
  if (!dev.configuration) await dev.selectConfiguration(1);
  await dev.claimInterface(0);
  if ((await dfuGetStatus(dev)).state === DFU_ERROR) {
    await dev.controlTransferOut(dfuSetup(CLRSTATUS, 0));
    await dfuGetStatus(dev);
  }
  const size = await dfuTransferSize(dev);
  o.log(`DFU: ${image.length} bytes in blocks of ${size}\n`);
  let block = 0;
  for (let off = 0; off < image.length; off += size, block++) {
    await dev.controlTransferOut(dfuSetup(DNLOAD, block), image.slice(off, off + size));
    await dfuWaitIdle(dev, block, o);
    o.progress(Math.min(1, (off + size) / image.length), "dfu");
  }
  try {
    await dev.controlTransferOut(dfuSetup(DNLOAD, block), new Uint8Array(0));
    await dfuGetStatus(dev);
  } catch {
    // ROM starts the image and leaves USB
  }
  await safeClose(dev);
  o.log("DFU: RAM loader is running.\n");
}

// ---- 3. Upload patched firmware regions to SDRAM via RAM loader ----
interface VendorIo {
  vin(req: number, arg: number, n: number): Promise<DataView>;
  vout(req: number, arg: number, data?: Uint8Array): Promise<void>;
}

function makeVendorIo(dev: UsbDeviceLike): VendorIo {
  return {
    async vin(req: number, arg: number, n: number): Promise<DataView> {
      const r = await dev.controlTransferIn(
        { requestType: "vendor", recipient: "device", request: req, value: arg & 0xffff, index: arg >>> 16 },
        n,
      );
      if (r.status && r.status !== "ok") throw fail("loader", `Request ${hex(req, 2)}: ${r.status}`);
      return new DataView(r.data!.buffer, r.data!.byteOffset, r.data!.byteLength);
    },
    async vout(req: number, arg: number, data?: Uint8Array): Promise<void> {
      const payload = data ? concat([data]) : undefined;
      const r = await dev.controlTransferOut(
        { requestType: "vendor", recipient: "device", request: req, value: arg & 0xffff, index: arg >>> 16 },
        payload,
      );
      if (r.status && r.status !== "ok") throw fail("loader", `Request ${hex(req, 2)}: ${r.status}`);
    },
  };
}

const EXPECTED_LAYOUT: readonly [number, number][] = [
  [0, RB.VERSION],
  [7, RB.HOOK_BASE],
  [8, RB.STAGE_BASE],
  [9, RB.DESC],
  [10, RB.FREE_END],
  [11, RB.CHUNK],
];

async function verifyLoaderInfo(io: VendorIo, o: InternalOpts): Promise<number> {
  const info = await io.vin(RB.REQ_INFO, 0, 64);
  const magic = String.fromCharCode(info.getUint8(0), info.getUint8(1), info.getUint8(2), info.getUint8(3));
  const f = Array.from({ length: 12 }, (_, i) => info.getUint32(4 + 4 * i, true));
  if (magic !== "RAMB") throw fail("loader", "The USB device is not the HXtra RAM loader.");
  if (EXPECTED_LAYOUT.some(([idx, want]) => f[idx] !== want)) {
    throw fail("loader", "The RAM loader version does not match this page.");
  }
  if (!(f[1] & 1)) throw fail("sdram", `RAM loader SDRAM test failed at ${hex(f[6])}.`);
  o.log(
    `RAM loader v${f[0]}: core ${f[2]} MHz, EMC ${f[3]} MHz, eMMC ${f[1] & 2 ? `${f[5]} sectors` : `not started (${hex(f[4], 3)})`}\n`,
  );
  return f[1];
}

async function verifyEmmcChecks(io: VendorIo, checks: RamRunPlan["checks"], o: InternalOpts): Promise<void> {
  o.stage("emmc");
  for (let k = 0; k < checks.length; k++) {
    const c = checks[k];
    await io.vout(RB.REQ_LEN, c[1]);
    const r = await io.vin(RB.REQ_EMMC_CRC, c[0], 8);
    if (r.getUint32(4, true)) throw fail("emmc", `eMMC read failed at sector ${hex(c[0])}.`);
    if (r.getUint32(0, true) !== c[2] >>> 0) {
      throw fail("emmc", `Entry ${c[3]} on the HX Stomp does not match stock 3.80.0 firmware.`);
    }
    o.progress((k + 1) / checks.length, "emmc");
  }
  o.log("eMMC matches stock 3.80.0 where the RAM run reads it.\n");
}

async function uploadRegions(io: VendorIo, regions: RamRunRegion[], o: InternalOpts): Promise<void> {
  o.stage("upload");
  const total = regions.reduce((s, r) => s + r.bytes.length, 0);
  let done = 0;
  for (const reg of regions) {
    done = await uploadOneRegion(io, reg, { done, total, o });
  }
}

async function uploadOneRegion(
  io: VendorIo,
  reg: RamRunRegion,
  prog: { done: number; total: number; o: InternalOpts },
): Promise<number> {
  const b = reg.bytes;
  let done = prog.done;
  await io.vout(RB.REQ_ADDR, reg.addr);
  for (let off = 0; off < b.length; off += RB.CHUNK) {
    await io.vout(RB.REQ_DATA, 0, b.subarray(off, off + RB.CHUNK));
    done += Math.min(RB.CHUNK, b.length - off);
    if ((off / RB.CHUNK) % 16 === 0 || off + RB.CHUNK >= b.length) prog.o.progress(done / prog.total, "upload");
  }
  await io.vout(RB.REQ_ADDR, reg.addr);
  await io.vout(RB.REQ_LEN, b.length);
  const got = (await io.vin(RB.REQ_CRC, 0, 4)).getUint32(0, true);
  if (got !== crc32(b)) throw fail("crc", `${reg.label}: SDRAM CRC ${hex(got)} != sent ${hex(crc32(b))}`);
  prog.o.log(`${reg.label} at ${hex(reg.addr)}: ${Math.round(b.length / 1024)} KiB, CRC ok\n`);
  return done;
}

async function openLoaderDevice(dev: UsbDeviceLike): Promise<void> {
  await dev.open();
  try {
    if (!dev.configuration) await dev.selectConfiguration(1);
  } catch {
    // single config
  }
  try {
    await dev.claimInterface(0);
  } catch {
    // device vendor control requests
  }
}

async function loaderRun(dev: UsbDeviceLike, plan: RamRunPlan, o: InternalOpts): Promise<void> {
  await openLoaderDevice(dev);
  const io = makeVendorIo(dev);
  const flags = await verifyLoaderInfo(io, o);
  if (plan.checks.length && flags & 2) await verifyEmmcChecks(io, plan.checks, o);
  await uploadRegions(io, plan.regions, o);
  o.stage("start");
  try {
    await io.vout(RB.REQ_GO, RB.GO_KEY);
  } catch {
    // may disconnect before status stage
  }
  await safeClose(dev);
}

async function present(usb: UsbHostLike, filters: readonly UsbFilter[]): Promise<UsbDeviceLike | null> {
  const list = await usb.getDevices();
  return list.find((d) => match(d, filters)) ?? null;
}

async function find(
  o: InternalOpts,
  target: { filters: UsbFilter[]; stage: RamRunAskStage; seconds: number },
): Promise<UsbDeviceLike> {
  let clicked = false;
  const end = Date.now() + target.seconds * 1000;
  void o.ask(target.stage).then(() => {
    clicked = true;
  });
  for (;;) {
    const d = await present(o.usb, target.filters);
    if (d) {
      o.unask?.();
      return d;
    }
    if (clicked) break;
    if (Date.now() > end) throw fail("gone", `The HX Stomp did not reappear in ${target.stage} mode.`);
    await o.sleep(250);
  }
  try {
    return await o.usb.requestDevice({ filters: target.filters });
  } catch {
    throw fail("cancel", `No USB device chosen (${target.stage}).`);
  }
}

async function gone(o: InternalOpts, dev: UsbDeviceLike, seconds: number): Promise<boolean> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const list = await o.usb.getDevices();
    if (!list.includes(dev)) return true;
    await o.sleep(200);
  }
  return false;
}

async function acquireInitialDevice(usb: UsbHostLike): Promise<UsbDeviceLike> {
  const existing =
    (await present(usb, LOADER_FILTERS)) ?? (await present(usb, DFU_FILTERS)) ?? (await present(usb, LINE6_FILTERS));
  if (existing) return existing;
  try {
    return await usb.requestDevice({ filters: [...LINE6_FILTERS, ...DFU_FILTERS, ...LOADER_FILTERS] });
  } catch {
    throw fail("cancel", "No USB device chosen.");
  }
}

function normalizeRamOptions(options: RamRunOptions): InternalOpts {
  return {
    ...options,
    stage: options.stage ?? (() => {}),
    progress: options.progress ?? (() => {}),
    log: options.log ?? (() => {}),
    sleep: options.sleep ?? realSleep,
    drainMs: options.drainMs ?? 1000,
    servicePauseMs: options.servicePauseMs ?? 425,
  };
}

/** Run the complete 3-stage HX Stomp RAM run over WebUSB (writes nothing to eMMC). */
export async function runRam(options: RamRunOptions): Promise<void> {
  const o = normalizeRamOptions(options);
  let dev = await acquireInitialDevice(o.usb);
  if (match(dev, LINE6_FILTERS)) {
    o.stage("reboot");
    await rebootToDfu(dev, o);
    dev = await find(o, { filters: DFU_FILTERS, stage: "dfu", seconds: 60 });
  }
  if (match(dev, DFU_FILTERS)) {
    o.stage("dfu");
    await dfuLoad(dev, o.loader, o);
    dev = await find(o, { filters: LOADER_FILTERS, stage: "loader", seconds: 60 });
  }
  o.stage("loader");
  await loaderRun(dev, o.plan, o);
  if (!(await gone(o, dev, 5))) {
    throw fail("go", "The RAM loader stayed on USB and refused to start the firmware.");
  }
  o.log("Started: firmware is running from RAM. Power-cycle the HX Stomp to return to stock.\n");
}
