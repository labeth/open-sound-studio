// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What can move a number of a part while the sound plays: a slow wave, the playing, the key, the time, a pedal. Each
// gives a value from 0 to 1, and the number goes between two others that the player sets: so it never leaves them.
import { titleOf } from "./comment.ts";
import { above, type Change, freeName, written } from "./edit.ts";
import type { Turned, Use } from "./numbers.ts";
import { bare, type Definition, definitionsOf, everyPart, type Place, type Program, type Tree } from "./tree.ts";
import type { Way } from "./ways.ts";
import type { Take } from "./words.ts";

export type Mover = "wave" | "hard" | "strength" | "pitch" | "time" | "pedal";
interface Kind {
  name: string;
  says: string;
  /** What the number is at its two ends. */
  low: string;
  high: string;
  /** Lines behind `with`: `up` goes from 0 to 1. */
  code: string;
  /** What the sound has to have for it. */
  needs?: "sound" | "gain" | "freq" | "gate";
}
const SMOOTH = "si.smooth(ba.tau2pole(0.005))"; // no step is heard as a click
const UNIT = "max(0) : min(1)";
export const MOVERS: Record<Mover, Kind> = {
  wave: {
    name: "A slow wave",
    says: "goes to and fro by itself, again and again",
    ...{ low: "when the wave is down", high: "when the wave is up" },
    code: `// "Times a second", 0.05 to 10: how fast the wave goes to and fro.
speed = 0.5;
up = os.osc(speed) * 0.5 + 0.5;`,
  },
  hard: {
    name: "How hard you play",
    says: "goes up when the sound that comes in here gets stronger, and back when it fades",
    ...{ low: "when it is quiet", high: "when it is loud" },
    needs: "sound",
    code: `// "Loud from", -40 to 0 dB: so strong the sound has to be for the highest value.
loud = -14;
// "Way back", 0.05 to 2 s: how long it takes to go back.
back = 0.2;
up = sound : an.amp_follower_ar(0.005, back) : max(0.0001) : ba.linear2db : -(loud - 36) : /(36) : ${UNIT} : ${SMOOTH};`,
  },
  strength: {
    name: "How hard you hit the key",
    says: "is higher for a hard key than for a soft one",
    ...{ low: "for the softest key", high: "for the hardest key" },
    needs: "gain",
    code: `up = gain : ${UNIT} : ${SMOOTH};`,
  },
  pitch: {
    name: "Which key you press",
    says: "is higher for a high key than for a low one",
    ...{ low: "for the lowest key", high: "for the highest key" },
    needs: "freq",
    code: `up = log(max(1, freq) / 65.4) / log(32) : ${UNIT} : ${SMOOTH};`,
  },
  time: {
    name: "Time since the key went down",
    says: "begins at one value with each key, and goes to the other",
    ...{ low: "when the key goes down", high: "when the time is over" },
    needs: "gate",
    code: `// "Takes", 0.02 to 8 s: how long the way is.
takes = 0.8;
again = gate > gate';
up = (+(1 / (ma.SR * takes)) : min(1)) ~ *(1 - again) : ${SMOOTH};`,
  },
  pedal: {
    name: "A pedal or a knob",
    says: "follows a knob of the unit, which a pedal can turn, too",
    ...{ low: "when the pedal is up", high: "when the pedal is down" },
    code: "",
  },
};
/** By this the picture knows a definition that moves a number. */
const PREFIX = "move_";
export const isMover = (d: Definition) => d.name.startsWith(PREFIX);

/** The definitions that move a number of a part, by what the part names. */
// TRLC-LINKS: REQ-SND-984
export function moversOf(x: Tree, all: Definition[]): Definition[] {
  const seen = new Set<Definition>();
  const follow = (t: Tree): Definition[] =>
    everyPart(t)
      .flatMap((p) => (p.t === "name" ? all.filter((d) => d.name === p.text) : []))
      .flatMap((d) => {
        if (seen.has(d)) return [];
        seen.add(d);
        return isMover(d) ? [d] : follow(d.body);
      });
  return follow(x);
}
/** What is moved: a number in the text, or a knob, which then sets one of the two ends. */
export interface Target {
  name: string;
  v: number;
  range: Pick<Take, "lo" | "hi" | "log" | "unit">;
  /** What the new definition takes the place of. */
  at: Place;
  knob?: Use;
}
/** What has to be known to let something move a number. */
export interface Movable {
  program: Program;
  all: Definition[];
  target: Target;
  /** The definition of the part, which holds the number. */
  part: Definition;
  /** One signal goes into the part, so that it can be told how strong it is. */
  hears: boolean;
  /** The names of the knobs that there are. */
  labels: string[];
}
/** A number as something to be moved; null for one that may not change while the sound plays. A count, such as that of
 * the samples of an echo, would jump. */
