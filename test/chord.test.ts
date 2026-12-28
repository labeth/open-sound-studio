// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { ChordWatch, LOOK, severalNotes } from "../src/audio/chord.ts";
import { phrase, SOURCES, type SourceId } from "../src/audio/phrases.ts";

const EVERY = 4800; // samples between two looks: 0.1 s
/** For each look at the phrase, whether a chord is told. */
// TRLC-LINKS: REQ-SND-791
function told(id: SourceId): boolean[] {
  const p = phrase(id);
  if (p?.t !== "audio") throw new Error("This source has no sound.");
  const watch = new ChordWatch();
  const looks: boolean[] = [];
  for (let end = LOOK; end <= p.left.length; end += EVERY) looks.push(watch.look(p.left.subarray(end - LOOK, end)));
  expect(looks.length).toBeGreaterThan(15);
  return looks;
}
/** Strings that sound together, each with its first harmonics. */
// TRLC-LINKS: REQ-SND-791
function strings(...hz: number[]): Float32Array {
  const at = (i: number, f: number) =>
    [1, 0.6, 0.4, 0.3, 0.2, 0.2, 0.1].reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * f * (k + 1) * i) / 48000), 0);
  return Float32Array.from({ length: LOOK }, (_, i) => 0.1 * hz.reduce((s, f) => s + at(i, f), 0));
}
describe("a chord", () => {
  // TRLC-LINKS: REQ-SND-791
  function isToldOfSeveralStrings(id: SourceId): void {
    const looks = told(id);
    expect(looks.indexOf(true)).toBeGreaterThan(0);
    expect(looks.indexOf(true)).toBeLessThan(30); // within 3 s
    expect(looks.filter(Boolean).length / looks.length).toBeGreaterThan(0.5);
  }
  test.each(["riff", "chords"] as const)("is told of the phrase %s", isToldOfSeveralStrings);
  // TRLC-LINKS: REQ-SND-791
  function isNotToldOfOneString(id: SourceId): void {
    expect(told(id)).not.toContain(true);
  }
  test.each(["lead", "low", "bass", "tone"] as const)("is not told of the phrase %s", isNotToldOfOneString);
  // TRLC-LINKS: REQ-SND-791
  function isToldApartFromALowNote(): void {
    expect(severalNotes(strings(82.4))).toBe(false);
    expect(severalNotes(strings(41.2))).toBe(false); // the low E of a bass
    expect(severalNotes(strings(82.4, 123.5))).toBe(true); // a fifth, which repeats itself 41.2 times a second
    expect(severalNotes(strings(110, 138.6, 164.8))).toBe(true);
    expect(severalNotes(new Float32Array(LOOK))).toBeNull();
  }
  test("is told apart from a low note with the same period", isToldApartFromALowNote);
  // TRLC-LINKS: REQ-SND-791
  function isTakenBack(): void {
    const watch = new ChordWatch();
    for (let i = 0; i < 20; i++) watch.look(strings(110, 138.6, 164.8));
    expect(watch.chord).toBe(true);
    for (let i = 0; i < 20; i++) watch.look(strings(110));
    expect(watch.chord).toBe(false);
  }
  test("is taken back when single notes follow", isTakenBack);
  // TRLC-LINKS: REQ-SND-711
  function phrasesSayWhetherTheyHaveSeveral(): void {
    const several = SOURCES.filter((s) => s.several).map((s) => s.id);
    expect(several).toEqual(["riff", "chords", "beat", "noise"]);
  }
  test("the phrases that are no single notes are marked", phrasesSayWhetherTheyHaveSeveral);
});
