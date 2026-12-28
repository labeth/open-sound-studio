// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The records inside protocol messages, read and written: library items, presets, load, meters.
import { fromHex, hex, Reader, type Writer } from "./bytes.ts";
import type { SoundSize } from "./faustui.ts";
import { CLASSES, classCode, KIND_MODULE, type SoundClass } from "./ohx.ts";

/** Bits of an item record. */
const FLAG = {
  redistributable: 1,
  experimental: 2,
  signed: 4,
  waiting: 8,
  held: 16,
  hasSource: 32,
  large: 64,
  wholeUnit: 128,
  unfinished: 256,
  namesake: 512,
} as const;
const SOUND_FLAGS = [
  "experimental",
  "signed",
  "waiting",
  "held",
  "hasSource",
  "large",
  "wholeUnit",
  "unfinished",
  "namesake",
] as const;
interface SoundFlags {
  experimental: boolean;
  unfinished: boolean;
  signed: boolean;
  /** Kept, but not used until it is allowed: not signed, its maker not trusted, or its name held back. */
  waiting: boolean;
  /** Held back itself because a DSP stopped while it ran; then `waiting` is not set. */
  held: boolean;
  /** It waits because another file with its name is held back. */
  namesake: boolean;
  hasSource: boolean;
  /** Needs a DSP for itself. */
  large: boolean;
  /** Needs both. */
  wholeUnit: boolean;
}
const NUMBERS = [
  ["nIn", "u8"],
  ["nOut", "u8"],
  ["nParams", "u8"],
  ["events", "u16"],
  ["emits", "u16"],
  ["cycles", "u32"],
  ["codeWords48", "u32"],
  ["stateInt", "u32"],
  ["stateExt", "u32"],
] as const;
type SoundNumbers = Record<(typeof NUMBERS)[number][0], number>;
export interface RemoteSound extends SoundFlags, SoundNumbers {
  module: string;
  version: string;
  cls: SoundClass;
}
export interface RemoteItem {
  id: string;
  kind: number;
  size: number;
  name: string;
  redistributable: boolean;
  /** Presets that use it. */
  uses: number;
  /** What an amp model or an impulse response adds to the sound that plays it, per block. */
  cycles?: number;
  /** Present for sound modules (kind 8). */
  sound?: RemoteSound;
}
/** The number of the preset that plays and that the player may have changed. */
export const EDITED = 0xffff;
export interface PresetName {
  slot: number;
  name: string;
}
export interface Load {
  /** Thousandths of a block, per DSP. */
  dsp: [number, number];
  /** What is wrong with the preset, in words. */
  problems: string[];
}
export interface Meter {
  /** Thousandths of a block. */
  dsps: { load: number; peak: number }[];
}
/** A file on the unit's drive that it does not use, and why. */
export interface RefusedFile {
  file: string;
  reason: string;
}
/** What a yes for a file on the unit came to, and what the unit knows of the file. */
export interface Allowed {
  waits: boolean;
  held: boolean;
  namesake: boolean;
}
export interface Trouble {
  what: "overrun" | "refused" | "stopped";
  message: string;
}

/** A sound that nobody knows takes no more than others do. */
// TRLC-LINKS: REQ-SND-733
export function remoteSize(s: RemoteSound | undefined): SoundSize {
  if (s?.wholeUnit) return "unit";
  return s?.large ? "large" : "normal";
}
/** One LIBRARY_LIST item. Impulse responses and models use the same record, with cycles and zeros. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
export function readItem(r: Reader): RemoteItem {
  const [id, kind, size, f, name] = [hex(r.bytes(16)), r.u8(), r.u32(), r.u16(), r.str()];
  const [module, version, cls] = [r.str(), r.str(), CLASSES[r.u8() - 1] ?? "utility"];
  const numbers = Object.fromEntries(NUMBERS.map(([k, t]) => [k, r[t]()])) as SoundNumbers;
  const flags = Object.fromEntries(SOUND_FLAGS.map((k) => [k, (f & FLAG[k]) !== 0])) as unknown as SoundFlags;
  const it: RemoteItem = { id, kind, size, name, redistributable: (f & FLAG.redistributable) !== 0, uses: r.u16() };
  return kind === KIND_MODULE
    ? { ...it, sound: { module, version, cls, ...numbers, ...flags } }
    : { ...it, cycles: numbers.cycles };
}
// TRLC-LINKS: REQ-SND-741, REQ-SND-937
export function flagsOf({ sound, redistributable }: RemoteItem): number {
  const first = redistributable ? FLAG.redistributable : 0;
  return SOUND_FLAGS.reduce((f, k) => (sound?.[k] ? f | FLAG[k] : f), first);
}
// TRLC-LINKS: REQ-SND-741
export function writeItem(w: Writer, it: RemoteItem): void {
  const s = it.sound;
  w.bytes(fromHex(it.id)).u8(it.kind).u32(it.size).u16(flagsOf(it)).str(it.name);
  if (s) w.str(s.module).str(s.version).u8(classCode(s.cls));
  else w.str("").str("").u8(0);
  const numbers: Partial<SoundNumbers> = s ?? { cycles: it.cycles };
  for (const [k, t] of NUMBERS) w[t](numbers[k] ?? 0);
  w.u16(it.uses);
}

// TRLC-LINKS: REQ-SND-733, REQ-SND-748
function list<X>(r: Reader, f: (r: Reader) => X): X[] {
  return Array.from({ length: r.u16() }, () => f(r));
}
// TRLC-LINKS: REQ-SND-748
export function readNames(r: Reader): PresetName[] {
  return list(r, (x) => ({ slot: x.u16(), name: x.str() }));
}
// TRLC-LINKS: REQ-SND-741
export function writeNames(w: Writer, l: PresetName[]): Writer {
  w.u16(l.length);
  for (const p of l) w.u16(p.slot).str(p.name);
  return w;
}
// TRLC-LINKS: REQ-SND-748
export function readLoad(b: Uint8Array): Load {
  const r = new Reader(b);
  return { dsp: [r.u16(), r.u16()], problems: list(r, (x) => x.str()) };
}
// TRLC-LINKS: REQ-SND-741
export function writeLoad(w: Writer, l: Load): Writer {
  w.u16(l.dsp[0]).u16(l.dsp[1]).u16(l.problems.length);
  for (const p of l.problems) w.str(p);
  return w;
}
// TRLC-LINKS: REQ-SND-733
export function readRefused(r: Reader): RefusedFile[] {
  return list(r, (x) => ({ file: x.str(), reason: x.str() }));
}
/** The loads; the meters of the sounds, which follow them, are drawn from the preview. */
// TRLC-LINKS: REQ-SND-733
export function readMeter(p: Uint8Array): Meter {
  const r = new Reader(p);
  return { dsps: [0, 1].map(() => ({ load: r.u16(), peak: r.u16() })) };
}
// TRLC-LINKS: REQ-SND-733
export function readTrouble(p: Uint8Array): Trouble {
  const r = new Reader(p);
  const what = (["overrun", "refused", "stopped"] as const)[r.u8() - 1] ?? "stopped";
  r.bytes(2); // the DSP and the place in the chain
  return { what, message: r.str() };
}
