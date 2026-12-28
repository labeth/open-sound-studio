// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
import { expect, test } from "vitest";
import type { Mark } from "../src/lib/practice/mark.ts";
import { saying } from "../src/lib/practice/saying.ts";
import type { Due } from "../src/lib/practice/song.ts";

const PITCHES = [43, 47, 50, 55, 59, 67];
const G: Due = { at: 0, length: 1, notes: PITCHES.map((pitch, string) => ({ pitch, string })) };
const KEY: Due = { at: 0, length: 1, notes: [{ pitch: 60, hand: "R", finger: 1 }] };
const MARK: Mark = { index: 0, verdict: "right", off: 0, timing: "on time", wrong: [], unsure: [] };

type Case = [string, Due, Partial<Mark>, string];

// TRLC-LINKS: REQ-SND-904, REQ-SND-999
function saysWhatHappened(...[, due, more, words]: Case): void {
  expect(saying(due, { ...MARK, ...more })).toBe(words);
}
test.each<Case>([
  ["right", G, {}, "Right"],
  ["early", G, { off: -84, timing: "early" }, "Early by 84 ms"],
  ["late", G, { off: 90, timing: "late" }, "Late by 90 ms"],
  ["one silent string", G, { verdict: "wrong", wrong: [59] }, "Wrong: the B string did not ring"],
  ["two silent strings", G, { verdict: "wrong", wrong: [59, 67] }, "Wrong: 2 strings did not ring"],
  ["a wrong key", KEY, { verdict: "wrong", wrong: [60] }, "Wrong"],
  ["nothing", G, { verdict: "missed", off: null, timing: null }, "Missed"],
  ["one string in doubt", G, { verdict: "unsure", unsure: [67] }, "G, not sure about the high E string"],
  ["two strings in doubt", G, { verdict: "unsure", unsure: [55, 67] }, "G, not sure about 2 strings"],
  ["half of it in doubt", G, { verdict: "unsure", unsure: [43, 55, 67] }, "Not sure, does not count"],
  ["a piece of the sound was lost", G, { verdict: "unsure", lost: true }, "Your sound had a gap, does not count"],
  ["a single note in doubt", KEY, { verdict: "unsure", unsure: [60] }, "Not sure, does not count"],
])("%s", saysWhatHappened);
