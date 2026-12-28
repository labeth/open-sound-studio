// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// How the output meter moves.
import { expect, test } from "vitest";
import { Ballistics } from "../src/ui/outmeter.tsx";

const FRAME = 0.02; // seconds
// TRLC-LINKS: REQ-SND-714
function risesAtOnceAndFallsSlowly(): void {
  const b = new Ballistics();
  let now = 0;
  const go = (db: number, seconds: number) => {
    for (const end = now + seconds * 1000 - 1; now < end; now += FRAME * 1000) b.step(db, now, FRAME);
  };
  go(-6, FRAME);
  expect([b.level, b.hold], "a peak shows at once").toEqual([-6, -6]);
  go(-90, 1);
  expect(b.level, "it falls by 20 dB in a second").toBeCloseTo(-26, 0);
  expect(b.hold, "its mark stays").toBe(-6);
  go(-90, 1.2);
  expect(b.hold, "and falls a little more than a second after the peak").toBeCloseTo(-26, 0);
  go(-3, FRAME);
  expect([b.level, b.hold], "a new peak takes both along").toEqual([-3, -3]);
}
test("a level rises at once and falls slowly, and its peak stays for a moment", risesAtOnceAndFallsSlowly);
