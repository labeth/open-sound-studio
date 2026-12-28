// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Changes that are made in the picture, as changes of the text.
import { slugOf } from "../lib/source.ts";
import type { Definition, Place, Tree } from "./tree.ts";
import type { Take } from "./words.ts";

export interface Change extends Place {
  insert: string;
}
// TRLC-LINKS: REQ-SND-966
export function written(x: number): string {
  return String(Number(x.toPrecision(6)));
}
// TRLC-LINKS: REQ-SND-966
export function setNumber({ from, to }: Place, v: number, { per }: Pick<Take, "per"> = {}): Change[] {
  return [{ from, to, insert: per ? String(Math.round(v * per)) : written(v) }];
}
/** A name that is not taken yet. */
// TRLC-LINKS: REQ-SND-966
export function freeName(wish: string, all: Definition[]): string {
  const taken = new Set(all.map((d) => d.name));
  let name = wish;
  for (let n = 2; taken.has(name); n++) name = `${wish}${n}`;
  return name;
}
/** What Faust reads as a word of its own, and what the unit fills in or looks for by its name. */
const TAKEN = `any acos asin atan atan2 attach button case ceil checkbox component cos declare effect enable environment
exp fabs fconstant ffunction float floor fmod freq fvariable gain gate hbargraph hgroup hslider import inputs int
letrec library log log10 max mem min mod nentry outputs par pow process prod prefix rdtable remainder rint round route
rwtable select2 select3 seq sin soundfile sqrt sum tan tempo tgroup vbargraph vgroup vslider waveform where with xor`;
const WORDS = new Set([...TAKEN.split(/\s+/), "control", "dx7", "ondemand", "lowest", "highest", "assertbounds"]);
/** A free name in the code for what the player calls it. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-987
export function nameFor(title: string, all: Definition[]): string {
  const own = slugOf(title).replace(/-/g, "_");
  // (the libraries of Faust have names of two letters)
  const fits = /^[a-z]\w\w/.test(own) && !WORDS.has(own);
  return freeName(fits ? own : `my_${own || "part"}`, all);
}
const COMMENT = /^\s*\/\//;
/** Where the lines about a definition begin: its own, or the comment that stands directly above it. */
// TRLC-LINKS: REQ-SND-966
export function above(text: string, d: Place): number {
  let at = text.lastIndexOf("\n", d.from - 1) + 1;
  while (at > 0) {
    const before = text.lastIndexOf("\n", at - 2) + 1;
    if (!COMMENT.test(text.slice(before, at))) break;
    at = before;
  }
  return at;
}
export type Num = Extract<Tree, { text: string }>;
/** Where a number of which nothing is known can go: from a tenth of it to ten times as much. */
// TRLC-LINKS: REQ-SND-955
export function rangeOf(v: number): Pick<Take, "lo" | "hi"> {
  if (v === 0) return { lo: 0, hi: 1 };
  const [lo, hi] = [v / 10, v * 10].sort((a, b) => a - b);
  return { lo, hi };
}
interface NewKnob {
  x: Num;
  /** What it is called on the unit. */
  label: string;
  take: Pick<Take, "lo" | "hi" | "log" | "whole" | "unit" | "per">;
  /** The definition that the number stands in. */
  outer: Definition;
  all: Definition[];
}
// TRLC-LINKS: REQ-SND-955
function stepOf({ lo, hi, whole }: NewKnob["take"]): number {
  return whole ? 1 : 10 ** Math.floor(Math.log10((hi - lo) / 100));
}
/** The number becomes a knob on the unit, in a line of its own in front of its definition. */
// TRLC-LINKS: REQ-SND-955
export function makeKnob(text: string, { x, label, take, outer, all }: NewKnob): Change[] {
  const { per = 1 } = take;
  const v = Number((Number.parseFloat(x.text) / per).toPrecision(3));
  const name = nameFor(label, all);
  const range = [v, Math.min(v, take.lo), Math.max(v, take.hi), stepOf(take)].map(written).join(", ");
  const at = above(text, outer);
  const unit = take.unit ? `[unit:${take.unit}]` : "";
  const insert = `// A knob on the unit.\n${name} = hslider("${label}${unit}${take.log ? "[scale:log]" : ""}", ${range});\n\n`;
  return [
    { from: at, to: at, insert },
    { from: x.from, to: x.to, insert: per === 1 ? name : `int(${name} * ${per})` },
  ];
}
/** Where a place is after some changes. */
// TRLC-LINKS: REQ-SND-966
export function shifted({ from, to }: Place, list: Change[]): Place {
  const by = (l: Change[]) => l.reduce((n, c) => n + c.insert.length - (c.to - c.from), 0);
  const start = by(list.filter((c) => c.to <= from));
  const end = by(list.filter((c) => c.to <= to && !(c.from === to && c.to === to)));
  return { from: from + start, to: to + end };
}
/** The text after some changes, which do not overlap. */
// TRLC-LINKS: REQ-SND-966
export function changed(text: string, list: Change[]): string {
  const from = list.map((c, i) => ({ ...c, i })).sort((a, b) => b.from - a.from || b.i - a.i);
  return from.reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);
}
