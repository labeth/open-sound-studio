// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One file with everything that a user has made: JSON, in which bytes are {"$bytes": base64}.
import { base64, fromBase64 } from "./bytes.ts";
import { MAX_BLOCKS, PARTS, PLAIN_JOBS, type Preset, SNAPSHOTS, SWITCHES } from "./preset.ts";
import { any, below, bytes, type Check, flag, list, number, object, oneOf, record, text } from "./shape.ts";

export const ARCHIVE_EXT = "studio";
const FORMAT = "sound-studio";
const VERSION = 1;

/** A sound as the file has it: its source, or the unit file that was received. The rest is made from them. */
export interface KeptSound {
  id: string;
  origin: "mine" | "shared";
  lang: "faust" | "c";
  modified: number;
  source?: string;
  ui?: string | null;
  file?: Uint8Array;
  presets: { name: string; params: Record<string, number> }[];
  values?: Record<string, number>;
}
/** A text that is not stored as a sound. */
export interface KeptText {
  id: string;
  lang: "faust" | "c";
  source: string;
  ui: string | null;
  presets: KeptSound["presets"];
  title: string;
  values: Record<string, number>;
}
export interface Archive {
  /** When it was saved, ms since 1970. */
  at: number;
  sounds: KeptSound[];
  presets: Preset[];
  /** Impulse responses and amp models, in the form of the unit. */
  data: { name: string; bytes: Uint8Array }[];
  texts: KeptText[];
  /** What the studio notes beside them, by its name in the store. */
  notes: Record<string, unknown>;
  favourites: string[];
  author: string;
  /** The seed of the signing key, if the user wants it in the file. */
  seed: Uint8Array | null;
}
// TRLC-LINKS: REQ-SND-669
export function writeArchive(content: Archive): string {
  const pack = (_: string, v: unknown) => (v instanceof Uint8Array ? { $bytes: base64(v) } : v);
  return JSON.stringify({ format: FORMAT, v: VERSION, ...content }, pack);
}

const numbers = record(number);
const fields = record(() => true);
const TEXT = { id: text, lang: oneOf("faust", "c"), presets: list(object({ name: text, params: numbers })) };
const SOUND = any(
  object(
    { ...TEXT, origin: oneOf("mine"), modified: number, source: text },
    { ui: any(text, oneOf(null)), values: numbers },
  ),
  object({ ...TEXT, origin: oneOf("shared"), modified: number, file: bytes }),
);
const MIX = object({ level: number, pan: number, mute: flag });
const PATTERN = object({ steps: number, lanes: list(list(number)) });
const CONTROL = object(
  { label: text, min: number, max: number, def: number, step: number, smooth: flag, integer: flag, tempo: flag },
  { resource: oneOf("ir", "model"), scale: oneOf("lin", "log", "exp") },
);
const BLOCK = object(
  {
    ...{ key: text, part: oneOf(...PARTS), module: text, version: text, item: text, on: flag, stereo: flag },
    ...{ params: numbers, data: record(object({ item: text, name: text })) },
  },
  { sound: text, controls: list(CONTROL), more: fields },
);
const JOB = { as: fields };
const SWITCH = any(
  object({ do: oneOf(...PLAIN_JOBS) }),
  object({ do: oneOf("block"), block: text }),
  object({ do: oneOf("hold"), block: text, param: text }),
  object({ do: oneOf("snapshot"), n: below(SNAPSHOTS) }),
  object({ do: oneOf("kept"), ...JOB }, { on: text }),
);
const KEPT_PEDAL = object(JOB, { on: text });
const KEPT = object(
  {},
  {
    pedals: object({}, { 1: KEPT_PEDAL, 2: KEPT_PEDAL }),
    parts: object({}, { guitar: fields, keys: fields, drums: fields }),
    more: fields,
  },
);
const PRESET = object(
  {
    ...{ id: text, name: text, tempo: number, modified: number, blocks: list(BLOCK) },
    mix: object({ guitar: MIX, keys: MIX, drums: MIX }),
    keys: object({ octave: number, bend: number, velocity: any(number, oneOf("linear", "soft", "hard")) }),
    drums: object({ swing: number, chain: list(number), notes: list(number), patterns: list(PATTERN) }),
    midi: object({ plays: oneOf("keys", "drums", null), channel: number }),
    snapshots: list(
      object({ name: text, used: flag, on: record(flag), params: record(numbers) }, { tempo: number, more: fields }),
      SNAPSHOTS,
    ),
    snapshot: below(SNAPSHOTS),
    switches: list(SWITCH, SWITCHES),
    pedals: list(object({ pedal: oneOf(1, 2), block: text, param: text, heel: number, toe: number })),
  },
  { kept: KEPT },
);
/** No more sounds in a part, and no other pattern in the chain, than there can be. */
// TRLC-LINKS: REQ-SND-670
function fitsParts(v: unknown): boolean {
  const { blocks, drums } = v as Preset;
  const full = PARTS.some((p) => blocks.filter((b) => b.part === p).length > MAX_BLOCKS[p]);
  return !full && drums.chain.every(below(drums.patterns.length));
}
const LISTS: { [K in "sounds" | "presets" | "data" | "texts" | "favourites"]: Check } = {
  sounds: SOUND,
  presets: (v) => PRESET(v) && fitsParts(v),
  data: object({ name: text, bytes }),
  texts: object({ ...TEXT, source: text, ui: any(text, oneOf(null)), title: text, values: numbers }),
  favourites: text,
};
const FRAME = object({
  ...{ at: number, author: text, seed: () => true },
  ...{ notes: record(() => true), ...Object.fromEntries(Object.keys(LISTS).map((k) => [k, Array.isArray])) },
});
const SEED = any(oneOf(null), (v) => bytes(v) && (v as Uint8Array).length === 32);
/** The bytes of a text; damaged ones are no bytes, so that only the entry that has them is left out. */
// TRLC-LINKS: REQ-SND-670
function bytesOf(packed: string): Uint8Array | false {
  try {
    return fromBase64(packed);
  } catch {
    return false;
  }
}
// TRLC-LINKS: REQ-SND-670
function parse(json: string): unknown {
  const unpack = (_: string, v: unknown) =>
    object({ $bytes: text })(v) ? bytesOf((v as { $bytes: string }).$bytes) : v;
  try {
    return JSON.parse(json, unpack);
  } catch {
    return null;
  }
}
/** What the file holds, and the number of its entries that are damaged, which are left out. */
// TRLC-LINKS: REQ-SND-670
export function readArchive(json: string): { all: Archive; damaged: number } {
  const v = parse(json);
  if (!object({ format: oneOf(FORMAT), v: number })(v))
    throw new Error("This is not a file with the work of a studio.");
  if ((v as { v: number }).v > VERSION) throw new Error("A newer version of the studio saved this file.");
  if (!FRAME(v)) throw new Error("This file is damaged.");
  const all = { ...(v as Archive) };
  let damaged = SEED(all.seed) ? 0 : 1;
  if (damaged) all.seed = null;
  for (const k of Object.keys(LISTS) as (keyof typeof LISTS)[]) {
    const good = (all[k] as unknown[]).filter(LISTS[k]);
    damaged += all[k].length - good.length;
    Object.assign(all, { [k]: good });
  }
  return { all, damaged };
}
