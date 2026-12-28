// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// How a number is said: one without a unit says nothing alone, so it is said of how many.
import { written } from "./edit.ts";
import type { Range } from "./slider.ts";

const TIMES = /^(strength|divided by)/i;
const COUNTED = /^times a second/i; // its name is its unit
interface Said {
  name: string;
  unit?: string;
  range: Range;
  /** What it is for: of an end of a movement, what is moved. */
  about?: string;
}
// TRLC-LINKS: REQ-SND-955
export function amount(v: number, { name, unit, range, about = "" }: Said): string {
  if (unit) return `${written(v)} ${unit}`;
  if (TIMES.test(name) || TIMES.test(about)) return `${written(v)} times`;
  if (range.lo < 0 || COUNTED.test(name)) return written(v);
  return range.hi > 1 ? `${written(v)} of ${written(range.hi)}` : `${Math.round((v / range.hi) * 100)}%`;
}
