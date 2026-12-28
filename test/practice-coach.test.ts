// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
import { describe, expect, test } from "vitest";
import { chordOf, coach, nextTempo } from "../src/lib/practice/coach.ts";
import { type Mark, timingOf } from "../src/lib/practice/mark.ts";
import { simulated } from "../src/lib/practice/simulate.ts";
import type { Due, Part, Song } from "../src/lib/practice/song.ts";
import { ENTRIES } from "../src/state/practice.ts";

interface Case {
  song: Song;
  part: Part;
}
// TRLC-LINKS: REQ-SND-906
function of(id: string, which: string): Case {
  const { song } = ENTRIES.find((e) => e.id === id)!;
  return { song, part: song.parts.find((p) => p.id === which)! };
}
type Change = Partial<Mark> | null;
/** Marks a run that is right but for what `change` says. */
// TRLC-LINKS: REQ-SND-906
function advise({ song, part }: Case, change: (d: Due, i: number, before: Due | undefined) => Change, tempo = 80) {
  const marks = part.dues.map((d, index): Mark => {
    const mark: Mark = { index, verdict: "right", off: 0, timing: "on time", wrong: [], unsure: [] };
    const other = change(d, index, part.dues[index - 1]);
    const off = other?.off ?? 0;
    return { ...mark, timing: timingOf(off ?? 0, "normal"), ...other };
  });
  return coach({ song, part, marks, tempo, bars: { from: 0, to: song.bars } });
}
const CHANGES = of("change-g-c-d", "chords");
const GRACE = of("amazing-grace", "chords");
const ODE = of("ode-to-joy", "tune");

