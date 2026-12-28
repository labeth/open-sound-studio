// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Little-endian byte helpers, CRC-32 (zlib) and SHA-256 (WebCrypto), shared by the protocol
// codec and the module files.

// TRLC-LINKS: REQ-SND-724, REQ-SND-736
function crcOf(byte: number): number {
  let c = byte;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
}
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => crcOf(i));

// TRLC-LINKS: REQ-SND-724, REQ-SND-736
export function crc32(data: Uint8Array, init = 0): number {
  let c = (init ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// TRLC-LINKS: REQ-SND-724, REQ-SND-736
export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const d = await globalThis.crypto.subtle.digest("SHA-256", data as BufferSource);
  return new Uint8Array(d);
}

// TRLC-LINKS: REQ-SND-724, REQ-SND-736
export function hex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// TRLC-LINKS: REQ-SND-724, REQ-SND-736
export function fromHex(s: string): Uint8Array {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** Bytes in one call of `fromCharCode`, which takes a limited number. */
const PIECE = 0x8000;
// TRLC-LINKS: REQ-SND-669
export function base64(b: Uint8Array): string {
  const pieces: string[] = [];
  for (let i = 0; i < b.length; i += PIECE) pieces.push(String.fromCharCode(...b.subarray(i, i + PIECE)));
  return btoa(pieces.join(""));
}
// TRLC-LINKS: REQ-SND-670
export function fromBase64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export class DecodeError extends Error {}

/** Bounds-checked little-endian reader. */
export class Reader {
  pos = 0;
  readonly view: DataView;
  readonly data: Uint8Array;
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  constructor(data: Uint8Array) {
    this.data = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  need(n: number): void {
    if (n < 0 || this.pos + n > this.data.length) throw new DecodeError("truncated");
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  u8(): number {
    this.need(1);
    return this.data[this.pos++];
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  u16(): number {
    this.need(2);
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  f32(): number {
    this.need(4);
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  bytes(n: number): Uint8Array {
    this.need(n);
    const s = this.data.subarray(this.pos, this.pos + n);
    this.pos += n;
    return s;
  }
  /** container string: u32 length, UTF-8, zero padding to 4. */
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  packString(): string {
    const n = this.u32();
    const s = this.bytes(n);
    this.bytes((4 - (n % 4)) % 4);
    return new TextDecoder("utf-8", { fatal: true }).decode(s);
  }
  /** protocol string: u16 length, UTF-8. */
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  str(): string {
    const n = this.u16();
    return new TextDecoder("utf-8", { fatal: true }).decode(this.bytes(n));
  }
  /** protocol bytes: u32 length + data. */
  // TRLC-LINKS: REQ-SND-724, REQ-SND-736
  blob(): Uint8Array {
    return this.bytes(this.u32()).slice();
  }
}

/** Growing little-endian writer. */
export class Writer {
  private buf = new Uint8Array(256);
  len = 0;
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  private grow(n: number): void {
    if (this.len + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.len + n) cap *= 2;
    const b = new Uint8Array(cap);
    b.set(this.buf.subarray(0, this.len));
    this.buf = b;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  u8(v: number): this {
    this.grow(1);
    this.buf[this.len++] = v & 0xff;
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  u16(v: number): this {
    this.grow(2);
    new DataView(this.buf.buffer).setUint16(this.len, v, true);
    this.len += 2;
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  u32(v: number): this {
    this.grow(4);
    new DataView(this.buf.buffer).setUint32(this.len, v >>> 0, true);
    this.len += 4;
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  f32(v: number): this {
    this.grow(4);
    new DataView(this.buf.buffer).setFloat32(this.len, v, true);
    this.len += 4;
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  bytes(b: Uint8Array): this {
    this.grow(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  align(a: number): this {
    while (this.len % a !== 0) this.u8(0);
    return this;
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  packString(s: string): this {
    const b = new TextEncoder().encode(s);
    return this.u32(b.length).bytes(b).align(4);
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  str(s: string): this {
    const b = new TextEncoder().encode(s);
    if (b.length > 0xffff) throw new Error("This text is too long");
    return this.u16(b.length).bytes(b);
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  blob(b: Uint8Array): this {
    return this.u32(b.length).bytes(b);
  }
  // TRLC-LINKS: REQ-SND-723, REQ-SND-735
  finish(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}
