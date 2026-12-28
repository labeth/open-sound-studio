// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The tree of a Faust text. Every part knows its place, so a change in the picture is a change of that text.
export interface Place {
  from: number;
  to: number;
}
// TRLC-LINKS: REQ-SND-966
export function samePlace(a: Place, b: Place | null): boolean {
  return a.from === b?.from && a.to === b.to;
}
/** One behind another, side by side, one to many, many to one, and a way back. */
export type Join = ":" | "," | "<:" | ":>" | "~";
export type Form =
  | { t: "join"; op: Join; a: Tree; b: Tree }
  | { t: "infix"; op: string; a: Tree; b: Tree }
  | { t: "before"; a: Tree }
  | { t: "call"; f: Tree; args: Tree[] }
  | { t: "member"; a: Tree; name: string }
  | { t: "changed"; a: Tree; defs: Definition[] }
  | { t: "with"; a: Tree; again: Definition[]; defs: Definition[] }
  | { t: "name" | "number" | "sign"; text: string }
  | { t: "minus"; a: Tree }
  | { t: "function"; params: string[]; body: Tree }
  | { t: "cases"; rules: Rule[] }
  | { t: "repeat"; kind: string; v: string; n: Tree; body: Tree }
  | { t: "count"; kind: string; a: Tree }
  | { t: "control"; kind: string; label: string; args: Tree[] }
  | { t: "group"; kind: string; label: string; a: Tree }
  | { t: "environment"; body: Statement[] }
  | { t: "brackets"; a: Tree }
  /** Neighbours of a row that the picture draws as one part, under `name`; `holds`: what they are called. */
  | { t: "bundle"; parts: Tree[]; name: string; holds: string[] }
  /** A part that is taken as it is written: a file, a table of numbers, a function in C, wires by number. */
  | { t: "closed"; kind: string };
export type Tree = Form & Place;
export interface Rule extends Place {
  args: Tree[];
  body: Tree;
}
export interface Definition extends Place {
  name: string;
  /** The place of the name alone. */
  at: Place;
  params: Tree[];
  body: Tree;
  /** Of a group that is open: the part whose sound goes into it. */
  before?: Place | null;
}
export type Statement = Definition | ({ words: string[] } & Place);
export interface Program {
  text: string;
  body: Statement[];
}
// TRLC-LINKS: REQ-SND-966
export function definitionsOf(body: Statement[]): Definition[] {
  return body.filter((s): s is Definition => "body" in s);
}
const bodies = (l: Definition[]) => l.map((d) => d.body);
const none = () => [];
const both = (x: { a: Tree; b: Tree }) => [x.a, x.b];
const one = (x: { a: Tree }) => [x.a];
const WITHIN: { [T in Tree["t"]]: (x: Extract<Tree, { t: T }>) => Tree[] } = {
  join: both,
  infix: both,
  before: one,
  member: one,
  minus: one,
  count: one,
  group: one,
  brackets: one,
  call: (x) => [x.f, ...x.args],
  changed: (x) => [x.a, ...bodies(x.defs)],
  with: (x) => [x.a, ...bodies(x.again), ...bodies(x.defs)],
  function: (x) => [x.body],
  cases: (x) => x.rules.map((r) => r.body),
  repeat: (x) => [x.n, x.body],
  control: (x) => x.args,
  environment: (x) => bodies(definitionsOf(x.body)),
  name: none,
  number: none,
  sign: none,
  closed: none,
  bundle: (x) => x.parts,
};
/** What stands directly in a part, in the order of the text. */
// TRLC-LINKS: REQ-SND-966
export function within(x: Tree): Tree[] {
  return (WITHIN[x.t] as (x: Tree) => Tree[])(x);
}
// TRLC-LINKS: REQ-SND-966
export function everyPart(x: Tree): Tree[] {
  return [x, ...within(x).flatMap(everyPart)];
}
/** A part without the brackets around it. */
// TRLC-LINKS: REQ-SND-966
export function bare(x: Tree): Tree {
  return x.t === "brackets" ? bare(x.a) : x;
}
/** Whether something leaves a row of parts through a plain wire, so that no part gives it a name. */
// TRLC-LINKS: REQ-SND-967
function endsPlain(x: Tree): boolean {
  const y = bare(x);
  if (y.t !== "join") return y.t === "sign" && y.text === "_";
  if (y.op === ",") return endsPlain(y.a) || endsPlain(y.b);
  return endsPlain(y.op === "~" ? y.a : y.b);
}
/** The whole row of a definition, when its end needs a name: `a, b :> _`. */
// TRLC-LINKS: REQ-SND-967
export function wholeOf(d: Definition): Place | null {
  const body = bare(d.body);
  const row = body.t === "with" ? bare(body.a) : body;
  return row.t === "join" && endsPlain(row) ? { from: row.from, to: row.to } : null;
}
