// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { amount } from "../../src/workshop/amount.ts";

// TRLC-LINKS: REQ-SND-955
function saysOfHowMany(v: number, of: Parameters<typeof amount>[1], said: string): void {
  expect(amount(v, of)).toBe(said);
}
test.each([
  [900, { name: "Limit", unit: "Hz", range: { lo: 100, hi: 12000 } }, "900 Hz"],
  [0.3, { name: "Strength of what is added", range: { lo: 0.01, hi: 100 } }, "0.3 times"],
  [0.3, { name: "Highest", about: "Strength when the wave is up", range: { lo: 0.01, hi: 100 } }, "0.3 times"],
  [0.5, { name: "Times a second", range: { lo: 0.05, hi: 10 } }, "0.5"],
  [5.5, { name: "Tone", range: { lo: 0, hi: 10 } }, "5.5 of 10"],
  [0.38, { name: "How long it rings", range: { lo: 0, hi: 0.95 } }, "40%"],
  [-7, { name: "Half tones up or down", range: { lo: -24, hi: 24 } }, "-7"],
] as const)("%d is said with a unit, or of how many", saysOfHowMany);