describe("the coach finds the cause", () => {
  // TRLC-LINKS: REQ-SND-906
  function aSlowChangeBetweenTwoChords(): void {
    const seen: Case = { ...CHANGES, part: { ...CHANGES.part, dues: thrice(CHANGES.part.dues) } };
    const a = advise(seen, (d, _, before) =>
      before && chordOf(before) === "G" && chordOf(d) === "C" ? { off: 120 } : null,
    );
    expect(a).toMatchObject({ cause: "change", title: "The change from G to C comes late" });
    expect(a.why).toContain("120 ms");
    expect(a.exercise).toEqual({ from: 0, to: 2, tempo: 60 });
  }
  test("a slow change between two chords", aSlowChangeBetweenTwoChords);
  // TRLC-LINKS: REQ-SND-906
  function oneStringOfOneChord(): void {
    const a = advise(GRACE, (d) => (chordOf(d) === "C" ? { verdict: "wrong", wrong: [64] } : null));
    expect(a).toMatchObject({ cause: "string", title: "The high E string in C does not ring" });
    expect(a.chord?.string).toBe(5);
    expect(a.exercise).toEqual({ from: 2, to: 4, tempo: 60 });
  }
  test("one string of one chord", oneStringOfOneChord);
  // TRLC-LINKS: REQ-SND-906
  function aFingerOfTheKeyboard(): void {
    const a = advise(of("ode-to-joy", "keys"), (d) =>
      d.notes.length === 1 && d.notes[0].finger === 4 ? { off: 100 } : null,
    );
    expect(a).toMatchObject({ cause: "finger", title: "One finger is behind: right hand, finger 4" });
  }
  test("a finger of the keyboard", aFingerOfTheKeyboard);
  // TRLC-LINKS: REQ-SND-906
  function lateWhereTheHandJumps(): void {
    const dues = Array.from({ length: 12 }, (_, i): Due => {
      const fret = i % 4 === 3 ? 9 : 2;
      return { at: i, length: 1, notes: [{ pitch: 64 + fret, string: 5, fret }] };
    });
    const jumpy = { song: ODE.song, part: { ...ODE.part, dues } };
    const jump = (i: number) => i % 4 === 3 || (i > 0 && i % 4 === 0);
    expect(advise(jumpy, (_, i) => (jump(i) ? { off: 90 } : null)).cause).toBe("jump");
    expect(advise(jumpy, (_, i) => (jump(i) ? null : { off: 90 })).cause).not.toBe("jump");
  }
  test("late where the hand jumps", lateWhereTheHandJumps);
  // TRLC-LINKS: REQ-SND-906
  function rushingAndDragging(): void {
    const [ahead, behind] = [-50, 50].map((off) => advise(ODE, () => ({ off })));
    expect(ahead).toMatchObject({
      ...{ cause: "rushing", why: "Most notes came about 50 ms early, all through the song." },
    });
    expect(behind).toMatchObject({
      ...{ cause: "dragging", why: "Most notes came about 50 ms late, all through the song." },
    });
    expect(advise(ODE, (_, i) => ({ off: i % 2 ? 50 : -50 })).cause).toBe("clean");
  }
  test("rushing and dragging", rushingAndDragging);
  // TRLC-LINKS: REQ-SND-906
  function twoErrorsAreNoPatternTheBarIsNamed(): void {
    const a = advise(ODE, (d) => (d.at === 20 || d.at === 21 ? { verdict: "missed", off: null, timing: null } : null));
    expect(a).toMatchObject({ cause: "bar", title: "Bar 6 needs another look", exercise: { from: 4, to: 6 } });
  }
  test("two errors are no pattern: the bar is named", twoErrorsAreNoPatternTheBarIsNamed);
  // TRLC-LINKS: REQ-SND-906
  function whatWasNotSureIsNoError(): void {
    const a = advise(GRACE, (d) => (chordOf(d) === "C" ? { verdict: "unsure", unsure: [64] } : null));
    expect(a).toMatchObject({ cause: "clean", title: "Good. Now at 90%" });
    // Three silent strings in G, and the other strums of G in doubt: three of three, not three of all.
    let seen = 0;
    const g = advise(GRACE, (d) => {
      if (chordOf(d) !== "G") return null;
      return seen++ < 3 ? { verdict: "wrong", wrong: [59] } : { verdict: "unsure", unsure: [59] };
    });
    expect(g).toMatchObject({ cause: "string", why: "3 of 3 times." });
    expect(advise(ODE, () => ({ verdict: "unsure" })).title).toBe("Too little could be told from this run");
  }
  test("what was not sure is no error", whatWasNotSureIsNoError);
  const MISSED = { verdict: "missed", off: null, timing: null } as const;
  // TRLC-LINKS: REQ-SND-925
  function aChordThatWasNotPlayed(): void {
    let seen = 0;
    const a = advise(CHANGES, (d) =>
      chordOf(d) === "G" && seen++ % 2 ? { ...MISSED, wrong: d.notes.map((n) => n.pitch) } : null,
    );
    expect(a.cause).toBe("bar");
    expect(a.why).toContain("did not go right");
  }
  test("a chord that was not played says nothing about its strings", aChordThatWasNotPlayed);
  // TRLC-LINKS: REQ-SND-925
  function openStringsAreNoJump(): void {
    const at = (fret: number, i: number): Due => ({ at: i, length: 1, notes: [{ pitch: 50 + fret, string: 2, fret }] });
    const between = (a: number, b: number) => {
      const dues = Array.from({ length: 16 }, (_, i) => at(i % 2 ? b : a, i));
      return advise({ song: ODE.song, part: { ...ODE.part, dues } }, (_, i) => (i % 2 ? { off: 90 } : null)).cause;
    };
    expect(between(2, 0)).not.toBe("jump");
    expect(between(0, 9)).not.toBe("jump");
    // One that was missed did not come late.
    const dues = Array.from({ length: 16 }, (_, i) => at(i % 2 ? 9 : 2, i));
    expect(advise({ song: ODE.song, part: { ...ODE.part, dues } }, (_, i) => (i % 2 ? MISSED : null)).cause).toBe(
      "bar",
    );
  }
  test("an open string is no jump of the hand", openStringsAreNoJump);
  // TRLC-LINKS: REQ-SND-925
  function onlyWhatIsTrueOfTheChange(): void {
    const seen: Case = { ...CHANGES, part: { ...CHANGES.part, dues: thrice(CHANGES.part.dues) } };
    const toC = (d: Due, before: Due | undefined) => before && chordOf(before) === "G" && chordOf(d) === "C";
    const of = (change: Change, others: Change = null) =>
      advise(seen, (d, _, before) => (toC(d, before) ? change : others));
    expect(of({ off: 120 }).cause).toBe("change");
    expect(of({ off: -120 }).cause).not.toBe("change");
    expect(of(MISSED).cause).not.toBe("change");
    expect(of({ off: 120, verdict: "wrong", wrong: [48] }).cause).not.toBe("change");
    // Late everywhere has nothing to do with the change.
    expect(of({ off: 90 }, { off: 90 }).cause).toBe("dragging");
  }
  test("a change is called late only when it is, and the rest is not", onlyWhatIsTrueOfTheChange);
  // TRLC-LINKS: REQ-SND-925
  function theRestAndThePart(): void {
    const few = advise(ODE, (d) => (d.at === 20 ? MISSED : null));
    expect(few.why).toBe("One note there did not go right; most of the rest was right.");
    expect(advise(ODE, () => MISSED).why).toMatch(/^\d notes there did not go right, more than in any other bar\.$/);
    const { song, part } = ODE;
    const marks = part.dues.map(
      (_, index): Mark => ({ index, verdict: "right", off: 0, timing: "on time", wrong: [], unsure: [] }),
    );
    const loop = coach({ song, part, marks, tempo: 100, bars: { from: 2, to: 4 } });
    expect(loop).toMatchObject({ title: "These bars are right, at full tempo", exercise: { from: 0, to: song.bars } });
    expect(advise(ODE, () => null, 100).title).toBe("That is the song, at full tempo");
  }
  test("says that the rest was right, or that it was the song, only when it is so", theRestAndThePart);
  // TRLC-LINKS: REQ-SND-908
  function theSimulatedPlayerHasTheWeaknessesThatItShould(): void {
    const cause = ({ song, part }: Case) =>
      coach({
        song,
        part,
        marks: part.dues.map((_, i) => simulated(part, i)),
        tempo: 80,
        bars: { from: 0, to: song.bars },
      }).cause;
    expect([cause(GRACE), cause(of("ode-to-joy", "keys"))]).toEqual(["string", "finger"]);
  }
  test("the simulated player has the weaknesses that it should have", theSimulatedPlayerHasTheWeaknessesThatItShould);
});
// TRLC-LINKS: REQ-SND-906
function thrice(dues: Due[]): Due[] {
  return [0, 1, 2].flatMap((n) => dues.map((d) => ({ ...d, at: d.at + 32 * n })));
}

describe("the coach plans", () => {
  // TRLC-LINKS: REQ-SND-907
  function theNextTempo(points: number[], tempo: number, next: number): void {
    expect(nextTempo(points, tempo)).toBe(next);
  }
  test.each([
    [[95], 60, 60],
    [[50, 95, 90], 60, 65],
    [[95, 89], 60, 60],
    [[40, 59], 60, 50],
    [[95, 95], 100, 100],
    [[0, 0], 45, 40],
  ])("after rounds of %j points at %i%% the next one is at %i%%", theNextTempo);
});
