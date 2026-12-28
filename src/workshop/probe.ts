// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Puts a probe on every wire of a written program: a hidden meter that the program feeds and that changes
// nothing. A program with probes runs one sample at a time, so its meters give the whole signal of each wire.
import type { Meter } from "../audio/instance.ts";
import { bare, type Definition, definitionsOf, type Place, type Program, type Tree, wholeOf, within } from "./tree.ts";

/** A wire is what comes out of a part. */
export interface Spot extends Place {
  id: number;
  /** The definition that it stands in. */
  owner: string;
  /** What goes into a definition, and not what comes out of a part. */
  entry: boolean;
}
const PLAIN = new Set(["join", "with", "changed", "number", "function", "cases", "environment", "closed", "count"]);
const NOT_INSIDE = new Set(["member", "changed", "control"]);
/** Whether a signal may come out of a part. A number is none: Faust needs some of them before the sound runs. */
// TRLC-LINKS: REQ-SND-967
function carries(x: Tree): boolean {
  return !(PLAIN.has(x.t) || (x.t === "sign" && "_!".includes(x.text)));
}
/** The parts of a definition from whose ends the picture draws a wire. */
// TRLC-LINKS: REQ-SND-967
function wiresOf(x: Tree): Tree[] {
  const y = bare(x);
  return [...(carries(y) ? [y] : []), ...drawnIn(y).flatMap(wiresOf)];
}
/** What of a part is in the same picture. */
// TRLC-LINKS: REQ-SND-967
function drawnIn(y: Tree): Tree[] {
  // the name of a library is no signal, and a control's range is numbers
  if (NOT_INSIDE.has(y.t)) return [];
  if (y.t === "call") return y.args;
  return y.t === "with" ? [y.a] : within(y);
}
// TRLC-LINKS: REQ-SND-967
function definitionsIn(x: Tree): Definition[] {
  const own = x.t === "with" ? [...x.again, ...x.defs] : [];
  return [...own, ...within(x).flatMap(definitionsIn)];
}
/** Every definition of a program, those behind a `with` too. */
// TRLC-LINKS: REQ-SND-967
export function allDefinitions(p: Program): Definition[] {
  return definitionsOf(p.body).flatMap((d) => [d, ...definitionsIn(d.body)]);
}
/** What a definition is handed in brackets has names of its own; the others take what stands before them. */
// TRLC-LINKS: REQ-SND-967
function entries(d: Definition): Omit<Spot, "id">[] {
  const row = bare(d.body);
  const { from, to } = row.t === "with" ? row.a : d.body;
  // (a definition that is only another name is a sound of one part when it is the whole)
  const kinds = d.name === "process" ? ["join", "with", "call", "name"] : ["join", "with", "call"];
  const takes = d.params.length === 0 && kinds.includes(row.t);
  return takes ? [{ owner: d.name, from, to, entry: true }] : [];
}
// TRLC-LINKS: REQ-SND-967
function exits(d: Definition): Omit<Spot, "id">[] {
  const whole = wholeOf(d);
  return whole ? [{ owner: d.name, ...whole, entry: false }] : [];
}
// TRLC-LINKS: REQ-SND-967
export function spots(p: Program): Spot[] {
  const all = allDefinitions(p).flatMap((d) => [
    ...entries(d),
    ...exits(d),
    ...wiresOf(d.body).map(({ from, to }) => ({ owner: d.name, from, to, entry: false })),
  ]);
  return all.map((x, id) => ({ id, ...x }));
}
/** What a wire is called for as long as its part is written the same: its places in the text change with every
 * letter that is typed in front of it. */
// TRLC-LINKS: REQ-SND-967
export function namesOf(text: string, all: Spot[]): Map<Spot, string> {
  const seen = new Map<string, number>();
  const name = (s: Spot): string => {
    const written = s.entry ? `into ${s.owner}` : `${s.owner} ${text.slice(s.from, s.to)}`;
    const n = (seen.get(written) ?? 0) + 1;
    seen.set(written, n);
    return `${n} ${written}`;
  };
  return new Map(all.map((s) => [s, name(s)]));
}
const NAME = "probe_";
/** `probe_on(k, x)`: x as it is; each of its outputs feeds a meter, whose label also tells how many
 * signals go in and come out. */
const PROBE = `
${NAME}into(${NAME}k, ${NAME}x) = par(${NAME}j, inputs(${NAME}x), ${NAME}one(${NAME}k, 0, inputs(${NAME}x), ${NAME}j)) : ${NAME}x;
${NAME}on(${NAME}k, ${NAME}x) = ${NAME}x : par(${NAME}j, outputs(${NAME}x), ${NAME}one(${NAME}k, inputs(${NAME}x), outputs(${NAME}x), ${NAME}j));
${NAME}one(${NAME}k, ${NAME}i, ${NAME}o, ${NAME}j) = _ <: attach(_, float : hbargraph("${NAME} %${NAME}k %${NAME}i %${NAME}o %${NAME}j", -1, 1));
`;
/** The probes that Faust takes, found by halves: nearly always all. It refuses one where it needs numbers
 * before the sound runs, such as a list that is handed to a function. */
// TRLC-LINKS: REQ-SND-967
export async function accepted(at: Spot[], compiles: (at: Spot[]) => Promise<boolean>): Promise<Spot[]> {
  if (!at.length || (await compiles(at))) return at;
  if (at.length === 1) return [];
  const half = at.length >> 1;
  return [...(await accepted(at.slice(0, half), compiles)), ...(await accepted(at.slice(half), compiles))];
}
/** An entry lies around a part of the same size. */
// TRLC-LINKS: REQ-SND-967
function sizeOf(s: Spot): number {
  return s.to - s.from + (s.entry ? 0.5 : 0);
}
/** The text with probes at these wires; the places of the others stay where they are inside. */
// TRLC-LINKS: REQ-SND-967
export function withProbes(text: string, at: Spot[]): string {
  const marks = at.flatMap((s) => [
    { at: s.from, open: true, size: sizeOf(s), text: `${NAME}${s.entry ? "into" : "on"}(${s.id}, (` },
    { at: s.to, open: false, size: sizeOf(s), text: "))" },
  ]);
  // at one place what closes comes first; of two that open there, the longer one is outside
  marks.sort((a, b) => a.at - b.at || Number(a.open) - Number(b.open) || (a.open ? b.size - a.size : a.size - b.size));
  let out = "";
  let done = 0;
  for (const m of marks) {
    out += text.slice(done, m.at) + m.text;
    done = m.at;
  }
  return out + text.slice(done) + PROBE;
}
export interface Reading {
  /** The wire, and which of its signals. */
  spot: number;
  signal: number;
  inputs: number;
  outputs: number;
  /** Where the program keeps the value. */
  index: number;
}
/** The probes of a program, from the meters that the compiler found in it. */
// TRLC-LINKS: REQ-SND-967
export function readings(meters: Meter[]): Reading[] {
  return meters.flatMap(({ label, index }) => {
    const m = new RegExp(`^${NAME} (\\d+) (\\d+) (\\d+) (\\d+)$`).exec(label);
    if (!m) return [];
    const [spot, inputs, outputs, signal] = m.slice(1).map(Number);
    return [{ spot, signal, inputs, outputs, index }];
  });
}