// TRLC-LINKS: REQ-SND-984
export function ofNumber({ x, take }: Extract<Turned, { t: "number" }>): Target | null {
  if (!take || take.whole || take.per) return null;
  return { name: take.name, v: Number.parseFloat(x.text), range: take, at: x };
}
// TRLC-LINKS: REQ-SND-984
export function moversFor({ target, part, all, hears }: Movable): Mover[] {
  if (isMover(part)) return [];
  const has: Record<NonNullable<Kind["needs"]>, boolean> = {
    sound: hears && !part.params.length,
    gain: named(all, "gain"),
    freq: named(all, "freq"),
    gate: named(all, "gate"),
  };
  const there = (k: Mover) => {
    const { needs } = MOVERS[k];
    return !needs || has[needs];
  };
  // (a knob is one already)
  return (Object.keys(MOVERS) as Mover[]).filter((k) => there(k) && (k !== "pedal" || !target.knob));
}
const named = (all: Definition[], name: string) => all.some((d) => d.name === name && !d.params.length);
const TIMES = 3;
const PART = 0.3;
const DECIBELS = 6;
const DOWN = 4; // times as weak, or 12 dB
/** What makes the sound louder when it goes up. */
const LOUD = /^(strength|loud|volume|level|gain|output)/i;
const isLoud = ({ name, range }: Pick<Target, "name" | "range">) => range.unit === "dB" || LOUD.test(name);
const short = (v: number) => Number(v.toPrecision(2));
/** The two values between which it goes at first: well apart around the one that it has, and inside its range. */
// TRLC-LINKS: REQ-SND-984
function endsAround(v: number, { lo, hi, log, unit }: Pick<Take, "lo" | "hi" | "log" | "unit">): [number, number] {
  const by = Math.min((hi - lo) * PART, unit === "dB" ? DECIBELS : Infinity);
  const [a, b] = log && v > 0 ? [v / TIMES, v * TIMES] : [v - by, v + by];
  return [Math.max(lo, short(a)), Math.min(hi, short(b))];
}
/** Of what makes the sound louder it goes only down from where it stands, or else its tops would be cut off. */
// TRLC-LINKS: REQ-SND-964
export function endsOf({ name, v, range }: Pick<Target, "name" | "v" | "range">): [number, number] {
  if (!isLoud({ name, range })) return endsAround(v, range);
  const { lo, hi, log, unit } = range;
  const by = unit === "dB" ? 2 * DECIBELS : (hi - lo) * PART;
  const low = Math.max(lo, short(log && v > 0 ? v / DOWN : v - by));
  // (at the lower end of its range there is only one way to go)
  return low < v ? [low, v] : endsAround(v, range);
}
const indented = (code: string) =>
  code
    .split("\n")
    .filter(Boolean)
    .map((l) => `    ${l}\n`)
    .join("");
