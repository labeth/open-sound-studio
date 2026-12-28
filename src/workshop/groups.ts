// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// A sound of many parts is drawn as a few groups, each under a name that opens. What stands side by side in a row
// and does the same kind of work goes together first.
import { readable } from "./comment.ts";
import { LIKE } from "./libwords.ts";
import { bare, type Definition, everyPart, type Place, type Tree } from "./tree.ts";

type Bundle = Tree & { t: "bundle" };
export interface Grouping {
  text: string;
  definitions: Definition[];
  /** The names of the boxes that a part is drawn with. */
  boxes: (x: Tree) => string[];
}

// --- what a group is called ---
/** Nearly every part does this as well. */
const QUIET = "Set the loudness";
/** The kinds of work, the one that says most of a sound first. */
const WORK: [title: string, code: RegExp][] = [
  ["Change the pitch", /^(ef\.transpose|fx\.pshift)$/],
  ["Room", /^(re\.|fx\.(tank8|early|diff4|apd|split8|join8|mix8)$)/],
  ["Echoes", /^(@|de\.\w+|fx\.(hopped|echo|cleanecho)|ef\.echo\w*)$/],
  ["Make the tone", /^((os|no|pm|sy)\.|in\.(vco|syncp|op|opfb|formant|string|ringc?)$)/],
  ["Follow the playing", /^(en|an|co)\.|^(in\.(envelope|adsr|fall|decay)|gl\.gate)$/],
  ["Bend the wave", /tanh|cubicnl|asym|hard|softlim|triode|^gl\.(stage|input|power|pushpull|cross|abs)X$|^(min|max)$/i],
  ["Shape the tone", /^fi\.|^gl\.(cabinet|trafo|load|lo1|stack\w+)$|^fx\.(svfg|ladder)$|^in\.(ladder|bp2|comb)$/],
  ["Left or right by the key", /^in\.place$/],
  [QUIET, /^(\*|gl\.(gainX|masterX|out)|fx\.out2)$/],
  ["Knobs", /^control$/],
];
const OTHER = "More parts";
/** What is used in some parts, in the definitions that they name as well. */
// TRLC-LINKS: REQ-SND-966
function usedIn(parts: Tree[], { text, definitions }: Grouping): Set<string> {
  const used = new Set<string>();
  const met = (code: string): void => {
    if (used.has(code)) return;
    used.add(code);
    for (const d of definitions) if (d.name === code) look(d.body);
  };
  const look = (x: Tree): void => {
    for (const y of everyPart(x)) {
      if (y.t === "infix") met(y.op);
      if (y.t === "control") used.add(y.t);
      if (y.t === "name" || y.t === "member" || y.t === "sign") met(text.slice(y.from, y.to));
    }
  };
  parts.forEach(look);
  return used;
}
/** All kinds of work that some parts do. */
// TRLC-LINKS: REQ-SND-966
function worksOf(parts: Tree[], g: Grouping): string[] {
  const used = [...usedIn(parts, g)].map((u) => LIKE[u] ?? u);
  return WORK.filter(([, code]) => used.some((u) => code.test(u))).map(([title]) => title);
}
// TRLC-LINKS: REQ-SND-966
function workOf(parts: Tree[], g: Grouping): string {
  return worksOf(parts, g)[0] ?? OTHER;
}

// --- which go together ---
/** Neighbours that become one group, or a part that stays as it is. */
interface Run {
  parts: Tree[];
  boxes: number;
  work: string;
}
// TRLC-LINKS: REQ-SND-966
function joined(a: Run, b: Run, g: Grouping): Run {
  const parts = [...a.parts, ...b.parts];
  return { parts, boxes: a.boxes + b.boxes, work: a.work === b.work ? a.work : workOf(parts, g) };
}
const STRANGE = 20; // rather a large group of one kind than a small one of two
// TRLC-LINKS: REQ-SND-966
function strain(a: Run, b: Run): number {
  return a.boxes + b.boxes + (a.work === b.work ? 0 : STRANGE);
}
/** Two groups of one kind behind each other are one. */
// TRLC-LINKS: REQ-SND-966
function merged(runs: Run[], g: Grouping): Run[] {
  const all: Run[] = [];
  for (const r of runs) {
    const last = all.at(-1);
    const same = last?.work === r.work && Math.min(last.boxes, r.boxes) > 1;
    if (same) all.splice(-1, 1, joined(last, r, g));
    else all.push(r);
  }
  return all;
}
/** Joins the neighbours that suit each other best, until there are few enough. */
// TRLC-LINKS: REQ-SND-966
function inRuns(row: Tree[], room: number, g: Grouping): Run[] {
  const runs = row.map((x): Run => ({ parts: [x], boxes: g.boxes(x).length, work: workOf([x], g) }));
  while (runs.length > room) {
    const all = runs.slice(1).map((b, i) => strain(runs[i], b));
    const best = all.indexOf(Math.min(...all));
    runs.splice(best, 2, joined(runs[best], runs[best + 1], g));
  }
  return merged(runs, g);
}

