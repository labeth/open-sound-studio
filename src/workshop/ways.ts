// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// "What should change?" in words of the ear, and one to three ways to do it. A way is a small change of the text,
// or a knob that is turned; it is chosen by what the program has and by the place that the player points at.
import type { SourceFile } from "../lib/bundle.ts";
import type { Values } from "../state/doc.ts";
import { titleOf } from "./comment.ts";
import { COSTS, type Cost } from "./costs.ts";
import { above, type Change, changed, freeName, setNumber, written } from "./edit.ts";
import { rowFrom } from "./groups.ts";
import { type KeyGift, takesOfKey } from "./keys.ts";
import { moves, ofNumber } from "./movers.ts";
import { offeredIn, type Turned, turnedIn } from "./numbers.ts";
import { parse } from "./parse.ts";
import { PIECES, type Piece } from "./pieces.ts";
import { allDefinitions } from "./probe.ts";
import {
  bare,
  type Definition,
  definitionsOf,
  everyPart,
  type Place,
  type Program,
  samePlace,
  type Tree,
  within,
} from "./tree.ts";

export interface Way {
  /** By which it is told apart, when two can have one name. */
  id?: string;
  name: string;
  /** One sentence: what it does. */
  says: string;
  changes: Change[];
  /** The knobs that it turns, in place of a change of the text. */
  turns?: Values;
  /** The lines of code that it writes, or the knob that it turns. */
  shows: string;
  /** The definition that is new or changed. */
  mark: string;
  /** What has happened when it is taken. */
  done: string;
  /** Files that it brings into the sound. */
  files?: SourceFile[];
  /** What it costs on the unit; nothing for a number that is turned. */
  cost?: Cost;
}
export interface Spot {
  program: Program;
  all: Definition[];
  /** The definition that is open. */
  shown: Definition;
  /** Behind this part; null where the sound comes in. */
  behind: Place | null;
  /** How many signals the wire has. */
  width: number;
  /** How many signals come out of the whole sound. */
  out: number;
  instrument: boolean;
  /** The knobs as they stand, with their ranges. */
  knobs: { label: string; unit: string; v: number; min: number; max: number }[];
}

// --- putting a piece in ---
/** The row of a definition without the brackets around it and the definitions behind it. */
// TRLC-LINKS: REQ-SND-953
export function rowOf(d: Definition): Tree {
  const body = bare(d.body);
  return body.t === "with" ? bare(body.a) : body;
}
// TRLC-LINKS: REQ-SND-953
function isRow(x: Tree): boolean {
  return x.t === "join" && [":", "<:", ":>"].includes(x.op);
}
/** Whether something can follow a part without brackets around the two: it stands in a row, or alone. */
// TRLC-LINKS: REQ-SND-953
function standsFree(at: Place, d: Definition): boolean {
  const parts = everyPart(d.body);
  const x = parts.find((p) => samePlace(p, at));
  if (x && x.t === "join" && !isRow(x)) return false;
  const holders = parts.filter((p) => isRow(p) || p.t === "brackets" || p.t === "with");
  return samePlace(d.body, at) || holders.some((p) => within(p).some((y) => samePlace(y, at)));
}
/** A part for each of the signals of a wire. */
export const forEach = (width: number, name: string) => (width > 1 ? `par(i, ${width}, ${name})` : name);
/** The change that puts a name on a wire. */
// TRLC-LINKS: REQ-SND-953
function onWire(s: Spot, name: string): Change[] {
  return joined(s, forEach(s.width, name));
}
/** The change that puts a part behind a place; with `<:` each of its ends gets the one signal that is there. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-982
export function joined({ program, shown, behind }: Spot, piece: string, op: ":" | "<:" = ":"): Change[] {
  if (!behind) {
    const row = rowOf(shown);
    const free = row.t !== "join" || isRow(row);
    const start: Change = { from: row.from, to: row.from, insert: `${piece} : ${free ? "" : "("}` };
    return free ? [start] : [start, { from: row.to, to: row.to, insert: ")" }];
  }
  const { from, to } = behind;
  if (standsFree(behind, shown)) return [{ from: to, to, insert: ` ${op} ${piece}` }];
  return [{ from, to, insert: `(${program.text.slice(from, to)} ${op} ${piece})` }];
}
/** Behind all keys of an instrument: what rings on must not stop with the key. */
// TRLC-LINKS: REQ-SND-953
export function behindKeys({ program }: Spot, name: string, op: ":" | "<:" = ":"): Change[] {
  const own = definitionsOf(program.body);
  const effect = own.find((d) => d.name === "effect");
  if (effect) return [{ from: effect.body.to, to: effect.body.to, insert: ` ${op} ${name}` }];
  const process = own.find((d) => d.name === "process");
  if (!process) return [];
  const { to } = process;
  return [
    {
      from: to,
      to,
      insert: `\n\n// What all keys go through together.\neffect = ${op === "<:" ? "_ <: " : ""}${name};`,
    },
  ];
}
/** The top definition around a place: what is new stands in front of it. */
// TRLC-LINKS: REQ-SND-953
export function outerOf({ program, shown }: Spot): Definition {
  return definitionsOf(program.body).find((d) => d.from <= shown.from && shown.to <= d.to)!;
}
/** Behind the part that takes the pitch, and before the one that the key opens and closes: so a second tone goes through
 * all that the first one goes through, and ends with the key. */
