// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
import { describe, expect, test } from "vitest";
import { type Mark, markKeys, type Pressed, score, timingOf } from "../src/lib/practice/mark.ts";
import type { Due } from "../src/lib/practice/song.ts";
import { ENTRIES } from "../src/state/practice.ts";

const BEAT = 0.6;
const { dues } = ENTRIES.find((e) => e.id === "ode-to-joy")!.song.parts.find((p) => p.id === "keys")!;
// TRLC-LINKS: REQ-SND-905
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
interface Done {
  off: number;
  verdict: Mark["verdict"];
}
/** What the player does with each note: 5 % left out, 7 % with a wrong key, all of them up to 90 ms off. */
// TRLC-LINKS: REQ-SND-905
function plan(seed: number): Done[] {
  const roll = dice(seed);
  return dues.map(() => {
    const [off, what] = [Math.round(roll() * 180) - 90, roll()];
    return { off, verdict: what < 0.05 ? "missed" : what < 0.12 ? "wrong" : "right" };
  });
}
const WRONG_KEY = 61; // a black key is never due in this song
// TRLC-LINKS: REQ-SND-905
function perform(all: readonly Due[], done: (i: number) => Done): Pressed[] {
  return all.flatMap((d, i) => {
    const { off, verdict } = done(i);
    if (verdict === "missed") return [];
    const at = d.at * BEAT + off / 1000;
    return d.notes.map((n, k) => ({ at, pitch: verdict === "wrong" && k === 0 ? WRONG_KEY : n.pitch }));
  });
}
const CLEAN: Done = { off: 0, verdict: "right" };

describe("marks of a keyboard", () => {
  // TRLC-LINKS: REQ-SND-905
  function randomDeviationsWrongAndMissingNotesEveryMarkIs(): void {
    const seen = { right: 0, wrong: 0, missed: 0, unsure: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      const done = plan(seed);
      const { marks, extra } = markKeys({ dues, keys: perform(dues, (i) => done[i]), beat: BEAT }, "normal");
      const expected = done.map(({ off, verdict }) =>
        verdict === "missed" ? { verdict, off: null, timing: null } : { verdict, off, timing: timingOf(off, "normal") },
      );
      expect(marks.map(({ verdict, off, timing }) => ({ verdict, off, timing }))).toEqual(expected);
      expect(extra).toEqual([]);
      for (const d of done) seen[d.verdict]++;
    }
    expect(Math.min(seen.right, seen.wrong, seen.missed)).toBeGreaterThan(300);
  }
  test(
    "random deviations, wrong and missing notes: every mark is exactly what was done",
    randomDeviationsWrongAndMissingNotesEveryMarkIs,
  );
  // TRLC-LINKS: REQ-SND-905
  function aKeyThatNobodyAskedForIsExtraAnd(): void {
    const more = { at: 1.5 * BEAT, pitch: 90 };
    const { marks, extra } = markKeys({ dues, keys: [...perform(dues, () => CLEAN), more], beat: BEAT }, "normal");
    expect(marks.every((m) => m.verdict === "right")).toBe(true);
    expect(extra).toEqual([more]);
  }
  test("a key that nobody asked for is extra and spoils nothing", aKeyThatNobodyAskedForIsExtraAnd);
  // TRLC-LINKS: REQ-SND-905
  function oneKeyDoesNotServeTwoNotes(): void {
    const twice = [0, 0.4].map((at) => ({ at, length: 0.4, notes: [{ pitch: 60 }] }));
    const { marks } = markKeys({ dues: twice, keys: [{ at: 0.02, pitch: 60 }], beat: BEAT }, "normal");
    expect(marks.map((m) => m.verdict)).toEqual(["right", "missed"]);
  }
  test("one key does not serve two notes", oneKeyDoesNotServeTwoNotes);
  // TRLC-LINKS: REQ-SND-905
  function theWrongNotesOfAChordAreNamed(): void {
    const chord = [{ at: 0, length: 1, notes: [{ pitch: 48 }, { pitch: 55 }] }];
    const { marks } = markKeys({ dues: chord, keys: [{ at: 0, pitch: 48 }], beat: BEAT }, "normal");
    expect(marks[0]).toMatchObject({ verdict: "wrong", wrong: [55], off: 0 });
  }
  test("the wrong notes of a chord are named", theWrongNotesOfAChordAreNamed);
  // TRLC-LINKS: REQ-SND-905
  function theSlowestFingerSaysWhenTheChordCame(): void {
    const chord = [{ at: 0, length: 1, notes: [{ pitch: 48 }, { pitch: 55 }] }];
    const came = [0.01, 0.09].map((at, i) => ({ at, pitch: [48, 55][i] }));
    const { marks } = markKeys({ dues: chord, keys: came, beat: BEAT }, "normal");
    expect(marks[0]).toMatchObject({ verdict: "right", off: 90, timing: "late" });
  }
  test("the finger that is furthest off says when the chord came", theSlowestFingerSaysWhenTheChordCame);
  // TRLC-LINKS: REQ-SND-905
  function aKeyBelongsToItsNoteUpTo(): void {
    const one = [{ at: 1, length: 1, notes: [{ pitch: 60 }] }];
    const verdict = (off: number) =>
      markKeys({ dues: one, keys: [{ at: BEAT + off, pitch: 60 }], beat: BEAT }, "normal").marks[0].verdict;
    expect([-0.31, -0.29, 0.2, 0.29, 0.31].map(verdict)).toEqual(["missed", "right", "right", "right", "missed"]);
  }
  test("a key belongs to its note up to 0.3 s before and after the beat", aKeyBelongsToItsNoteUpTo);
});