// --- the row with its groups ---
/** The parts that stand in a row, one behind another. */
// TRLC-LINKS: REQ-SND-957, REQ-SND-966
export function rowFrom(x: Tree): Tree[] {
  return x.t === "join" && x.op === ":" ? [...rowFrom(x.a), ...rowFrom(x.b)] : [x];
}
// TRLC-LINKS: REQ-SND-966
function asRow(parts: Tree[]): Tree {
  return parts.reduce((a, b) => ({ t: "join", op: ":", a, b, from: a.from, to: b.to }));
}
const TIDY = "Tidy up the wave";
/** Parts that are in most sounds and tell nothing of a group. */
const DULL = new Set([
  "Finer steps",
  "Back to normal steps",
  "Set the strength",
  "Push",
  "Level",
  "Remove the offset",
  "No click at a new key",
  "Take along",
]);
/** A part of a definition with the steps that lead to it: into the first or second side of a join, into
 * what a frame is handed, or to some of a row. These are counted from both ends, so that a group stays one when a part is put into it. */
interface Found {
  x: Tree;
  steps: string;
}
// TRLC-LINKS: REQ-SND-966
function bundled({ parts, work }: Pick<Run, "parts" | "work">, steps: string, g: Grouping): Tree {
  const [{ from }, { to }] = [parts[0], parts.at(-1)!];
  const holds = parts.flatMap(g.boxes);
  const telling = [...new Set(holds.filter((h) => !DULL.has(h)))];
  // one part that matters, or the same one for each side
  const title = telling.length === 1 ? telling[0] : telling.length || work !== OTHER ? work : TIDY;
  return { t: "bundle", parts, holds, name: `${title}#${steps}`, from, to };
}
// TRLC-LINKS: REQ-SND-966
function rowFitted({ x, steps }: Found, room: number, g: Grouping): Tree {
  const row = rowFrom(x);
  let at = 0;
  const parts = inRuns(row, Math.max(1, room), g).map((r) => {
    const own = `${steps}${at}-${row.length - at - r.parts.length}.`;
    at += r.parts.length;
    return r.boxes === 1 ? r.parts[0] : bundled(r, own, g);
  });
  return asRow(parts);
}
/** The two sides of a join, which share the room. */
// TRLC-LINKS: REQ-SND-966
function sidesFitted({ x, steps }: { x: Tree & { t: "join" }; steps: string }, room: number, g: Grouping): Tree {
  const needed = g.boxes(x.b).length;
  const first = Math.max(1, Math.min(room - 1, Math.max(Math.ceil(room / 2), room - needed)));
  const a = fitted({ x: x.a, steps: `${steps}a` }, first, g);
  return { ...x, a, b: fitted({ x: x.b, steps: `${steps}b` }, Math.max(1, room - g.boxes(a).length), g) };
}
/** A frame of the library is one box, behind those of the effect that it is handed. */
// TRLC-LINKS: REQ-SND-966
function frameFitted({ x, steps }: { x: Tree & { t: "call" }; steps: string }, room: number, g: Grouping): Tree {
  const inner = fitted({ x: x.args.at(-1)!, steps: `${steps}c` }, room - 1, g);
  return { ...x, args: [...x.args.slice(0, -1), inner] };
}
/** What has sides that can be drawn in groups of their own; null for what cannot be divided. */
// TRLC-LINKS: REQ-SND-966
function divided({ x, steps }: Found, room: number, g: Grouping): Tree | null {
  if (rowFrom(x).length > 1) return rowFitted({ x, steps }, room, g);
  if (room < 2) return null;
  if (x.t === "call") return frameFitted({ x, steps }, room, g);
  return x.t === "join" ? sidesFitted({ x, steps }, room, g) : null;
}
/** The part drawn with as many boxes as there is room for. What cannot be divided is one group, unless it is all
 * that there is to see. */