// TRLC-LINKS: REQ-SND-953
function beforeKey(s: Spot): Spot | null {
  const process = definitionsOf(s.program.body).find((d) => d.name === "process");
  if (!process) return null;
  const row = rowFrom(rowOf(process));
  const at = row.findIndex((y) => takesOfKey(y, s.all).includes("gate"));
  if (at < 1) return null;
  const tone = row.slice(0, at).findLast((y) => takesOfKey(y, s.all).includes("freq"));
  return { ...s, shown: process, behind: tone ?? row[at - 1], width: 1 };
}
const PLACES: Record<Piece["at"], (s: Spot) => Spot | null> = {
  wire: (s) => s,
  keys: (s) => s,
  tone: beforeKey,
};
/** Where the parts of a wish go; "keys" is behind all keys together, null when no part is added. */
// TRLC-LINKS: REQ-SND-953
export function landing(w: Wish, s: Spot): Spot | "keys" | null {
  const [k] = w.pieces;
  if (!k) return null;
  const { at }: Piece = PIECES[k];
  return at === "keys" && s.instrument ? "keys" : PLACES[at](s);
}
/** What is different between two texts, as one change. */
// TRLC-LINKS: REQ-SND-953
function between(a: string, b: string): Change {
  const most = Math.min(a.length, b.length);
  let [start, end] = [0, 0];
  while (start < most && a[start] === b[start]) start++;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { from: start, to: a.length - end, insert: b.slice(start, b.length - end) };
}
/** A piece with one of its numbers moved from the start, as if the player had let something move it. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-984
function letMove({ moved }: Piece, s: Spot, w: Way): Way {
  if (!moved) return w;
  const text = changed(s.program.text, w.changes);
  const program = parse(text);
  const all = allDefinitions(program);
  const part = all.find((d) => d.name === w.mark)!;
  const numbers = offeredIn(part.body, { text, all, outer: part }).filter((n) => n.t === "number");
  const target = ofNumber(numbers.find((n) => n.take?.name === moved.what)!)!;
  const m = moves(moved.by, { program, all, target, part, hears: true, labels: s.knobs.map((k) => k.label) }, part);
  return { ...w, changes: [between(s.program.text, changed(text, m.changes))], shows: `${m.shows}\n${w.shows}` };
}
// TRLC-LINKS: REQ-SND-953
export function putIn(p: Piece, s: Spot): Way[] {
  const at = PLACES[p.at](s);
  const lacks = (g: KeyGift) => !s.all.some((d) => d.name === g);
  if (!at || (p.needs && lacks(p.needs))) return [];
  const name = freeName(p.slug, s.all);
  const outer = above(s.program.text, outerOf(at));
  const lines = `// "${p.name}": ${p.says}\n${name} = ${p.code};`;
  const joins = p.at === "keys" && s.instrument ? behindKeys(at, forEach(at.out, name)) : onWire(at, name);
  return [
    letMove(p, s, {
      name: p.name,
      says: p.says,
      changes: [{ from: outer, to: outer, insert: `${lines}\n\n` }, ...joins],
      shows: lines,
      mark: name,
      done: `“${p.name}” is a new part`,
    }),
  ];
}

// --- turning what is there ---
/** A number of a function that does what is wanted when it goes up or down. */
export interface Turn {
  /** The function, and which of its numbers. */
  of: string;
  nth: number;
  times: number;
  /** At least this far, for a number that begins near nothing. */
  least?: number;
  name: string;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// TRLC-LINKS: REQ-SND-953
function further(v: number, t: Turn, [lo, hi]: [lo: number, hi: number]): number {
  const goal = t.times > 1 ? Math.max(v * t.times, t.least ?? 0) : v * t.times;
  return Number(clamp(goal, lo, hi).toPrecision(2));
}
// TRLC-LINKS: REQ-SND-953
function turnNumber(n: Extract<Turned, { t: "number" }>, t: Turn, s: Spot): Way[] {
  const v = Number.parseFloat(n.x.text);
  const to = further(v, t, n.take ? [n.take.lo, n.take.hi] : [-Infinity, Infinity]);
  if (to === v) return [];
  const changes = setNumber(n.x, to);
  const { from, to: end } = n.outer;
  const [c] = changes;
  const line = s.program.text.slice(from, c.from) + c.insert + s.program.text.slice(c.to, end);
  const what = n.take ? `“${n.take.name}”` : "a number";
  const now = `${written(to)} ${n.take?.unit ?? ""}`.trim();
  const says = `Turns ${what} from ${n.x.text} to ${now}.`;
  const done = `${what} in “${titleOf(n.outer.name, { text: s.program.text, definitions: s.all })}” went from ${n.x.text} to ${now}. No part was added`;
  return [{ name: t.name, says, changes, shows: line, mark: n.outer.name, done }];
}
// TRLC-LINKS: REQ-SND-953
function turnKnob({ label, mark }: { label: string; mark: string }, t: Turn, s: Spot): Way[] {
  const k = s.knobs.find((x) => x.label === label);
  if (!k) return [];
  const to = further(k.v, t, [k.min, k.max]);
  if (to === k.v) return [];
  const [was, now] = [k.v, to].map((v) => `${written(v)} ${k.unit}`.trim());
  const says = `Turns the knob “${label}” from ${was} to ${now}. The code stays as it is.`;
  const done = `the knob “${label}” went from ${was} to ${now}. No part was added`;
  return [{ name: t.name, says, changes: [], turns: { [label]: to }, shows: `${label}: ${now}`, mark, done }];
}
/** The first of its numbers in a definition, or the knob that stands for it. */
// TRLC-LINKS: REQ-SND-953
function meantIn(outer: Definition, t: Turn, s: Spot): Turned | undefined {
  const { text } = s.program;
  const calls = everyPart(outer.body).filter((x) => x.t === "call");
  const args = calls
    .filter((x) => text.slice(x.f.from, x.f.to) === t.of && x.args[t.nth])
    .map((x) => ({ ...x, args: [x.args[t.nth]] }));
  return args.flatMap((x) => turnedIn(x, { text, all: s.all, outer }))[0];
}
// TRLC-LINKS: REQ-SND-953
function turnIt(t: Turn, s: Spot): Way[] {
  const all = definitionsOf(s.program.body);
  const outer = all.find((d) => meantIn(d, t, s));
  const n = outer && meantIn(outer, t, s);
  if (!n) return [];
  return n.t === "knob" ? turnKnob({ label: n.label, mark: outer.name }, t, s) : turnNumber(n, t, s);
}

// --- the words ---
export interface Wish {
  word: string;
  for?: "instrument" | "effect";
  /** The loudness itself is what should change. */
  loudness?: true;
  turns?: Turn[];
  pieces: (keyof typeof PIECES)[];
}
const MOST = 4;
/** A piece with what it costs where it goes: once behind all keys, else on each wire and for each key. */
// TRLC-LINKS: REQ-SND-960
function priced(k: keyof typeof PIECES, s: Spot): Way[] {
  const p: Piece = PIECES[k];
  const each = s.instrument && p.at !== "keys";
  const wires = { wire: s.width, keys: s.instrument ? s.out : s.width, tone: 1 }[p.at];
  return putIn(p, s).map((w) => ({ ...w, cost: { percent: COSTS[k] * wires, each } }));
}
// TRLC-LINKS: REQ-SND-953
export function waysTo(w: Wish, s: Spot): Way[] {
  return [...(w.turns ?? []).flatMap((t) => turnIt(t, s)), ...w.pieces.flatMap((k) => priced(k, s))].slice(0, MOST);
}
