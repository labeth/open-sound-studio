// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Parts that are taken out of their row or change places in it, as changes of the text.
import { above, type Change, changed } from "./edit.ts";
import type { ArityOf } from "./figure.ts";
import { rowFrom } from "./groups.ts";
import { parse } from "./parse.ts";
import { meaningsOf } from "./scopes.ts";
import { type Definition, definitionsOf, everyPart, type Place, type Program, samePlace, type Tree } from "./tree.ts";

export interface Stand {
  row: Tree[];
  at: number;
}
/** Where a part stands in the longest row that it belongs to. */
// TRLC-LINKS: REQ-SND-957
export function standOf(part: Place, d: Definition): Stand | null {
  for (const x of [d.body, ...everyPart(d.body)]) {
    const row = rowFrom(x);
    const at = row.findIndex((y) => samePlace(y, part));
    if (at >= 0 && (row.length > 1 || samePlace(d.body, part))) return { row, at };
  }
  return null;
}
/** The names of the program itself that it needs, from what it gives out. A part that has a definition of its own under
 * the same name means that one. */
// TRLC-LINKS: REQ-SND-957, REQ-SND-987
function needed(p: Program): Set<string> {
  const { of } = meaningsOf(p);
  const seen = new Set<Definition>();
  const look = (d: Definition): void => {
    if (seen.has(d)) return;
    seen.add(d);
    for (const x of everyPart(d.body)) {
      const is = of.get(x);
      if (is?.t === "definition") look(is.d);
    }
  };
  const own = definitionsOf(p.body);
  own.filter((d) => d.name === "process" || d.name === "effect").forEach(look);
  return new Set(own.filter((d) => seen.has(d)).map((d) => d.name));
}
/** A definition with its comment and the empty line behind it. */
// TRLC-LINKS: REQ-SND-957
function whole(text: string, d: Definition): Change {
  const end = /^[^\S\n]*(?:\/\/[^\n]*)?\n?(?:[^\S\n]*\n)?/.exec(text.slice(d.to))?.[0].length ?? 0;
  return { from: above(text, d), to: d.to + end, insert: "" };
}
/** Takes away what nothing uses any more after a change; what nothing used before it stays. */
// TRLC-LINKS: REQ-SND-957
export function tidied(p: Program, list: Change[]): Change[] {
  const [was, now] = [needed(p), needed(parse(changed(p.text, list)))];
  const gone = definitionsOf(p.body).filter((d) => was.has(d.name) && !now.has(d.name));
  const outside = (d: Change) => !list.some((c) => c.from < d.to && d.from < c.to);
  return [...list, ...gone.map((d) => whole(p.text, d)).filter(outside)];
}
/** The program without one part; the wire goes straight on. */
// TRLC-LINKS: REQ-SND-957
export function without(p: Program, d: Definition, { row, at }: Stand): Change[] {
  const [x, next, before] = [row[at], row[at + 1], row[at - 1]];
  if (next) return tidied(p, [{ from: x.from, to: next.from, insert: "" }]);
  if (before) return tidied(p, [{ from: before.to, to: x.to, insert: "" }]);
  if (d.name === "effect") return tidied(p, [whole(p.text, d)]);
  return tidied(p, [{ from: x.from, to: x.to, insert: "_" }]);
}
/** Two neighbours change places; what stands between them stays. */
// TRLC-LINKS: REQ-SND-957
export function swapped({ text }: Program, { row, at }: Stand, by: 1 | -1): Change[] {
  const [a, b] = [row[Math.min(at, at + by)], row[Math.max(at, at + by)]];
  const code = (x: Tree) => text.slice(x.from, x.to);
  return [
    { from: a.from, to: a.to, insert: code(b) },
    { from: b.from, to: b.to, insert: code(a) },
  ];
}
/** Whether the wire can go past a part: as many signals come out as go in. */
// TRLC-LINKS: REQ-SND-957
export function passes(x: Place | undefined, arity: ArityOf): boolean {
  const n = x && arity(x);
  return !!n && n.inputs === n.outputs;
}
