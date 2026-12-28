// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The pictures of the wires are drawn again with every frame, and the waves are not worked through each time.
import { expect, test } from "vitest";
import { outline } from "../../src/workshop/moment.ts";

// TRLC-LINKS: REQ-SND-967
function isKept(): void {
  const wave = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 50) * (i / 48000));
  const whole = { from: 0, to: 48000 };
  const first = outline(wave, whole, 40);
  expect(first[39]).toBeGreaterThan(0.95);
  expect(outline(wave, whole, 40)).toBe(first);
  // another piece, another width and another wave each have their own
  expect(outline(wave, { from: 0, to: 24000 }, 40)[39]).toBeLessThan(0.6);
  expect(outline(wave, whole, 20)).toHaveLength(20);
  expect(outline(new Float32Array(48000), whole, 40)[39]).toBe(0);
}
test("the outline of a wave is worked out once for each picture", isKept);
