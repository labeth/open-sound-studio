// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Sound module files (.ohx): the chunks of a module and its signature (docs/sound-modules.md §2).
import * as ed from "@noble/ed25519";
import { DecodeError, hex, Reader, sha256, Writer } from "./bytes.ts";
import {
  type Chunk,
  find,
  type Licence,
  latin,
  need,
  readContainer,
  readLicence,
  readMeta,
  writeContainer,
  writeLicence,
  writeMeta,
} from "./container.ts";
import type { ModuleUi, Param, SoundSize } from "./faustui.ts";
import { hasGoodFigures } from "./figures.ts";
import { type ModulePreset, presetsText, readPresets, readUi } from "./moduletext.ts";
import { versionOf } from "./version.ts";

export type { ModulePreset } from "./moduletext.ts";

export const KIND_MODULE = 8;
export const CLASSES = [
  "drive",
  "amp",
  "cab",
  "dynamics",
  "eq",
  "modulation",
  "delay",
  "reverb",
  "pitch",
  "synth",
  "keys",
  "drums",
  "utility",
  "midi",
] as const;
export type SoundClass = (typeof CLASSES)[number];
// TRLC-LINKS: REQ-SND-723
export function classCode(c: SoundClass): number {
  return CLASSES.indexOf(c) + 1;
}

const EXPERIMENTAL = 1;
const UNFINISHED = 8;
/** Bits 1 and 2 of the header flags. */
const SIZES: readonly SoundSize[] = ["normal", "large", "unit"];
/** The numbers of MXHD, in file order. */
const HEADER_FIELDS = ["events", "stateInt", "stateExt", "cycles", "cyclesBound", "codeWords48", "emits"] as const;
export type ModuleHeader = Record<(typeof HEADER_FIELDS)[number], number> & {
  nIn: number;
  nOut: number;
  cls: SoundClass;
  /** Built without one of the checks. */
  experimental: boolean;
  /** By its own word: it does not reach its goals yet. */
  unfinished: boolean;
  size: SoundSize;
  /** The most samples of an impulse response that it plays; 0 is all. */
  irSamples: number;
  /** Samples per process() block (32 by default; 16 when built for 16-sample hosts). */
  blockSamples?: 16 | 32;
};
export interface ModuleParts {
  header: ModuleHeader;
  params: Param[];
  ui: ModuleUi;
  meta: Record<string, string>;
  licence: Licence;
  source: string | null;
  presets: ModulePreset[];
  /** The DSP image, or two for a whole-unit sound: one for each DSP, in this order. Without any, the
   * file is only an exchange format for the source. */
  images: Uint8Array[];
}
export interface ModuleFile extends ModuleParts {
  /** Item id: first 16 bytes of the file's SHA-256, hex. */
  id: string;
  bytes: Uint8Array;
  /** Hex public key of a signature that verifies, or null. A wrong signature is an error. */
  signer: string | null;
}

/** What a sound takes of a DSP: cycles of a block, instructions, and words of internal memory, of its
 * state for each time it runs and of its data once. */
export interface Measured {
  cycles: number;
  code: number;
  state: number;
  data: number;
}
/** Import table indices referenced by a DSPX image (docs/sound-modules.md §5). */
export function dspxImportIds(image: Uint8Array): number[] {
  if (image.length < 64 || (image.length & 3) !== 0) throw new DecodeError("The DSP program image is truncated.");
  const v = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (v.getUint32(0, true) !== 0x4f485831) throw new DecodeError("The DSP program image has a bad magic.");
  const totalWords = v.getUint32(8, true);
  if (totalWords * 4 !== image.byteLength)
    throw new DecodeError("The DSP program image size does not match its header.");
  const nCode = v.getUint32(16, true);
  const nData = v.getUint32(20, true);
  const nRelocs = v.getUint32(28, true);
  const nImports = v.getUint32(32, true);
  const codeWords = Math.ceil((nCode * 3) / 2);
  const impOff = 16 + codeWords + nData + nRelocs * 2;
  if (impOff + nImports !== totalWords)
    throw new DecodeError("The DSP program image layout does not match its header.");
  return Array.from({ length: nImports }, (_, k) => v.getUint32((impOff + k) * 4, true));
}
/** Words of an image's initialised and cleared data (docs/sound-modules.md §5). */
// TRLC-LINKS: REQ-SND-733
function dataWords(image: Uint8Array): number {
  if (image.length < 28) return 0;
  const v = new DataView(image.buffer, image.byteOffset);
  return v.getUint32(20, true) + v.getUint32(24, true);
}
/** Of a whole-unit sound the larger half. */
// TRLC-LINKS: REQ-SND-733
export function measuredOf({ header: h, images }: Pick<ModuleParts, "header" | "images">): Measured {
  return {
    cycles: h.cycles || h.cyclesBound,
    code: h.codeWords48,
    state: h.stateInt,
    data: Math.max(0, ...images.map(dataWords)),
  };
}

