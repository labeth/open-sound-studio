// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Neighbouring parts become one, under a name of the player's own and with the sliders that he chooses: a definition
// with all that it needs behind its `with`, which can stand in any sound.
import { aboutSaid, titleOf, UNSAID } from "./comment.ts";
import { above, type Change, changed, nameFor, written } from "./edit.ts";
import { type Files, lift, sourceOf } from "./lift.ts";
import { offeredIn, type Turned } from "./numbers.ts";
import { parse } from "./parse.ts";
import { allDefinitions } from "./probe.ts";
import { type Stand, standOf, tidied } from "./rows.ts";
import { type Definition, definitionsOf, type Program, type Tree } from "./tree.ts";
import type { Way } from "./ways.ts";
import { SAME, type Take } from "./words.ts";

/** Something of the parts that can be turned on the new one. */
export interface Choice {
  id: string;
  /** What it is called, and the part that it is of. */
  name: string;
  of: string;
  n: Turned;
}
const BIG = 7; // more sliders are too many for one part
export const MOST_CHOICES = BIG;
/** What can be turned in one part, by a name; without one the player could not tell what it is. */
// TRLC-LINKS: REQ-SND-987
function choicesOf(d: Definition, { text, all }: { text: string; all: Definition[] }): Choice[] {
  const of = titleOf(d.name, { text, definitions: all });
  return offeredIn(d.body, { text, all, outer: d }).flatMap((n): Choice[] => {
    if (n.t === "knob") return [{ id: `knob ${n.label}`, name: n.label, of, n }];
    return n.take ? [{ id: `number ${n.x.from}`, name: n.take.name, of, n }] : [];
  });
}
/** What can be turned in some parts of a row, each thing once. */
// TRLC-LINKS: REQ-SND-987
export function choicesIn(parts: Tree[], program: Program, all: Definition[]): Choice[] {
  const named = parts.flatMap((x) => all.find((y) => x.t === "name" && y.name === x.text) ?? []);
  const choices = named.flatMap((d) => choicesOf(d, { text: program.text, all }));
  const once = [...new Map(choices.map((c) => [c.id, c])).values()];
  // (two parts can have a slider of the same name, such as their loudness)
  const twice = (c: Choice) => c.n.t === "number" && once.some((o) => o !== c && o.name === c.name);
  return once.map((c) => (twice(c) ? { ...c, name: `${c.name}, ${c.of}` } : c));
}
export interface Making {
  title: string;
  says: string;
  /** Which of the row, from the first to the last. */
  from: number;
  to: number;
  /** The choices that become sliders of the part; the other numbers stay as they are, inside. */
  chosen: Set<string>;
}
interface Place {
  program: Program;
  outer: Definition;
  stand: Stand;
  files: Files;
  /** How the knobs of the sound stand, by their names. */
  values: Record<string, number>;
}
/** A knob that is not chosen stands still at the value that it has. */
// TRLC-LINKS: REQ-SND-987
function knobStill(n: Extract<Turned, { t: "knob" }>, values: Place["values"]): Change[] {
  const [control, v] = [n.use?.control, values[n.label]];
  return control && v !== undefined ? [{ from: control.from, to: control.to, insert: written(v) }] : [];
}
type Reach = Pick<Take, "lo" | "hi" | "low" | "high">;
const DOWN = 10;
const UP = 4;
const WEAKER = "a tenth as strong";
const STRONGER = "four times as strong";
/** What a slider for the strength reaches from where it stands. */
const REACH: Partial<Record<string, (v: number) => Reach>> = {
  "*": (v) => ({ lo: v / DOWN, hi: v * UP, low: WEAKER, high: STRONGER }),
  "/": (v) => ({ lo: v / UP, hi: v * DOWN, low: STRONGER, high: WEAKER }),
  "fx.db": (v) => ({ lo: v - 20, hi: v + 12, low: WEAKER, high: STRONGER }),
};
/** A slider for a strength goes from a tenth to four times of what it is, and not to a hundred: behind another one that
 * is turned up as well, more is only too loud. */
