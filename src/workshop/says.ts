// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What the page says of a part and of a wire: in our words, in those of its author, or measured.
import { authorOf } from "./author.ts";
import { whatChanged } from "./change.ts";
import { saidOf } from "./comment.ts";
import { type Box, labelOf } from "./figure.ts";
import { giftOf, KEY_WORDS } from "./keys.ts";
import type { Measured } from "./measure.ts";
import { treeOf } from "./scene.ts";
import { bare, type Definition, everyPart, type Program } from "./tree.ts";
import { type Word, wordOf } from "./words.ts";

const STILL = 1e-5;
const SILENT = -66;
const LEAP = 0.01; // of its range, from one sample to the next: a sound leaps further
/** From where to where a number moves that is too slow to be heard; null for a sound. */
// TRLC-LINKS: REQ-SND-967
function movesIn({ wave }: Measured): [number, number] | null {
  let [lo, hi, leap] = [Infinity, 0, 0];
  for (let i = 1; i < wave.length; i++) {
    lo = Math.min(lo, wave[i]);
    hi = Math.max(hi, wave[i]);
    leap = Math.max(leap, Math.abs(wave[i] - wave[i - 1]));
  }
  return lo >= 0 && hi > STILL && leap < LEAP * hi ? [lo, hi] : null;
}
const known = new WeakMap<Measured, Carried>();
interface Carried {
  text: string;
  /** It is a number, and there is nothing to hear. */
  still: boolean;
  exact: string;
}
/** What a wire carries: a sound has a level, a number that stands still has a value, one that moves has two. */
// TRLC-LINKS: REQ-SND-967
export function carriedText(m: Measured | undefined): Carried {
  if (!m) return { text: "", still: false, exact: "" };
  const c = known.get(m) ?? carriedBy(m);
  known.set(m, c);
  return c;
}
// TRLC-LINKS: REQ-SND-967
function carriedBy(m: Measured): Carried {
  const v = m.wave.findLast((x) => x !== 0) ?? 0;
  // (a wire of an instrument is closed while no key is down)
  const still = m.wave.every((x) => x === 0 || Math.abs(x - v) <= STILL * Math.max(1, Math.abs(v)));
  if (still && Math.abs(v) > STILL) return { text: String(Number(v.toPrecision(3))), still, exact: String(v) };
  const moves = movesIn(m);
  if (moves) return { text: moves.map((x) => Number(x.toPrecision(2))).join(" to "), still: true, exact: "" };
  return { text: loudnessOf(m), still: false, exact: `${m.loud.toFixed(0)} dB` };
}
/** The parts that can press the tops of a wave. */
const BENDS = new Set(["ma.tanh", "tanh", "min", "max", "gl.asymX", "gl.hardX", "ef.cubicnl"]);
/** Whether a part, or something in it, bends the wave. */
// TRLC-LINKS: REQ-SND-967
export function bendsIn(b: Box, p: Program, all: Definition[]): boolean {
  const own = b.kind === "name" ? all.find((d) => d.name === b.code)?.body : treeOf(b, all);
  return !!own && everyPart(own).some((x) => BENDS.has(p.text.slice(x.from, x.to)));
}
/** What a part makes of the sound, measured on its two wires; null when one of them carries none. */
// TRLC-LINKS: REQ-SND-967
export function difference(a: Measured | undefined, b: Measured | undefined, bends: boolean): string | null {
  if (!a || !b || [a, b].some((m) => carriedText(m).still)) return null;
  return `${whatChanged(a, b, bends).join(". ")}.`;
}
const LEVELS: [least: number, word: string][] = [
  [-12, "loud"],
  [-24, "medium"],
  [-45, "quiet"],
  [SILENT, "faint"],
];
// TRLC-LINKS: REQ-SND-967
export function loudnessOf(m: Measured): string {
  return LEVELS.find(([least]) => m.loud >= least)?.[1] ?? "silent";
}
const NOT_KNOWN: Record<Box["kind"], Word> = {
  name: {
    name: "",
    says: "A part of this sound with a name of its own. Open it to see what it is made of.",
    hear: "Listen before and after it.",
  },
  input: {
    name: "",
    says: "What this part is handed in brackets where it is used.",
    hear: "It is the sound or the number that comes from there.",
  },
  closed: {
    name: "",
    says: "This part cannot be drawn: it is worked out before the sound runs. It stays as it is written.",
    hear: "You can still listen in front of it and behind it.",
  },
  part: {
    name: "",
    says: "A part from a library that has no explanation here yet.",
    hear: "Listen before and after it.",
  },
  group: { name: "", says: "", hear: "Look inside to see its parts and to change them." },
  knob: { name: "", says: "A number that you turn on the unit.", hear: "What it changes is what it is joined to." },
};
/** Where the words of a part come from. */
export type Said = Word & { by: "us" | "author" | "nobody" };
/** Knobs that the library has ready. */
const READY_KNOBS = /^(syncMenu|envelope|level)$/;
/** A definition that is made of knobs, and nothing else. */
// TRLC-LINKS: REQ-SND-968
function knobsIn(d: Definition): string | null {
  const ready = everyPart(d.body).filter((x) => x.t === "member" && READY_KNOBS.test(x.name));
  const all = everyPart(d.body).filter((x) => !ready.some((r) => x.from >= r.from && x.to <= r.to));
  const knobs = all.flatMap((x) => (x.t === "control" ? [labelOf(x.label)] : []));
  return knobs.length && !all.some((x) => x.t === "name") ? `Its knobs on the unit: ${knobs.join(", ")}.` : null;
}
/** A box that gives out what its knobs say, and no sound. */
// TRLC-LINKS: REQ-SND-967
export function givesKnobs(b: Box, all: Definition[]): boolean {
  if (b.kind === "knob") return true;
  const d = b.kind === "name" ? all.find((x) => x.name === b.code) : undefined;
  return d ? knobsIn(d) !== null : READY_KNOBS.test(b.code.split(".")[1]);
}
// TRLC-LINKS: REQ-SND-968
function ofOwn(b: Box, p: Program, all: Definition[]): Said {
  const d = all.find((x) => x.name === b.code);
  const gift = giftOf(d);
  if (gift) return { name: "", says: `Comes from the key. ${KEY_WORDS[gift].says}`, hear: "It is a number.", by: "us" };
  const says = d && (saidOf(p.text, d) || knobsIn(d));
  return says ? { ...NOT_KNOWN.name, says, by: "author" } : { ...NOT_KNOWN.name, by: "nobody" };
}
const NAMED = 3;
/** The first of some names, each once, and how many more there are. */
// TRLC-LINKS: REQ-SND-968
function listed(names: string[]): string {
  const all = [...new Set(names)];
  const more = all.length > NAMED + 1 ? [`${all.length - NAMED} more`] : [];
  const some = [...all.slice(0, more.length ? NAMED : all.length), ...more];
  return some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some.at(-1)}` : `${some[0]}, ${names.length} times`;
}
/** Of a part that stands in the text by itself. */
// TRLC-LINKS: REQ-SND-968
function ofPart(b: Box, p: Program, all: Definition[]): Said {
  const x = treeOf(b, all);
  const f = x?.t === "call" ? bare(x.f) : x;
  const ours = f && b.kind !== "input" ? wordOf(f, b.code) : null;
  if (ours) return { ...ours, by: "us" };
  const theirs = authorOf(p, b.code)?.text;
  return theirs ? { ...NOT_KNOWN[b.kind], says: theirs, by: "author" } : { ...NOT_KNOWN[b.kind], by: "nobody" };
}
// TRLC-LINKS: REQ-SND-968
export function wordsOf(b: Box, p: Program, all: Definition[]): Said {
  if (b.holds) return { ...NOT_KNOWN.group, says: `Made of ${listed(b.holds)}.`, by: "us" };
  return b.kind === "name" ? ofOwn(b, p, all) : ofPart(b, p, all);
}
/** The first sentence, for the picture. */
// TRLC-LINKS: REQ-SND-968
export function firstSentence(text: string): string {
  return /^[\s\S]*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
}