// --- parameters ---
const FLAGS = [
  [1, (q: Param) => q.smooth],
  [2, (q: Param) => q.integer],
  [4, (q: Param) => q.tempo],
  [8, (q: Param) => q.resource === "ir"],
  [16, (q: Param) => q.resource === "model"],
  [32, (q: Param) => q.hold],
] as const;
// TRLC-LINKS: REQ-SND-723
function flagsOf(q: Param): number {
  return FLAGS.reduce((a, [bit, on]) => (on(q) ? a | bit : a), 0);
}
/** The PARM chunk. */
// TRLC-LINKS: REQ-SND-723
export function writeParams(params: Param[]): Uint8Array {
  const w = new Writer();
  for (const q of params) w.f32(q.min).f32(q.max).f32(q.def).f32(q.step).u32(flagsOf(q));
  return w.finish();
}
// TRLC-LINKS: REQ-SND-724
function readParams(b: Uint8Array, ui: ModuleUi): Param[] {
  const r = new Reader(b);
  const labels = new Map(
    ui.pages.flatMap((p) => p.items.filter((i) => i.widget !== "meter").map((i) => [i.p, i.label] as const)),
  );
  return Array.from({ length: b.length / 20 }, (_, i) => {
    const [min, max, def, step] = [r.f32(), r.f32(), r.f32(), r.f32()];
    const f = r.u32();
    const tempo = (f & 4) !== 0;
    const label = labels.get(i) ?? (tempo ? "tempo" : `P${i + 1}`);
    return {
      label,
      min,
      max,
      def,
      step,
      smooth: (f & 1) !== 0,
      integer: (f & 2) !== 0,
      tempo,
      ...resourceOf(f),
      ...holdOf(f),
    };
  });
}
// TRLC-LINKS: REQ-SND-724, REQ-SND-728
function resourceOf(flags: number): Pick<Param, "resource"> {
  if (flags & 8) return { resource: "ir" };
  return flags & 16 ? { resource: "model" } : {};
}
// TRLC-LINKS: REQ-SND-724
function holdOf(flags: number): Pick<Param, "hold"> {
  return flags & 32 ? { hold: true } : {};
}

// --- signature ---
/** What a signature covers: every chunk before SIGN with its tag and size, in file order. */
// TRLC-LINKS: REQ-SND-725
function signedDigest(chunks: Chunk[]): Promise<Uint8Array> {
  const w = new Writer().bytes(latin("OHSX-SIGN-1"));
  for (const c of chunks) w.bytes(latin(c.tag)).u32(c.data.length).bytes(c.data);
  return sha256(w.finish());
}
// TRLC-LINKS: REQ-SND-725
async function sign(chunks: Chunk[], seed: Uint8Array): Promise<Chunk> {
  const pub = await ed.getPublicKeyAsync(seed);
  return {
    tag: "SIGN",
    data: new Writer()
      .bytes(pub)
      .bytes(await ed.signAsync(await signedDigest(chunks), seed))
      .finish(),
  };
}
// TRLC-LINKS: REQ-SND-725
async function signerOf(chunks: Chunk[]): Promise<string | null> {
  const s = find(chunks, "SIGN");
  if (!s) return null;
  if (chunks.at(-1)?.tag !== "SIGN" || s.length !== 96)
    throw new DecodeError("The signature is not the last part of the file.");
  const pub = s.slice(0, 32);
  if (!(await ed.verifyAsync(s.slice(32), await signedDigest(chunks.slice(0, -1)), pub).catch(() => false)))
    throw new DecodeError("The signature does not match the contents. The file was changed after it was signed.");
  return hex(pub);
}