// TRLC-LINKS: REQ-SND-987
function near({ take, x, of }: Extract<Turned, { t: "number" }>): Take {
  const v = Number.parseFloat(x.text);
  const reach = REACH[SAME[of] ?? of];
  // (what comes back in a loop has the same sign, but a range of its own)
  const fits = take!.unit === "dB" || (take!.log && v > 0);
  return reach && fits ? { ...take!, ...reach(v) } : take!;
}
/** A number in a line of its own, under its name and its range. */
// TRLC-LINKS: REQ-SND-987
function numberLine(own: string, x: Tree & { text: string }, take: Take): { line: string; use: string } {
  const { name, lo, hi, unit = "", whole, per = 1 } = take;
  const ends = take.low ? `${take.low} at the low end, ${take.high} at the high end.` : aboutSaid(take, UNSAID.slider);
  const range = `${written(lo)} to ${written(hi)} ${unit}`.trim() + (whole ? " in whole steps" : "");
  const v = written(Number.parseFloat(x.text) / per);
  const line = `// "${name}", ${range}: ${ends}\n${own} = ${v};\n\n`;
  return { line, use: per === 1 ? own : `int(${own} * ${per})` };
}
/** The program with the chosen numbers in lines of their own, and with the knobs that are not chosen at the value that
 * they have. */
// TRLC-LINKS: REQ-SND-987
function prepared({ program, outer, stand, values }: Place, m: Making): string {
  const names = allDefinitions(program);
  const at = above(program.text, outer);
  const lines = definitionsOf(program.body).map((d) => d.from);
  // (what has a line of its own already keeps it, unless that line is inside of a part)
  const hasLine = (n: Turned) => n.t === "number" && n.of === n.outer.name && lines.includes(n.outer.from);
  const inLine = ({ n, name }: Choice): Change[] => {
    if (n.t === "knob" || !n.take || hasLine(n)) return [];
    const own = nameFor(n.take.name, names);
    names.push({ ...outer, name: own });
    const { line, use } = numberLine(own, n.x, { ...near(n), name });
    return [
      { from: at, to: at, insert: line },
      { from: n.x.from, to: n.x.to, insert: use },
    ];
  };
  const choices = choicesIn(stand.row.slice(m.from, m.to + 1), program, [...names]);
  const on = (c: Choice) => m.chosen.has(c.id);
  const still = choices.flatMap((c) => (!on(c) && c.n.t === "knob" ? knobStill(c.n, values) : []));
  return changed(program.text, [...choices.filter(on).flatMap(inLine), ...still]);
}
/** The new part as a definition of this name, with its comment. */
// TRLC-LINKS: REQ-SND-987
export function madeOne(p: Place, m: Making, name: string): string {
  const program = parse(prepared(p, m));
  const outer = definitionsOf(program.body).find((d) => d.name === p.outer.name)!;
  const row = rowOfLength(outer, p.stand.row.length);
  const [a, b] = [row[m.from], row[m.to]];
  const body: Tree = a === b ? a : { t: "join", op: ":", a, b, from: a.from, to: b.to };
  const own = joinedRow(row.slice(m.from, m.to + 1), body);
  const one: Definition = { ...outer, name, params: [], body: own };
  const { code } = lift(one, sourceOf(program, p.files), { name, lanes: null, knobsStay: true });
  return `// "${m.title}": ${m.says}\n${code}`;
}
// TRLC-LINKS: REQ-SND-987
function joinedRow(parts: Tree[], whole: Tree): Tree {
  if (parts.length < 2) return whole;
  return parts.reduce((a, b) => ({ t: "join", op: ":", a, b, from: a.from, to: b.to }));
}
/** The same row in the prepared text: what changed stands above it. */
// TRLC-LINKS: REQ-SND-987
function rowOfLength(d: Definition, length: number): Tree[] {
  const first = (x: Tree): Tree => (x.t === "join" ? first(x.a) : x.t === "with" ? first(x.a) : x);
  const row = standOf(first(d.body), d)?.row ?? [];
  if (row.length !== length) throw new Error("The row of parts is not the same any more.");
  return row;
}
/** The way that puts one part in the place of some. */
// TRLC-LINKS: REQ-SND-987
export function makesOne(p: Place, m: Making): Way {
  const { program, outer, stand } = p;
  const name = nameFor(m.title, allDefinitions(program));
  const lines = madeOne(p, m, name);
  const at = above(program.text, outer);
  const changes = tidied(program, [
    { from: at, to: at, insert: `${lines}\n\n` },
    { from: stand.row[m.from].from, to: stand.row[m.to].to, insert: name },
  ]);
  const says = "Makes one box of these parts. It sounds as before.";
  return { id: "one", name: m.title, says, changes, shows: lines, mark: name, done: `“${m.title}” is one part now` };
}