// TRLC-LINKS: REQ-SND-966
function fitted({ x, steps }: Found, room: number, g: Grouping): Tree {
  const y = bare(x);
  if (y.t === "with") return fitted({ x: y.a, steps: `${steps}a` }, room, g);
  if (g.boxes(y).length <= room) return x;
  const own = divided({ x: y, steps }, room, g);
  if (own || !steps) return own ?? x;
  return bundled({ parts: [y], work: workOf([y], g) }, steps, g);
}
/** The names that a group can have, the best first: its kinds of work, or the first with a part of its own. */
// TRLC-LINKS: REQ-SND-966
function namesFor(x: Bundle, g: Grouping): string[] {
  const own = x.name.split("#")[0];
  const works = worksOf(x.parts, g).filter((w) => w !== own && w !== QUIET);
  const telling = [...x.holds].sort((a, b) => Number(DULL.has(a)) - Number(DULL.has(b)));
  return [own, ...works, ...telling.map((h) => `${h} and more`)];
}
/** The names of the parts that stand beside the groups. */
// TRLC-LINKS: REQ-SND-966
function alone(groups: Bundle[], titles: string[]): string[] {
  const left = [...titles];
  for (const y of groups) left.splice(left.indexOf(readable(y.name)), 1);
  return left;
}
/** Two groups in one picture have two names, and none has that of a part beside it. */
// TRLC-LINKS: REQ-SND-966
function apart(x: Tree, g: Grouping): Tree {
  const groups = everyPart(x).filter((y) => y.t === "bundle");
  const taken = new Set(alone(groups, g.boxes(x)));
  for (const y of groups) {
    const all = namesFor(y, g);
    const name = all.find((n) => !taken.has(n)) ?? `${all[0]}, once more`;
    taken.add(name);
    y.name = `${name}#${y.name.split("#")[1]}`;
  }
  return x;
}
/** The definition as it is drawn when there is room for so many boxes. */
// TRLC-LINKS: REQ-SND-966
export function grouped(d: Definition, room: number, g: Grouping): Definition {
  return { ...d, body: apart(fitted({ x: d.body, steps: "" }, room, g), g) };
}

// --- a group that is open ---
const STEP = /[abc]|\d+-\d+\./g;
interface Inside {
  x: Tree;
  /** What stands before it. */
  before: Place | null;
}
// TRLC-LINKS: REQ-SND-966
function toSide({ x, before }: Inside, side: string): Inside | null {
  if (x.t === "with") return { x: x.a, before };
  if (x.t === "call") return { x: x.args.at(-1)!, before };
  if (x.t !== "join") return null;
  if (side === "a") return { x: x.a, before };
  return { x: x.b, before: x.op === "," ? before : x.a };
}
// TRLC-LINKS: REQ-SND-966
function toSome({ x, before }: Inside, step: string): Inside | null {
  const [from, behind] = step.split("-").map(Number.parseFloat);
  const row = rowFrom(x);
  const parts = row.slice(from, row.length - behind);
  return parts.length ? { x: asRow(parts), before: from ? row[from - 1] : before } : null;
}
// TRLC-LINKS: REQ-SND-966
function stepped(at: Inside | null, step: string): Inside | null {
  if (!at) return null;
  const here = { ...at, x: bare(at.x) };
  return step.length > 1 ? toSome(here, step) : toSide(here, step);
}
/** The open group of a definition, as a definition of its own; null when the text has it no more. */
// TRLC-LINKS: REQ-SND-966
export function groupIn(d: Definition, name: string): Definition | null {
  const steps = [...name.split("#")[1].matchAll(STEP)].map(([s]) => s);
  const at = steps.reduce<Inside | null>(stepped, { x: d.body, before: d.before ?? null });
  return at && { ...d, body: at.x, before: at.before };
}
// TRLC-LINKS: REQ-SND-966
export function isGroup(name: string): boolean {
  return name.includes("#");
}
