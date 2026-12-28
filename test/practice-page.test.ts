// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A run whose errors are known, and what the page of its result shows: words, sides, bars and signs.
import { h } from "preact";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { type Mark, timingOf } from "../src/lib/practice/mark.ts";
import { Result } from "../src/pages/practice/result.tsx";
import * as practice from "../src/state/practice.ts";
import { type Drawn, drawn, withClass } from "./drawn.ts";

type Change = Partial<Mark>;
/** The page after a run of the chords of Amazing Grace that is right but for the bars in `wrong`. */
// TRLC-LINKS: REQ-SND-904
function pageAfter(wrong: Record<number, Change[]>): Drawn[] {
  const entry = practice.ENTRIES.find((e) => e.id === "amazing-grace")!;
  practice.open(entry, entry.song.parts.find((p) => p.id === "chords")!);
  const seen = new Map<number, number>();
  practice.marks.value = practice.played.value!.dues.map((d, index): Mark => {
    const bar = Math.floor(d.at / entry.song.beats) + 1;
    const nth = seen.get(bar) ?? 0;
    seen.set(bar, nth + 1);
    const mark: Mark = { index, verdict: "right", off: 0, timing: "on time", wrong: [], unsure: [] };
    const change = wrong[bar]?.[nth] ?? {};
    return { ...mark, timing: timingOf(change.off ?? 0, "normal"), ...change };
  });
  return drawn(h(Result, {}));
}
const bars = (page: Drawn[]) => withClass(page, "barmap")[0].inside.map((li) => li.props.title);
const loop = (page: Drawn[]) => withClass(page, "facts2")[0].inside.find((d) => d.type === "dd")!.text;

describe("the page after a run", () => {
  beforeEach(practice.leave);
  // TRLC-LINKS: REQ-SND-904
  function theWorstOfABarIsItsSign(): void {
    const missed: Change = { verdict: "missed", off: null, timing: null };
    const page = pageAfter({
      2: [{ off: 90 }, { verdict: "wrong" }],
      3: [{ verdict: "unsure" }, { off: -90 }],
      4: [missed, { off: 90 }],
    });
    expect(bars(page).slice(1, 5)).toEqual(["Bar 2: Wrong", "Bar 3: Early", "Bar 4: Missed", "Bar 5: Right"]);
  }
  test("the sign of a bar is the worst that happened in it", theWorstOfABarIsItsSign);
  // TRLC-LINKS: REQ-SND-904
  function earlyIsLeftOfTheBeatAndLateIsRight(): void {
    const page = pageAfter({ 2: [{ off: -75 }], 3: [{ off: 150 }] });
    const lines = withClass(page, "hit").map((d) => d.props.d);
    expect(lines).toContain("M25 5V19");
    expect(lines).toContain("M100 5V19");
    expect(lines.filter((d) => d !== "M50 5V19")).toHaveLength(2);
    expect(
      withClass(page, "timing")[0]
        .inside.at(-1)!
        .inside.map((d) => d.text),
    ).toEqual(["150 ms early", "On the beat, 60 ms free on each side", "150 ms late"]);
  }
  test("in the drawing of the time early is left of the beat and late is right", earlyIsLeftOfTheBeatAndLateIsRight);
  // TRLC-LINKS: REQ-SND-932
  function pointsFromPartOfTheMarksSaySo(): void {
    const says = (unsure: number) => {
      const each = Array.from({ length: 6 }, (): Change => ({ verdict: "unsure" }));
      pageAfter(Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, each])));
      const all = practice.marks.value;
      practice.marks.value = all.map((m, i) => (i < unsure ? m : { ...m, verdict: "right" }));
      return withClass(drawn(h(Result, {})), "note-line").some((d) => d.text.includes("less than half of the marks"));
    };
    practice.leave();
    const count = pageAfter({}).length && practice.marks.value.length;
    expect(says(Math.floor(count / 2))).toBe(false);
    expect(says(Math.floor(count / 2) + 1)).toBe(true);
    // Without points there is nothing that rests on them.
    expect(says(count)).toBe(false);
  }
  test("points that rest on less than half of the marks say so", pointsFromPartOfTheMarksSaySo);
  // TRLC-LINKS: REQ-SND-906
  function theLoopNamesItsFirstAndItsLastBar(): void {
    const missed: Change = { verdict: "missed", off: null, timing: null };
    expect(loop(pageAfter({ 6: [missed] }))).toBe("Bars 5 to 6");
    expect(loop(pageAfter({ 1: [missed], 2: [missed, missed] }))).toBe("Bars 1 to 2");
  }
  test("the loop names its first and its last bar", theLoopNamesItsFirstAndItsLastBar);
  // TRLC-LINKS: REQ-SND-906
  function theDiagramCrossesOutTheStringThatKeptSilent(): void {
    const silent: Change = { verdict: "wrong", wrong: [64] };
    const everywhere = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, [silent, silent, silent]]));
    const coach = withClass(pageAfter(everywhere), "coach");
    expect(withClass(coach, "name")[0].text).toMatch(/^The high E string in .* does not ring$/);
    // The high E string is the last one, 100 to the right of the first at 16.
    expect(withClass(coach, "gone").map((d) => d.props.d)).toEqual(["M111 5l10 10M121 5l-10 10"]);
    expect(withClass(coach, "silent").filter((d) => withClass([d], "string").length)).toHaveLength(1);
  }
  test("the coach's diagram crosses out the string that kept silent", theDiagramCrossesOutTheStringThatKeptSilent);
});

describe("the tempo while practising", () => {
  // TRLC-LINKS: REQ-SND-996
  function itGoesOnFromWhereItIs(): void {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    practice.leave();
    pageAfter({});
    practice.tempo.value = 50;
    practice.begin();
    const before = practice.beatsPerSecond();
    now.mockReturnValue(3000);
    const at = practice.position(3000);
    practice.tempoBy(10);
    expect(practice.tempo.value).toBe(60);
    expect(practice.position(3000)).toBeCloseTo(at, 6);
    expect(practice.position(4000) - at).toBeCloseTo((before * 60) / 50, 6);
    expect(practice.running.value).toBe(true);
    practice.pause();
    practice.tempoBy(-10);
    expect(practice.running.value).toBe(false);
    now.mockRestore();
  }
  test("a new tempo goes on from where the song is", itGoesOnFromWhereItIs);
  // TRLC-LINKS: REQ-SND-996
  function itStaysBetweenItsEnds(): void {
    practice.tempo.value = 95;
    practice.tempoBy(10);
    expect(practice.tempo.value).toBe(100);
    practice.tempo.value = 45;
    practice.tempoBy(-10);
    expect(practice.tempo.value).toBe(40);
  }
  test("it stays between 40 and 100 percent", itStaysBetweenItsEnds);
});