describe("score", () => {
  const mark = (verdict: Mark["verdict"], timing: Mark["timing"] = "on time"): Mark => ({
    ...{ index: 0, verdict, off: 0, timing, wrong: [], unsure: [] },
  });
  // TRLC-LINKS: REQ-SND-904
  function theEdgesOfTheTimeThatIsFreeBy(): void {
    expect([-61, -60, 60, 61].map((o) => timingOf(o, "normal"))).toEqual(["early", "on time", "on time", "late"]);
    expect([timingOf(100, "relaxed"), timingOf(101, "relaxed")]).toEqual(["on time", "late"]);
    expect([timingOf(35, "strict"), timingOf(36, "strict")]).toEqual(["on time", "late"]);
  }
  test("the edges of the time that is free, by strictness", theEdgesOfTheTimeThatIsFreeBy);
  // TRLC-LINKS: REQ-SND-904
  function halfAPointOffTheBeatNoneForWrong(): void {
    const s = score([
      mark("right"),
      mark("right", "late"),
      mark("right", "early"),
      mark("wrong"),
      mark("missed", null),
    ]);
    expect(s).toEqual({ points: 40, right: 1, early: 1, late: 1, wrong: 1, missed: 1, unsure: 0 });
  }
  test("half a point off the beat, none for wrong and missed", halfAPointOffTheBeatNoneForWrong);
  // TRLC-LINKS: REQ-SND-904
  function notSureNeverCostsAPoint(): void {
    const some = [mark("right"), mark("wrong")];
    expect(score([...some, mark("unsure"), mark("unsure")]).points).toBe(score(some).points);
    expect(score([mark("unsure")]).points).toBeNull();
    // Below a third of sure marks there are no points: one right note of 48 is not 100 of 100.
    const sure = (n: number, all: number) =>
      score(Array.from({ length: all }, (_, i) => (i < n ? mark("right", "on time") : mark("unsure")))).points;
    expect([sure(1, 48), sure(15, 48), sure(16, 48)]).toEqual([null, null, 100]);
  }
  test("not sure never costs a point", notSureNeverCostsAPoint);
});
