// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What can be done with a part in the picture: heard without, moved, taken out.
import { titleOf } from "./comment.ts";
import { hearing } from "./ear.ts";
import type { Box } from "./figure.ts";
import { withoutBoth } from "./paired.ts";
import { passes, type Stand, standOf, swapped } from "./rows.ts";
import { chosen, definitions, drawnNow, isIn, program, write } from "./state.ts";
import { announce, pairs } from "./taken.ts";
import type { Definition } from "./tree.ts";
import { endTrial, hearTrial } from "./trial.ts";
import { arity, whole } from "./wires.ts";

export interface Held {
  b: Box;
  d: Definition;
  stand: Stand;
}
/** A part with its place in the row; null when it does not stand in one. */
// TRLC-LINKS: REQ-SND-957
export function heldOf(b: Box): Held | null {
  const d = drawnNow.value.find((x) => isIn(b, x));
  const stand = d && standOf(b, d);
  return stand ? { b, d, stand } : null;
}
// TRLC-LINKS: REQ-SND-957
export function canGo({ stand: { row, at } }: Held, by: 1 | -1): boolean {
  return passes(row[at], arity) && passes(row[at + by], arity);
}
// TRLC-LINKS: REQ-SND-957
export function canLeave({ b }: Held): boolean {
  return passes(b, arity);
}
const nameOf = ({ b }: Held) => `without ${b.from} ${b.title}`;
// TRLC-LINKS: REQ-SND-957
export function isOff(h: Held): boolean {
  return hearing.value?.id === nameOf(h);
}
/** The sound without this part, to be heard only; nothing is changed. */
// TRLC-LINKS: REQ-SND-954, REQ-SND-957
export function switchOff(h: Held): void {
  if (isOff(h)) return endTrial();
  const { list } = withoutBoth(program.value!, h, pairs);
  hearTrial({ id: nameOf(h), says: `the sound without “${h.b.title}”`, changes: list });
}
// TRLC-LINKS: REQ-SND-957
export function takeOut(h: Held): void {
  endTrial();
  chosen.value = null;
  const m = whole.value;
  const { list, pair } = withoutBoth(program.value!, h, pairs);
  const too = pair && titleOf(pair.mark, { text: program.value!.text, definitions: definitions.value });
  write(`Remove ${h.b.title}`, list);
  const what = `“${h.b.title}”`;
  const why = { louder: `because ${what} made it quieter`, quieter: `because ${what} made it louder` };
  const also = pair?.before === null ? `, and “${too}”, which was there only for it` : `. “${too}” is as it was before`;
  announce(`Removed: ${what}${pair ? also : ""}.`, null, { m, why });
}
// TRLC-LINKS: REQ-SND-957
export function go(h: Held, by: 1 | -1): void {
  endTrial();
  const other = h.stand.row[h.stand.at + by];
  const list = swapped(program.value!, h.stand, by);
  const { from, to } = h.b;
  const grown = other.to - other.from - (to - from);
  const at = by > 0 ? { from: other.from + grown, to: other.to } : { from: other.from, to: other.from + to - from };
  write(`Move ${h.b.title}`, list);
  chosen.value = { t: "part", at };
  announce(`“${h.b.title}” now comes one place ${by > 0 ? "later" : "earlier"}.`, null);
}
