// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the page says of the room beside a sound that takes a DSP, with the figures of limits.toml.
import { describe, expect, test } from "vitest";
import { beside, besideText, fullTitle, isFull } from "../src/lib/beside.ts";
import type { SoundSize } from "../src/lib/faustui.ts";
import { fit, type Need, NO_ITEMS } from "../src/lib/fit.ts";
import { LIMITS } from "../src/lib/limits.ts";

let n = 0;
const s = (cycles: number, size: SoundSize = "normal"): Need => ({
  key: `k${n++}`,
  module: `m${n}`,
  cycles,
  memory: { code: 10, state: 10, data: 10 },
  size,
  io: [2, 2],
  items: NO_ITEMS,
  single: false,
});
/** The most that a large sound may take so that the tool still has room on its DSP. */
const tuner = LIMITS.tools.find((t) => t.name === "tuner")!;
describe("the room beside a large sound", () => {
  // TRLC-LINKS: REQ-SND-998
  function isThatOfTheOtherDsp(): void {
    const all = [[s(LIMITS.room[0] - tuner.cycles - LIMITS.each - LIMITS.mixed, "large"), s(60_000)], [], []];
    const left = beside(all);
    expect(left.tools).toContain("tuner");
    expect([isFull(all, left), fullTitle(left)]).toEqual([true, "This preset fills one of the two DSPs"]);
    // one percent more does not fit any more
    const more = (percent: number) => fit([[...all[0], s((percent / 100) * LIMITS.most)], [], []]).ok;
    expect([left.effect > 40, more(left.effect), more(left.effect + 1)]).toEqual([true, true, false]);
    expect(besideText(left)).toBe(
      `Beside it there is room for the tuner, the looper, the metronome and effects that take up to ${left.effect}% of a DSP.`,
    );
  }
  test("is that of the other DSP, and the tuner has room when the sound leaves it", isThatOfTheOtherDsp);
  // TRLC-LINKS: REQ-SND-998
  function leavesTheTunerWorking(): void {
    const chains = [[s(LIMITS.room[0] - tuner.cycles / 2 - LIMITS.each, "large"), s(150_000)], [], []];
    expect(fit(chains).without).toContain("tuner");
    const left = beside(chains);
    expect([left.tools.includes("tuner"), left.without.includes("tuner")]).toEqual([true, false]);
  }
  test("may be too little for the tuner, which works all the same: the sounds make way for it", leavesTheTunerWorking);
});
// TRLC-LINKS: REQ-SND-998
function aWholeUnitSoundLeavesNoEffect(): void {
  expect(beside([[s(LIMITS.room[1] - 3000, "unit")], [], []]).effect).toBe(0);
  expect(besideText({ tools: ["tuner"], without: ["looper", "metronome"], effect: 0 })).toBe(
    "Beside it there is room for the tuner. There is no room for the looper and the metronome.",
  );
}
test("no effect fits beside a sound that takes the whole unit", aWholeUnitSoundLeavesNoEffect);
// TRLC-LINKS: REQ-SND-998
function smallSoundsSayNothing(): void {
  const small = [[s(20_000), s(20_000)], [], []];
  expect(isFull(small, beside(small))).toBe(false);
  const many = [Array.from({ length: 4 }, () => s(LIMITS.most * 0.485)), [], []];
  expect([fit(many).ok, isFull(many, beside(many))]).toEqual([true, true]);
  expect(fullTitle(beside(many))).toBe("This preset fills most of the unit");
}
test("nothing is said while there is room, and it is when little is left without a large sound", smallSoundsSayNothing);
