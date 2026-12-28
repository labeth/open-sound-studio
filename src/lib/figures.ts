// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The figures that a sound's file may say: those of its controls. The rules are those of the unit's reader
// (soundpack, module.rs); protocol/figures.json has the cases that both are tested with.
import type { Param } from "./faustui.ts";
import { LIMITS } from "./limits.ts";

const { controlMost: MOST, controlParts } = LIMITS.file;
// The unit calculates in 32-bit floats, and the bounds are compared in them.
const f32 = Math.fround;
const LEAST = f32(1 / controlParts);

// TRLC-LINKS: REQ-SND-969
function isSmall(x: number): boolean {
  return x !== 0 && Math.abs(x) < LEAST;
}
// TRLC-LINKS: REQ-SND-969
function isGoodStep(step: number, span: number): boolean {
  return step === 0 || (step >= LEAST && f32(span / step) <= MOST);
}
/** Can the screen, the engine and the studio calculate with the figures of this control? */
// TRLC-LINKS: REQ-SND-969
export function hasGoodFigures({ min, max, def, step }: Pick<Param, "min" | "max" | "def" | "step">): boolean {
  if (![min, max, def, step].every((x) => Math.abs(x) <= MOST)) return false; // (a NaN too)
  const span = f32(max - min);
  if (isSmall(min) || span < LEAST) return false;
  return Math.min(max, Math.max(min, def)) === def && isGoodStep(step, span);
}
