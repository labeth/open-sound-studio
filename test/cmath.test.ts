// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The functions that a compiled program calls give what the C library gives (C11 7.12), and so what the unit gives.
import { expect, test } from "vitest";
import { MATH } from "../src/audio/instance.ts";

const CASES: [string, number[], number][] = [
  ["round", [2.5], 3],
  ["round", [-2.5], -3],
  ["round", [-0.4], -0],
  ["rint", [2.5], 2],
  ["rint", [3.5], 4],
  ["rint", [-2.5], -2],
  ["rint", [-1.5], -2],
  ["rint", [1.4], 1],
  ["remainder", [5, 2], 1],
  ["remainder", [7, 2], -1],
  ["remainder", [-5, 2], -1],
  ["copysign", [3, -0], -3],
  ["copysign", [3, 0], 3],
  ["copysign", [-3, 1], 3],
  ["copysign", [0, -1], -0],
  ["fmod", [-5, 3], -2],
];
// TRLC-LINKS: REQ-SND-708
function isThatOfC(): void {
  for (const [f, args, y] of CASES) expect(MATH[f](...args), `${f}(${args})`).toBe(y);
}
test("the mathematics of a program is that of C", isThatOfC);
