// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { patternPhrase, SR } from "../src/audio/phrases.ts";
import { emptyPattern, emptyPreset, HIT, type Pattern } from "../src/lib/preset.ts";

/** A pattern in which the first drum plays at these steps. */
// TRLC-LINKS: REQ-SND-780
function kicks(steps: number, at: number[]): Pattern {
  const p = emptyPattern(steps);
  return { ...p, lanes: p.lanes.map((l, i) => (i ? l : l.map((_, s) => (at.includes(s) ? HIT : 0)))) };
}
// TRLC-LINKS: REQ-SND-780
function theUnitsTimesAreKept(): void {
  const { drums } = emptyPreset("x");
  const patterns = [kicks(16, [0, 3]), kicks(8, [1])];
  // 120 beats a minute: a step is 1/8 s. Swing 75 is the most: odd steps come half a step late.
  const p = patternPhrase({ ...drums, patterns, chain: [0, 1, 0], swing: 75 }, 120);
  if (p.t !== "notes") throw new Error("A pattern makes notes.");
  expect(p.length).toBe((40 * SR) / 8);
  const on = p.events.flatMap(({ at, e }) => (e.t === "on" ? [{ step: (8 * at) / SR, note: e.note }] : []));
  expect(on.map((n) => n.step)).toEqual([0, 3.5, 17.5, 24, 27.5]);
  expect(on.map((n) => n.note)).toEqual(Array(5).fill(drums.notes[0]));
}
test("the patterns of a preset play in their order, with the unit's times", theUnitsTimesAreKept);
