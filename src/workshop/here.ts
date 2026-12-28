// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What a part of the open picture does to the sound, measured on its two wires.
import { type Box, type Figure, feeding, givesAt, type Wire } from "./figure.ts";
import type { Measured } from "./measure.ts";
import { bendsIn, carriedText, difference, wordsOf } from "./says.ts";
import { definitions, program } from "./state.ts";
import { carried, wireId } from "./wires.ts";

export interface Sides {
  /** Undefined where no sound goes in. */
  a?: Measured;
  b?: Measured;
}
// TRLC-LINKS: REQ-SND-967
function measured(w: Pick<Wire, "source" | "signal">): Measured | undefined {
  return carried.value.get(wireId(w.source, w.signal));
}
// TRLC-LINKS: REQ-SND-967
export function sidesOf(f: Figure, b: Box): Sides {
  const into = feeding(f, b).map(measured);
  return { a: into.find((m) => m && !carriedText(m).still), b: measured({ source: givesAt(b), signal: 0 }) };
}
const known = new WeakMap<Measured, { a: Measured; says: string | null }>();
/** The difference, worked out once for each measurement. */
// TRLC-LINKS: REQ-SND-967
function differs({ a, b }: Sides, bends: boolean): string | null {
  if (!a || !b) return null;
  const was = known.get(b);
  if (was?.a === a) return was.says;
  const says = difference(a, b, bends);
  known.set(b, { a, says });
  return says;
}
/** What the picture says of a part: the words that there are for it, or else what it was measured to do. */
// TRLC-LINKS: REQ-SND-967, REQ-SND-968
export function saysHere(f: Figure, b: Box): string {
  const [p, all] = [program.value!, definitions.value];
  const said = wordsOf(b, p, all);
  if (said.by !== "nobody" && b.kind !== "group") return said.says;
  return differs(sidesOf(f, b), bendsIn(b, p, all)) ?? said.says;
}
