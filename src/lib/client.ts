// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Host side of OHEP v1: requests with sequence numbers and timeouts, events, and the operations
// that the pages use.
import { DecodeError, fromHex, hex, Reader, sha256, Writer } from "./bytes.ts";
import {
  DEFAULT_MAX_FRAME,
  decodeFrame,
  encodeFrame,
  F_ERROR,
  F_EVENT,
  F_RESPONSE,
  type Frame,
  T,
  VERSION,
} from "./protocol.ts";
import {
  type Allowed,
  type Load,
  type Meter,
  type PresetName,
  type RefusedFile,
  type RemoteItem,
  readItem,
  readLoad,
  readMeter,
  readNames,
  readRefused,
  readTrouble,
  type Trouble,
} from "./records.ts";

/** A frame pipe: each `send` carries one complete frame; `onFrame` delivers one. */
export interface Transport {
  readonly name: string;
  send(frame: Uint8Array): Promise<void>;
  onFrame: (frame: Uint8Array) => void;
  onClose: () => void;
  close(): Promise<void>;
}
/** A file to upload: its item kind (8 = sound module), bytes and name. */
export interface UploadFile {
  kind: number;
  data: Uint8Array;
  filename: string;
}
export class DeviceError extends Error {
  readonly code: number;
  // TRLC-LINKS: REQ-SND-737
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}
export interface Hello {
  version: number;
  maxFrame: number;
  device: string;
  firmware: string;
  serial: string;
  capabilities: number;
  dspCount: number;
  moduleAbi: number;
  itemsMax: number;
}
/** The unit started without the added sounds, because a footswitch was held or a DSP stopped. */
export const CAP_SAFE_START = 16;
const MAX_FRAME = 65536;
const TOO_LONG = "This is too long for the unit to take. For a preset, use fewer patterns or snapshots.";
const READ_SIZE = 16384;

interface Pending {
  resolve: (p: Uint8Array) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
type Transfer = { id: number; chunk: number; progress: (done: number) => void };

// ENGMODEL-LINKS: IF-SND-EDITOR-PROTOCOL, DO-SND-EDITOR-MESSAGE
export class Client {
  onMeter: (m: Meter) => void = () => {};
  onTrouble: (t: Trouble) => void = () => {};
  onLibraryChanged: () => void = () => {};
  onDisconnect: () => void = () => {};
  readonly transport: Transport;
  private readonly timeoutMs: number;
  private readonly pending = new Map<number, Pending>();
  private seq = 1;
  /** Ends with the request before; the unit takes one at a time. */
  private before: Promise<unknown> = Promise.resolve();
  private gone = false;
  private maxFrame = DEFAULT_MAX_FRAME;

  // TRLC-LINKS: REQ-SND-737
  constructor(transport: Transport, timeoutMs = 2000) {
    this.transport = transport;
    this.timeoutMs = timeoutMs;
    transport.onFrame = (b) => this.receive(b);
    transport.onClose = () => this.closed();
  }