// --- file ---
// TRLC-LINKS: REQ-SND-723, REQ-SND-725
export async function writeModule(p: ModuleParts, seed: Uint8Array | null): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const bytesOf = (t: string | null) => (t === null ? null : enc.encode(t));
  const all: [string, Uint8Array | null][] = [
    ["MXHD", writeHeader(p)],
    ["PARM", writeParams(p.params)],
    ["UIJS", enc.encode(JSON.stringify(p.ui))],
    ["LICN", writeLicence(p.licence)],
    ["META", writeMeta(p.meta)],
    ...p.images.map((i): [string, Uint8Array] => ["DSPX", i]),
    ["PRES", bytesOf(presetsText(p.meta.module ?? "", p.presets))],
    ["SRCF", bytesOf(p.source)],
  ];
  const chunks = all.flatMap(([tag, data]) => (data ? [{ tag, data }] : []));
  if (seed) chunks.push(await sign(chunks, seed));
  return writeContainer("OHSX", chunks, p.licence.redistributable);
}
// TRLC-LINKS: REQ-SND-723
function writeHeader(p: ModuleParts): Uint8Array {
  const h = p.header;
  const w = new Writer().u32(1).u32(h.nIn).u32(h.nOut).u32(p.params.length).u32(classCode(h.cls));
  for (const k of HEADER_FIELDS) w.u32(h[k]);
  return w
    .u32((h.experimental ? EXPERIMENTAL : 0) | (SIZES.indexOf(h.size) << 1) | (h.unfinished ? UNFINISHED : 0))
    .u32(h.irSamples)
    .u32(h.blockSamples === 16 ? 16 : 0)
    .u32(0)
    .finish();
}
// TRLC-LINKS: REQ-SND-724
function readFlags(f: number): Pick<ModuleHeader, "experimental" | "size" | "unfinished"> {
  const size = SIZES[(f >> 1) & 3];
  if (!size || f >> 4) throw new DecodeError("The module header has flags that this studio does not know.");
  return { experimental: (f & EXPERIMENTAL) !== 0, size, unfinished: (f & UNFINISHED) !== 0 };
}
// TRLC-LINKS: REQ-SND-724
function readBlockSize(rawBlock: number, res1: number): 16 | 32 {
  if (res1 !== 0) throw new DecodeError("The module header has an unsupported block size or reserved field.");
  if (rawBlock === 16) return 16;
  if (rawBlock === 0 || rawBlock === 32) return 32;
  throw new DecodeError("The module header has an unsupported block size or reserved field.");
}
// TRLC-LINKS: REQ-SND-724
function readHeader(b: Uint8Array): { header: ModuleHeader; nParams: number } {
  const r = new Reader(b);
  if (r.u32() !== 1) throw new DecodeError("This module was built for another engine version.");
  const [nIn, nOut, nParams, code] = [r.u32(), r.u32(), r.u32(), r.u32()];
  const cls = CLASSES[code - 1];
  if (!cls || Math.max(nIn, nOut) > 4 || nParams > 40)
    throw new DecodeError("The module header has values out of range.");
  const rest = Object.fromEntries(HEADER_FIELDS.map((k) => [k, r.u32()])) as Record<
    (typeof HEADER_FIELDS)[number],
    number
  >;
  const flags = readFlags(r.u32());
  const irSamples = r.u32();
  const blockSamples = readBlockSize(r.u32(), r.u32());
  return { header: { nIn, nOut, cls, ...rest, ...flags, irSamples, blockSamples }, nParams };
}
const MAX_IR_SAMPLES = 144_000;
/** How much a sound plays of an impulse response. */
// TRLC-LINKS: REQ-SND-724, REQ-SND-770
function checkLength(irSamples: number, params: Param[]): void {
  const most = params.some((q) => q.resource === "ir") ? MAX_IR_SAMPLES : 0;
  if (irSamples > most) throw new DecodeError("The sound plays more of an impulse response than it can.");
}
/** The unit's own reader refuses these too, so the player learns of it here. */
// TRLC-LINKS: REQ-SND-969
function checkFigures(params: Param[]): void {
  const bad = params.find((p) => !hasGoodFigures(p));
  if (bad) throw new DecodeError(`The unit cannot calculate with the range, default or step of ${bad.label}.`);
}
/** The table of parameters in a DSP image, which the engine limits the values by: of each the lowest, highest and
 * default value and the flags but for the smoothing, which no player sees. */