/** Where a knob is one of the ends, the other one lies where there is more room. */
// TRLC-LINKS: REQ-SND-984
function beyond(target: Target): number {
  const { v, range } = target;
  const [a, b] = endsOf(target);
  if (b === v) return a;
  return range.hi - v >= v - range.lo || b / v >= TIMES ? b : a;
}
/** The two lines that say between what the number goes. */
// TRLC-LINKS: REQ-SND-984
function endLines(k: Mover, { target, program: { text } }: Movable): string {
  const { low, high } = MOVERS[k];
  const { name, range, knob } = target;
  const said = `${written(range.lo)} to ${written(range.hi)}${range.unit ? ` ${range.unit}` : ""}`;
  const headed = (title: string, when: string) => `// "${title}", ${said}: ${name} ${when}.`;
  if (knob) {
    const { from, to } = knob.control;
    return `// The knob “${name}” sets where it begins: ${low}.
low_end = ${text.slice(from, to)};
${headed("Goes to", high)}
high_end = ${written(beyond(target))};`;
  }
  const [a, b] = endsOf(target);
  return `${headed("Lowest", low)}\nlow_end = ${written(a)};\n${headed("Highest", high)}\nhigh_end = ${written(b)};`;
}
/** From the lower end to the higher one, in equal steps or by equal factors. */
export const WAYS = ["low_end + (high_end - low_end) * up", "low_end * pow(high_end / low_end, up)"];
/** What stands around the knob in its own definition, such as `: ba.db2linear`, stands around what moves it. */
// TRLC-LINKS: REQ-SND-984
function aroundKnob(way: string, { target: { knob }, program: { text } }: Movable): string {
  if (!knob) return way;
  const { d, control } = knob;
  const [before, after] = [text.slice(d.body.from, control.from), text.slice(control.to, d.body.to)];
  return before || after ? `${before}(${way})${after}` : way;
}
// TRLC-LINKS: REQ-SND-984
function moverText(k: Mover, name: string, m: Movable): string {
  const { code, says, name: called, needs } = MOVERS[k];
  const title = titleOf(m.part.name, { text: m.program.text, definitions: m.all });
  const label = freeLabel("Pedal", m.labels);
  const own = k === "pedal" ? `up = hslider("${label}", 5, 0, 10, 0.01) / 10 : ${SMOOTH};` : code;
  const log = m.target.range.log;
  const way = WAYS[log ? 1 : 0];
  const { knob, v, range } = m.target;
  const stood = knob ? "" : ` It stood at ${written(v)}${range.unit ? ` ${range.unit}` : ""} before.`;
  return `// "${called}": moves “${m.target.name}” of “${title}”: it ${says}.${stood}
${name}${needs === "sound" ? "(sound)" : ""} = ${aroundKnob(way, m)}
with {
${indented(endLines(k, m))}${indented(own)}};`;
}
// TRLC-LINKS: REQ-SND-984
function freeLabel(wish: string, labels: string[]): string {
  let label = wish;
  for (let n = 2; labels.includes(label); n++) label = `${wish} ${n}`;
  return label;
}
/** The part is told what comes into it: `part = …;` becomes `part(sound) = sound : …;`. */
// TRLC-LINKS: REQ-SND-984
function toldOfSound(d: Definition): Change[] {
  const at = d.from + d.name.length;
  const row: Tree = d.body.t === "with" ? d.body.a : d.body;
  const inRow = bare(row).t === "join" && (bare(row) as Tree & { t: "join" }).op === ":" && bare(row) === row;
  const start: Change = { from: row.from, to: row.from, insert: inRow ? "sound : " : "sound : (" };
  const end: Change[] = inRow ? [] : [{ from: row.to, to: row.to, insert: ")" }];
  return [{ from: at, to: at, insert: "(sound)" }, start, ...end];
}
/** The definition of a knob goes when nothing names it any more: the new one has the knob. */
// TRLC-LINKS: REQ-SND-984
function unusedKnob({ target: { knob, at }, program }: Movable): Change[] {
  if (!knob) return [];
  const { d } = knob;
  const uses = definitionsOf(program.body)
    .flatMap((y) => everyPart(y.body))
    .filter((p) => p.t === "name" && p.text === d.name && p.from !== at.from);
  if (uses.length) return [];
  const end = program.text.indexOf("\n", d.to);
  return [{ from: d.from, to: end < 0 ? d.to : end + 1, insert: "" }];
}
/** The way that lets something move a number. `outer`: the definition in the text that the new one stands above. */
// TRLC-LINKS: REQ-SND-984
export function moves(k: Mover, m: Movable, outer: Definition): Way {
  const { target } = m;
  const { from, to } = target.at;
  const name = freeName(PREFIX + target.name.toLowerCase().replace(/\W+/g, "_"), m.all);
  const lines = moverText(k, name, m);
  const at = above(m.program.text, outer);
  const hears = MOVERS[k].needs === "sound";
  return {
    ...{ id: `${k} ${name}`, name: MOVERS[k].name, says: `It ${MOVERS[k].says}.`, shows: lines, mark: m.part.name },
    changes: [
      { from: at, to: at, insert: `${lines}\n\n` },
      ...(hears ? toldOfSound(m.part) : []),
      { from, to, insert: hears ? `${name}(sound)` : name },
      ...unusedKnob(m),
    ],
    done: `“${MOVERS[k].name}” moves “${target.name}” now`,
  };
}