  // --- frames ---
  // TRLC-LINKS: REQ-SND-734
  private closed(): void {
    this.gone = true;
    for (const seq of [...this.pending.keys()]) this.settle(seq)?.reject(disconnected());
    this.onDisconnect();
  }
  /** Takes a waiting request out of the list. */
  // TRLC-LINKS: REQ-SND-737
  private settle(seq: number): Pending | undefined {
    const p = this.pending.get(seq);
    clearTimeout(p?.timer);
    this.pending.delete(seq);
    return p;
  }
  // TRLC-LINKS: REQ-SND-736
  private receive(b: Uint8Array): void {
    try {
      this.dispatch(decodeFrame(b, Math.max(this.maxFrame, DEFAULT_MAX_FRAME)));
    } catch (e) {
      if (!(e instanceof DecodeError)) throw e;
      // Dropped; a request times out (protocol §1).
    }
  }
  // TRLC-LINKS: REQ-SND-737
  private dispatch(f: Frame): void {
    if (f.flags & F_EVENT) this.event(f);
    else if (f.flags & F_ERROR) this.settle(f.seq)?.reject(deviceError(f.payload));
    else if (f.flags & F_RESPONSE) this.settle(f.seq)?.resolve(f.payload);
  }
  // TRLC-LINKS: REQ-SND-733
  private event(f: Frame): void {
    if (f.type === T.METER) this.onMeter(readMeter(f.payload));
    else if (f.type === T.LIBRARY_CHANGED) this.onLibraryChanged();
    else if (f.type === T.TROUBLE) this.onTrouble(readTrouble(f.payload));
  }
  /** Sends a request when the one before it is answered or has failed. */
  // TRLC-LINKS: REQ-SND-735
  request(type: number, payload: Uint8Array = new Uint8Array()): Promise<Uint8Array> {
    const answer = this.before.then(() => this.exchange(type, payload));
    this.before = answer.catch(() => {});
    return answer;
  }
  // TRLC-LINKS: REQ-SND-737
  private exchange(type: number, payload: Uint8Array): Promise<Uint8Array> {
    if (this.gone) return Promise.reject(disconnected());
    const frame = (seq: number) => encodeFrame({ flags: 0, type, seq, payload });
    if (frame(0).length > this.maxFrame) return Promise.reject(new Error(TOO_LONG));
    const seq = this.seq;
    this.seq = (this.seq + 1) >>> 0 || 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.settle(seq)?.reject(new Error("The unit did not answer in time.")),
        this.timeoutMs,
      );
      this.pending.set(seq, { resolve, reject, timer });
      this.transport.send(frame(seq)).catch((e: Error) => this.settle(seq)?.reject(e));
    });
  }
  // TRLC-LINKS: REQ-SND-737
  private async ask(type: number, w: Writer): Promise<Reader> {
    return new Reader(await this.request(type, w.finish()));
  }

  // TRLC-LINKS: REQ-SND-040, REQ-SND-740
  async hello(): Promise<Hello> {
    const r = await this.ask(T.HELLO, new Writer().u16(VERSION).u32(MAX_FRAME).str("sound-studio"));
    const h = {
      version: r.u16(),
      maxFrame: r.u32(),
      device: r.str(),
      firmware: r.str(),
      serial: r.str(),
      capabilities: r.u32(),
      dspCount: r.u8(),
      moduleAbi: r.u32(),
      itemsMax: r.u16(),
    };
    this.maxFrame = Math.min(h.maxFrame, MAX_FRAME);
    return h;
  }

  // --- library ---
  // TRLC-LINKS: REQ-SND-733
  async library(): Promise<RemoteItem[]> {
    const out: RemoteItem[] = [];
    for (let total = 1; out.length < total; ) {
      const r = await this.ask(T.LIBRARY_LIST, new Writer().u16(out.length));
      total = r.u16();
      const n = r.u16();
      if (!n) break;
      for (let i = 0; i < n; i++) out.push(readItem(r));
    }
    return out;
  }
  /** Remove an item. Without `force` one that presets use stays, and the answer names them. */
  // TRLC-LINKS: REQ-SND-732
  async deleteItem(id: string, force = false): Promise<{ deleted: boolean; usedBy: PresetName[] }> {
    const r = await this.ask(T.ITEM_DELETE, new Writer().bytes(fromHex(id)).u8(force ? 1 : 0));
    return { deleted: r.u8() === 1, usedBy: readNames(r) };
  }
  // TRLC-LINKS: REQ-SND-733
  async readFile(id: string): Promise<Uint8Array> {
    const out = new Writer();
    for (let size = 1; out.len < size; ) {
      const r = await this.ask(
        T.ITEM_READ,
        new Writer()
          .bytes(fromHex(id))
          .u32(out.len)
          .u32(Math.min(READ_SIZE, this.maxFrame - 64)),
      );
      size = r.u32();
      const b = r.blob();
      if (!b.length) throw new DecodeError("The unit sent no data.");
      out.bytes(b);
    }
    return out.finish();
  }
  /** Files on the unit's drive that it does not use. */
  // TRLC-LINKS: REQ-SND-733
  async refused(): Promise<RefusedFile[]> {
    return readRefused(new Reader(await this.request(T.LIBRARY_REFUSED)));
  }
  /** Lets the unit use this one file. `again`: the player knows that it, or one of its name, was held back after a stop. */
  // TRLC-LINKS: REQ-SND-650, REQ-SND-651
  async allowItem(id: string, again = false): Promise<Allowed> {
    const r = await this.ask(T.ITEM_ALLOW, new Writer().bytes(fromHex(id)).u8(again ? 1 : 0));
    const [waits, why] = [r.u8(), r.u8()];
    return { waits: waits === 1, held: (why & 1) !== 0, namesake: (why & 2) !== 0 };
  }

  // --- upload ---
  /** Send a file; returns the id of the new item. */
  // TRLC-LINKS: REQ-SND-739
  async upload(file: UploadFile, progress: (done: number) => void = () => {}): Promise<string> {
    const { kind, data, filename } = file;
    const r = await this.ask(
      T.UPLOAD_BEGIN,
      new Writer()
        .u8(kind)
        .u32(data.length)
        .bytes(await sha256(data))
        .str(filename),
    );
    const id = r.u32();
    const chunk = Math.min(r.u32(), this.maxFrame - 40);
    try {
      if (chunk <= 0) throw new DecodeError("The unit offered no chunk size.");
      await this.uploadData({ id, chunk, progress }, data);
      const end = await this.ask(T.UPLOAD_END, new Writer().u32(id));
      end.u16(); // flags, which the list repeats
      return hex(end.bytes(16));
    } catch (e) {
      await this.request(T.UPLOAD_ABORT, new Writer().u32(id).finish()).catch(() => {});
      throw e;
    }
  }
  /** The data in chunks. */
  // TRLC-LINKS: REQ-SND-739
  private async uploadData(t: Transfer, data: Uint8Array): Promise<void> {
    for (let at = 0; at < data.length; at += t.chunk) {
      const part = data.subarray(at, at + t.chunk);
      await this.request(T.UPLOAD_DATA, new Writer().u32(t.id).u32(at).blob(part).finish());
      t.progress(at + part.length);
    }
  }

  // --- presets ---
  // TRLC-LINKS: REQ-SND-748
  async presets(): Promise<{ current: number; edited: boolean; list: PresetName[] }> {
    const r = new Reader(await this.request(T.PRESET_LIST));
    return { current: r.u16(), edited: r.u8() === 1, list: readNames(r) };
  }
  // TRLC-LINKS: REQ-SND-748
  async getPreset(slot: number): Promise<string> {
    return (await this.ask(T.PRESET_GET, new Writer().u16(slot))).str();
  }
  // TRLC-LINKS: REQ-SND-748
  async putPreset(slot: number, json: string): Promise<Load> {
    return readLoad(await this.request(T.PRESET_PUT, new Writer().u16(slot).str(json).finish()));
  }
  /** Play and edit a preset without storing it. */
  // TRLC-LINKS: REQ-SND-748
  async livePreset(json: string): Promise<Load> {
    return readLoad(await this.request(T.PRESET_LIVE, new Writer().str(json).finish()));
  }
  // TRLC-LINKS: REQ-SND-748
  async selectPreset(slot: number): Promise<Load> {
    return readLoad(await this.request(T.PRESET_SELECT, new Writer().u16(slot).finish()));
  }
  // TRLC-LINKS: REQ-SND-748
  async deletePreset(slot: number): Promise<void> {
    await this.request(T.PRESET_DELETE, new Writer().u16(slot).finish());
  }
  // TRLC-LINKS: REQ-SND-733
  async subscribeMeters(intervalMs: number): Promise<void> {
    await this.request(T.METER_SUBSCRIBE, new Writer().u16(intervalMs).finish());
  }
  // TRLC-LINKS: REQ-SND-734
  async close(): Promise<void> {
    await this.transport.close();
  }
}

// TRLC-LINKS: REQ-SND-734
function disconnected(): Error {
  return new Error("The unit was disconnected.");
}
/** The error in an error response; a malformed one is code 0. */
// TRLC-LINKS: REQ-SND-737
function deviceError(payload: Uint8Array): DeviceError {
  try {
    const r = new Reader(payload);
    return new DeviceError(r.u16(), r.str());
  } catch {
    return new DeviceError(0, "The unit reported an error that cannot be read.");
  }
}
