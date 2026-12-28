// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// OHEP v1 frames (docs/editor-protocol.md §1).

import { crc32, DecodeError } from "./bytes.ts";

export const VERSION = 1;
export const HEADER = 16;
export const DEFAULT_MAX_FRAME = 4096;

export const F_RESPONSE = 1;
export const F_ERROR = 2;
export const F_EVENT = 4;

export const T = {
  HELLO: 0x0001,
  PING: 0x0002,
  LIBRARY_LIST: 0x0010,
  ITEM_DELETE: 0x0012,
  ITEM_READ: 0x0013,
  ITEM_ALLOW: 0x0014,
  LIBRARY_REFUSED: 0x0015,
  LIBRARY_CHANGED: 0x8010,
  UPLOAD_BEGIN: 0x0020,
  UPLOAD_DATA: 0x0021,
  UPLOAD_END: 0x0022,
  UPLOAD_ABORT: 0x0023,
  PRESET_LIST: 0x0030,
  PRESET_GET: 0x0031,
  PRESET_PUT: 0x0032,
  PRESET_SELECT: 0x0033,
  PARAM_SET: 0x0034,
  PRESET_LIVE: 0x0035,
  BLOCK_SET: 0x0036,
  PRESET_DELETE: 0x0037,
  METER_SUBSCRIBE: 0x0050,
  METER: 0x8050,
  TROUBLE: 0x8051,
} as const;

export const E = {
  UNKNOWN_TYPE: 1,
  BAD_PAYLOAD: 2,
  NO_SUCH: 4,
  STORAGE_FULL: 5,
  VERIFY_FAILED: 6,
  TRANSFER: 8,
  NOT_SUPPORTED: 9,
  OVERLOAD: 10,
} as const;

export interface Frame {
  flags: number;
  type: number;
  seq: number;
  payload: Uint8Array;
}

// TRLC-LINKS: REQ-SND-735
export function encodeFrame(f: Frame): Uint8Array {
  const n = f.payload.length;
  const b = new Uint8Array(HEADER + n + 4);
  const v = new DataView(b.buffer);
  b[0] = 0x4f;
  b[1] = 0x48;
  b[2] = VERSION;
  b[3] = f.flags;
  v.setUint16(4, f.type, true);
  v.setUint16(6, 0, true);
  v.setUint32(8, f.seq >>> 0, true);
  v.setUint32(12, n, true);
  b.set(f.payload, HEADER);
  v.setUint32(HEADER + n, crc32(b.subarray(0, HEADER + n)), true);
  return b;
}

/** Magic, version and minimum length of a frame. */
// TRLC-LINKS: REQ-SND-736
function checkFrameStart(b: Uint8Array): void {
  if (b.length < HEADER + 4) throw new DecodeError("short frame");
  if (b[0] !== 0x4f || b[1] !== 0x48) throw new DecodeError("bad magic");
  if (b[2] !== VERSION) throw new DecodeError("bad version");
}

/** Decode one complete frame; throws DecodeError on any defect. */
// TRLC-LINKS: REQ-SND-736
export function decodeFrame(b: Uint8Array, maxFrame = 1 << 24): Frame {
  checkFrameStart(b);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint32(12, true);
  if (n + HEADER + 4 !== b.length || b.length > maxFrame) throw new DecodeError("bad length");
  if (v.getUint32(HEADER + n, true) !== crc32(b.subarray(0, HEADER + n))) throw new DecodeError("bad CRC");
  if (b[3] & ~7) throw new DecodeError("bad flags");
  return { flags: b[3], type: v.getUint16(4, true), seq: v.getUint32(8, true), payload: b.slice(HEADER, HEADER + n) };
}
