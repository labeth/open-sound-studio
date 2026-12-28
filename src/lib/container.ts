// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The container of every content file (docs/formats.md §2, §3): chunks with checksums, licence and
// metadata. Everything read here is untrusted until its checksums match.
import { crc32, DecodeError, Reader, Writer } from "./bytes.ts";

export interface Chunk {
  tag: string;
  data: Uint8Array;
}
export interface Licence {
  spdx: string;
  author: string;
  title: string;
  redistributable: boolean;
}
export type Magic = "OHSX" | "OHSI" | "OHSM";
const NAMES: Record<Magic, string> = {
  OHSX: "a sound file (.ohx)",
  OHSI: "an impulse response of the unit (.ohi)",
  OHSM: "an amp model of the unit (.ohm)",
};
const HEADER = 0x20;
const ENTRY = 16;
const VERSION = 1;
const MAX_CHUNKS = 64;

// TRLC-LINKS: REQ-SND-723
export function latin(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
// TRLC-LINKS: REQ-SND-724
function text(b: Uint8Array): string {
  return String.fromCharCode(...b);
}
// TRLC-LINKS: REQ-SND-723
function align(n: number): number {
  return (n + ENTRY - 1) & ~(ENTRY - 1);
}
// TRLC-LINKS: REQ-SND-723, REQ-SND-724
function viewOf(b: Uint8Array): DataView {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}
/** Checksum of the header (without its own field) and the directory. */
// TRLC-LINKS: REQ-SND-723, REQ-SND-724
function headerCrc(b: Uint8Array, dirEnd: number): number {
  return crc32(b.subarray(HEADER, dirEnd), crc32(b.subarray(0, HEADER - 4)));
}

/** Lay out chunks: header, directory, 16-byte aligned data. */
// TRLC-LINKS: REQ-SND-723
export function writeContainer(magic: Magic, chunks: Chunk[], redistributable: boolean): Uint8Array {
  const dirEnd = HEADER + ENTRY * chunks.length;
  const at: number[] = [];
  const total = chunks.reduce((end, c) => at[at.push(align(end)) - 1] + c.data.length, dirEnd);
  const out = new Uint8Array(total);
  const v = viewOf(out);
  out.set(latin(magic), 0);
  v.setUint16(4, VERSION, true);
  [chunks.length, total, redistributable ? 0 : 1].forEach((x, i) => v.setUint32(8 + 4 * i, x, true));
  chunks.forEach((c, i) => {
    const d = HEADER + ENTRY * i;
    out.set(latin(c.tag), d);
    [at[i], c.data.length, crc32(c.data)].forEach((x, k) => v.setUint32(d + 4 + 4 * k, x, true));
    out.set(c.data, at[i]);
  });
  v.setUint32(HEADER - 4, headerCrc(out, dirEnd), true);
  return out;
}

// TRLC-LINKS: REQ-SND-724
export function magicOf(b: Uint8Array): string {
  return text(b.subarray(0, 4));
}
// TRLC-LINKS: REQ-SND-724
function checkKind(b: Uint8Array, magic: Magic): void {
  if (b.length < HEADER || magicOf(b) !== magic) throw new DecodeError(`This is not ${NAMES[magic]}.`);
  if (viewOf(b).getUint16(4, true) !== VERSION)
    throw new DecodeError("This file was made for a newer version of the format.");
}
/** The number of chunks and the size of the file, once the header's checksum matches. */
// TRLC-LINKS: REQ-SND-724
function readSizes(b: Uint8Array): { n: number; total: number } {
  const v = viewOf(b);
  const n = v.getUint32(8, true);
  const total = v.getUint32(12, true);
  const dirEnd = HEADER + ENTRY * n;
  if (n > MAX_CHUNKS || total > b.length) throw new DecodeError("The file is cut off or damaged.");
  if (dirEnd > total || v.getUint32(HEADER - 4, true) !== headerCrc(b, dirEnd))
    throw new DecodeError("The file header is damaged.");
  return { n, total };
}
/** The chunks of a file, in order, after every check of its header and directory. */
// TRLC-LINKS: REQ-SND-724
export function readContainer(b: Uint8Array, magic: Magic): Chunk[] {
  checkKind(b, magic);
  const { n, total } = readSizes(b);
  let end = HEADER + ENTRY * n;
  return Array.from({ length: n }, (_, i) => {
    const c = readChunk(b.subarray(0, total), HEADER + ENTRY * i, end);
    end = c.end;
    return c.chunk;
  });
}
// TRLC-LINKS: REQ-SND-724
function readChunk(b: Uint8Array, entry: number, from: number): { chunk: Chunk; end: number } {
  const v = viewOf(b);
  const tag = text(b.subarray(entry, entry + 4));
  const [at, size, crc] = [4, 8, 12].map((o) => v.getUint32(entry + o, true));
  const end = at + size;
  if (at % ENTRY || at < from || end > b.length) throw new DecodeError(`Chunk ${tag} lies outside the file.`);
  const data = b.slice(at, end);
  if (crc32(data) !== crc) throw new DecodeError(`Chunk ${tag} is damaged (checksum).`);
  return { chunk: { tag, data }, end };
}
// TRLC-LINKS: REQ-SND-724
export function find(chunks: Chunk[], tag: string): Uint8Array | undefined {
  return chunks.find((c) => c.tag === tag)?.data;
}
// TRLC-LINKS: REQ-SND-724
export function need(chunks: Chunk[], tag: string): Uint8Array {
  const d = find(chunks, tag);
  if (!d) throw new DecodeError(`The file has no ${tag} chunk.`);
  return d;
}

// TRLC-LINKS: REQ-SND-723
export function writeMeta(m: Record<string, string>): Uint8Array {
  const e = Object.entries(m).filter(([, v]) => v !== "");
  const w = new Writer().u32(e.length);
  for (const [k, v] of e) w.packString(k).packString(v);
  return w.finish();
}
// TRLC-LINKS: REQ-SND-724
export function readMeta(b: Uint8Array | undefined): Record<string, string> {
  if (!b) return {};
  const r = new Reader(b);
  const n = r.u32();
  if (n > 1024) throw new DecodeError("Too much metadata.");
  return Object.fromEntries(Array.from({ length: n }, () => [r.packString(), r.packString()]));
}
// TRLC-LINKS: REQ-SND-723
export function writeLicence(l: Licence): Uint8Array {
  const w = new Writer().u32(l.redistributable ? 1 : 2);
  // spdx, text, author, url, title, copyright, notes
  for (const s of [l.spdx, "", l.author, "", l.title, "", ""]) w.packString(s);
  return w.finish();
}
// TRLC-LINKS: REQ-SND-724
export function readLicence(b: Uint8Array): Licence {
  const r = new Reader(b);
  const redistributable = (r.u32() & 1) === 1;
  const [spdx, , author, , title] = Array.from({ length: 5 }, () => r.packString());
  return { spdx, author, title, redistributable };
}