// TRLC-LINKS: REQ-SND-977
function tableOf(image: Uint8Array): number[][] {
  const v = new DataView(image.buffer, image.byteOffset, image.length & ~3);
  const word = (i: number) => v.getUint32(4 * i, true);
  const data = 16 + Math.ceil((word(4) * 3) / 2);
  const table = data + word(data + word(9) + 4);
  return Array.from({ length: word(14) }, (_, k) => {
    const at = 4 * (table + 4 * k);
    return [...[0, 4, 8].map((n) => v.getFloat32(at + n, true)), v.getUint32(at + 12, true) & ~1];
  });
}
/** The player is shown the parameters of the file: they have to be those that the engine uses. */
// TRLC-LINKS: REQ-SND-977
function checkTables(params: Param[], images: Uint8Array[]): void {
  const shown = params.map((q) => [q.min, q.max, q.def, flagsOf(q) & ~1]);
  const isSame = (image: Uint8Array) => {
    const rows = tableOf(image);
    return rows.length === shown.length && rows.every((r, k) => r.every((x, i) => x === shown[k][i]));
  };
  let good = false;
  try {
    good = images.every(isSame);
  } catch {
    // the table is not in the image
  }
  if (!good) throw new DecodeError("The controls of the sound are not those of its DSP program.");
}
// TRLC-LINKS: REQ-SND-971
function checkVersion(version: string | undefined): void {
  if (!versionOf(version))
    throw new DecodeError("The version of the sound is not three numbers of at most 65535, such as 1.0.0.");
}
/** Every chunk once; the DSP image twice in a whole-unit sound, one for each DSP. */
// TRLC-LINKS: REQ-SND-724
function checkCounts(chunks: Chunk[], size: SoundSize): void {
  const count = (tag: string) => chunks.filter((c) => c.tag === tag).length;
  if (chunks.some((c) => c.tag !== "DSPX" && count(c.tag) > 1)) throw new DecodeError("The file has a part twice.");
  if (count("DSPX") !== (size === "unit" ? 2 : 1))
    throw new DecodeError("The file has the wrong number of DSP programs for its size.");
}
const utf8 = new TextDecoder("utf-8", { fatal: true });
// ENGMODEL-LINKS: IF-SND-MODULE-FILE, DO-SND-MODULE
// TRLC-LINKS: REQ-SND-064, REQ-SND-724, REQ-SND-725
export async function readModule(bytes: Uint8Array): Promise<ModuleFile> {
  const chunks = readContainer(bytes, "OHSX");
  const meta = readMeta(find(chunks, "META"));
  const { header, nParams } = readHeader(need(chunks, "MXHD"));
  checkCounts(chunks, header.size);
  const ui = readUi(need(chunks, "UIJS"), nParams);
  const params = readParams(need(chunks, "PARM"), ui);
  if (params.length !== nParams)
    throw new DecodeError("The module has another number of parameters than its header says.");
  const images = chunks.filter((c) => c.tag === "DSPX").map((c) => c.data);
  checkFigures(params);
  checkTables(params, images);
  checkVersion(meta.version);
  checkLength(header.irSamples, params);
  const src = find(chunks, "SRCF");
  const presets = readPresets(find(chunks, "PRES"), { module: meta.module ?? "", params });
  return {
    id: hex((await sha256(bytes)).subarray(0, 16)),
    bytes,
    header,
    params,
    ui,
    meta,
    presets,
    licence: readLicence(need(chunks, "LICN")),
    source: src ? utf8.decode(src) : null,
    images,
    signer: await signerOf(chunks),
  };
}

// --- keys ---
/** Short form of a public key for people: four groups of four. */
// TRLC-LINKS: REQ-SND-725
export function keyName(pub: string): string {
  return (pub.slice(0, 16).match(/.{4}/g) ?? []).join(" ");
}
// TRLC-LINKS: REQ-SND-725
export function newSeed(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(32));
}
// TRLC-LINKS: REQ-SND-725
export async function publicKey(seed: Uint8Array): Promise<string> {
  return hex(await ed.getPublicKeyAsync(seed));
}
