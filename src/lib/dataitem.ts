// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The player's own data that modules use: impulse responses and neural amp models (docs/formats.md
// §4, §5). Files of other programs are converted by the repository's soundconv, built for the browser.
import type { Item } from "../audio/instance.ts";
import { modelIn } from "./amp.ts";
import { DecodeError, hex, sha256 } from "./bytes.ts";
import { find, magicOf, need, readContainer, readLicence, readMeta } from "./container.ts";

export const KIND_MODEL = 1;
export const KIND_IR = 2;
export type DataKind = typeof KIND_MODEL | typeof KIND_IR;
export interface DataItem {
  id: string;
  kind: DataKind;
  name: string;
  author: string;
  bytes: Uint8Array;
  /** What it adds to the sound that plays it, per block. */
  cycles: number;
  /** Words of internal memory that it takes. */
  words: number;
  /** An impulse response: its samples at 48 kHz. */
  samples?: number;
}
/** What a data control asks for, and what it gets. */
export const KIND_OF = { model: KIND_MODEL, ir: KIND_IR } as const;
/** The same for a file dialog. */
export const DATA_FILES = ".wav,.nam,.ohi,.ohm";
export const DATA_FILE = /\.(wav|nam|ohi|ohm)$/i;

// TRLC-LINKS: REQ-SND-728, REQ-SND-768
async function describe(bytes: Uint8Array, cost: Pick<DataItem, "cycles" | "words">): Promise<DataItem> {
  const kind = magicOf(bytes) === "OHSI" ? KIND_IR : KIND_MODEL;
  const chunks = readContainer(bytes, kind === KIND_IR ? "OHSI" : "OHSM");
  const l = readLicence(need(chunks, "LICN"));
  const id = hex((await sha256(bytes)).subarray(0, 16));
  const name = readMeta(find(chunks, "META")).name || l.title || "Untitled";
  const samples = kind === KIND_IR ? { samples: samplesOf(need(chunks, "IRHD")) } : {};
  return { id, kind, name, author: l.author, bytes, ...cost, ...samples };
}
// TRLC-LINKS: REQ-SND-728
function samplesOf(head: Uint8Array): number {
  return word(view(head), HEAD.samples);
}

const RATE = 48_000;
/** Where the parts of the header `IRHD` are, in words. */
const HEAD = { rate: 0, samples: 1, channels: 2, q15: 3 } as const;
/** The first channel, whose length the file says of itself. */
// TRLC-LINKS: REQ-SND-783
function firstChannel(head: DataView, data: DataView): (i: number) => number {
  if (word(head, HEAD.q15) !== 1) return (i) => data.getFloat32(4 * i, true);
  // Behind a scale for each channel, whole numbers.
  const first = 4 * word(head, HEAD.channels);
  return (i) => (data.getInt16(first + 2 * i, true) * data.getFloat32(0, true)) / 32767;
}
/** The samples that the unit plays of an impulse response: the first channel. Anything else than the file
 * says of itself is refused before a program gets it. */
// TRLC-LINKS: REQ-SND-783
export function samplesIn({ name, bytes }: Pick<DataItem, "name" | "bytes">): Float32Array<ArrayBuffer> {
  const chunks = readContainer(bytes, "OHSI");
  const [head, data] = [need(chunks, "IRHD"), need(chunks, "SAMP")].map(view);
  if (word(head, HEAD.rate) !== RATE)
    throw new DecodeError(`${name} is not at 48 kHz. Import the original file again.`);
  const length = word(head, HEAD.samples);
  const packed = word(head, HEAD.q15) === 1;
  const bytesNeeded = packed ? 4 * word(head, HEAD.channels) + 2 * length : 4 * length;
  if (!length || bytesNeeded > data.byteLength)
    throw new DecodeError(`${name} is shorter than it says. Import the original file again.`);
  const at = firstChannel(head, data);
  const all = Float32Array.from({ length }, (_, i) => at(i));
  if (!all.every(Number.isFinite)) throw new DecodeError(`${name} holds values that are not numbers.`);
  return all;
}
/** The file as the preview's programs take it. */
// TRLC-LINKS: REQ-SND-783, REQ-SND-787
export function itemOf(file: Pick<DataItem, "kind" | "name" | "bytes">): Item {
  return file.kind === KIND_IR ? { kind: 1, data: samplesIn(file) } : { kind: 2, data: modelIn(file) };
}
// TRLC-LINKS: REQ-SND-783
function word(head: DataView, at: number): number {
  return head.getUint32(4 * at, true);
}
// TRLC-LINKS: REQ-SND-783
function view(b: Uint8Array): DataView {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}

/** The length of an impulse response, in the unit's words. A sound that plays at most so many samples
 * says how much it uses; 0 is all. */
// TRLC-LINKS: REQ-SND-770
export function lengthOf(samples: number, most = 0): string {
  const ms = (n: number) => Math.floor((n + 24) / 48);
  return most && samples > most ? `${ms(most)} of ${ms(samples)} ms used` : `${ms(samples)} ms`;
}

interface Converter {
  memory: WebAssembly.Memory;
  alloc(n: number): number;
  convert(input: number, bytes: number, name: number): number;
  /** Address and length of the last result or message. */
  result(): number;
  result_len(): number;
  /** What the last file costs per block. */
  cycles(): number;
  words(): number;
}
let made: Promise<Converter> | null = null;
// TRLC-LINKS: REQ-SND-728
async function load(): Promise<Converter> {
  const r = await fetch("tools/convert.wasm");
  if (!r.ok) throw new Error("This build of the studio cannot convert files.");
  return (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports as unknown as Converter;
}
/** Takes in a file: our own kinds as they are, WAV and .nam by conversion. One that the unit cannot
 * play is refused. */
// TRLC-LINKS: REQ-SND-728, REQ-SND-768
export async function importData(name: string, bytes: Uint8Array): Promise<DataItem> {
  made ??= load();
  const c = await made.catch((e: unknown) => {
    made = null;
    throw e;
  });
  const label = new TextEncoder().encode(name);
  const at = c.alloc(bytes.length + label.length);
  const mem = new Uint8Array(c.memory.buffer);
  mem.set(bytes, at);
  mem.set(label, at + bytes.length);
  const ok = c.convert(at, bytes.length, label.length);
  const out = new Uint8Array(c.memory.buffer).slice(c.result(), c.result() + c.result_len());
  if (!ok) throw new DecodeError(new TextDecoder().decode(out));
  return describe(out, { cycles: c.cycles(), words: c.words() });
}
/** An item in our own form, checked as the unit does it. */
// TRLC-LINKS: REQ-SND-741, REQ-SND-768
export function checkedItem(bytes: Uint8Array): Promise<DataItem> {
  return importData("item.ohi", bytes);
}
