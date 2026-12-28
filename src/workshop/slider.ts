// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Between a slider and the number that it sets.
import type { Take } from "./words.ts";

export const STEPS = 1000;
export type Range = Pick<Take, "lo" | "hi" | "log" | "whole">;
// TRLC-LINKS: REQ-SND-955
export function toSlider(v: number, { lo, hi, log }: Range): number {
  const at = log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo);
  return Math.round(STEPS * Math.max(0, Math.min(1, at)));
}
// TRLC-LINKS: REQ-SND-955
export function fromSlider(x: number, { lo, hi, log, whole }: Range): number {
  const at = x / STEPS;
  const v = log ? lo * (hi / lo) ** at : lo + (hi - lo) * at;
  return whole ? Math.round(v) : Number(v.toPrecision(3));
}
