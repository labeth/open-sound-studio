// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What was put in or turned only to even out the loudness of a new part goes with that part, as long as nobody has
// changed it since.
import { type Change, changed } from "./edit.ts";
import { rowFrom } from "./groups.ts";
import { parse } from "./parse.ts";
import { allDefinitions } from "./probe.ts";
import { type Stand, without } from "./rows.ts";
import { type Definition, definitionsOf, everyPart, type Program } from "./tree.ts";
import { rowOf } from "./ways.ts";

/** A definition that evens out a part. */
export interface Pair {
  /** The part that it is there for, by its name in the code. */
  part: string;
  mark: string;
  /** The definition as it was written then, and as it was before; null when there was none. */
  now: string;
  before: string | null;
}
/** The text of a definition. */
// TRLC-LINKS: REQ-SND-957
export function textOf({ text, body }: Program, name: string): string | null {
  const d = definitionsOf(body).find((x) => x.name === name);
  return d ? text.slice(d.from, d.to) : null;
}
const usesOf = (p: Program, name: string) =>
  allDefinitions(p).flatMap((d) => everyPart(d.body).filter((x) => x.t === "name" && x.text === name)).length;
/** The program without the definition that evened something out, or with it as it was. */
// TRLC-LINKS: REQ-SND-957
function restored(p: Program, { mark, before }: Pair): Change[] | null {
  const own = definitionsOf(p.body);
  const d = own.find((x) => x.name === mark)!;
  if (before !== null) return [{ from: d.from, to: d.to, insert: before }];
  const process = own.find((x) => x.name === "process");
  const row = process ? rowFrom(rowOf(process)) : [];
  const at = row.findIndex((x) => x.t === "name" && x.text === mark);
  return at < 0 || usesOf(p, mark) !== 1 ? null : without(p, process!, { row, at });
}
/** One change that makes the second text of the first. */
// TRLC-LINKS: REQ-SND-957
export function between(a: string, b: string): Change {
  const most = Math.min(a.length, b.length);
  let from = 0;
  while (from < most && a[from] === b[from]) from++;
  let end = 0;
  while (end < most - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}
interface Held {
  d: Definition;
  stand: Stand;
}
/** The program without a part, and without what evened it out; `pair`: what has gone with it. */
// TRLC-LINKS: REQ-SND-957
export function withoutBoth(p: Program, { d, stand }: Held, pairs: Pair[]): { list: Change[]; pair: Pair | null } {
  const list = without(p, d, stand);
  const x = stand.row[stand.at];
  const pair = pairs.findLast((q) => x.t === "name" && q.part === x.text);
  const rest = parse(changed(p.text, list));
  if (!pair || textOf(rest, pair.part) !== null || textOf(rest, pair.mark) !== pair.now) return { list, pair: null };
  const more = restored(rest, pair);
  if (!more) return { list, pair: null };
  return { list: [between(p.text, changed(rest.text, more))], pair };
}
