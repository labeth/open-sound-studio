// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What has to be written to make the whole sound louder or quieter by a factor.
import { titleOf } from "./comment.ts";
import { type Change, type Num, setNumber, written } from "./edit.ts";
import { rowFrom } from "./groups.ts";
import type { Piece } from "./pieces.ts";
import { bare, type Definition, definitionsOf, type Tree } from "./tree.ts";
import { putIn, rowOf, type Spot } from "./ways.ts";

export interface Evened {
  changes: Change[];
  /** The definition that is new or changed. */
  mark: string;
  says: string;
}
interface Volume {
  n: Num;
  outer: Definition;
}
/** The number of a part that only multiplies, such as `loudness = *(0.3)`. */
// TRLC-LINKS: REQ-SND-958
function volumeOf(x: Tree, { program, all }: Spot): Volume | null {
  const y = bare(x);
  const outer = y.t === "name" ? all.find((d) => d.name === y.text) : undefined;
  const own = outer && bare(outer.body);
  if (own?.t !== "call" || own.args.length !== 1 || program.text.slice(own.f.from, own.f.to) !== "*") return null;
  const n = bare(own.args[0]);
  return n.t === "number" ? { n, outer: outer! } : null;
}
// TRLC-LINKS: REQ-SND-958
function turned({ n, outer }: Volume, by: number, { program: { text }, all }: Spot): Evened {
  const [was, now] = [Number.parseFloat(n.text), Number((Number.parseFloat(n.text) * by).toPrecision(2))];
  const says = `“${titleOf(outer.name, { text, definitions: all })}” went from ${written(was)} to ${written(now)}`;
  return { changes: setNumber(n, now), mark: outer.name, says };
}
/** Turns the last volume of the sound; where it has none, a new one is put at the end. */
// TRLC-LINKS: REQ-SND-958
export function evened(s: Spot, by: number): Evened | null {
  const process = definitionsOf(s.program.body).find((d) => d.name === "process");
  if (!process) return null;
  const last = rowFrom(rowOf(process)).at(-1)!;
  const volume = volumeOf(last, s);
  if (volume) return turned(volume, by, s);
  const piece: Piece = {
    name: "As loud as before",
    slug: "as_loud_as_before",
    says: "Gives the sound the loudness back that it had.",
    code: `*(${written(Number(by.toPrecision(2)))})`,
    at: "wire",
  };
  const [w] = putIn(piece, { ...s, shown: process, behind: last });
  return { changes: w.changes, mark: w.mark, says: `“${piece.name}” is a new part at the end` };
}
