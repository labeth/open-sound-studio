// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The page while playing, drawn at a known place of a song with known marks; and the run that moves it.
import { h } from "preact";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Mark } from "../src/lib/practice/mark.ts";
import { Play } from "../src/pages/practice/play.tsx";
import { Songs } from "../src/pages/practice/songs.tsx";
import * as practice from "../src/state/practice.ts";
import { type Drawn, drawn, withClass } from "./drawn.ts";

vi.mock("preact/hooks", () => ({ useEffect: () => {}, useRef: () => ({ current: null }) }));

const RIGHT = { verdict: "right", off: 0, timing: "on time", wrong: [], unsure: [] } as const;
const right = (index: number): Mark => ({ ...RIGHT, index, wrong: [], unsure: [] });
// TRLC-LINKS: REQ-SND-902
function choose(id: string, which: string): void {
  const entry = practice.ENTRIES.find((e) => e.id === id)!;
  practice.open(entry, entry.song.parts.find((p) => p.id === which)!);
}
/** The page at the first note that is due at `beat`, with these marks so far. */
// TRLC-LINKS: REQ-SND-902
function pageAt(beat: number, marks: Mark[] = []): Drawn[] {
  practice.marks.value = marks;
  practice.current.value = practice.played.value!.dues.findIndex((d) => d.at >= beat);
  return drawn(h(Play, {}));
}
const row = (d: Drawn) => (d.props.style as { gridRow: number }).gridRow;
const texts = (all: Drawn[]) => all.map((d) => d.text);

describe("the page while playing", () => {
  beforeEach(practice.leave);
  // TRLC-LINKS: REQ-SND-902
  function eachFretStandsOnItsString(): void {
    choose("change-g-c-d", "chords");
    const [first] = withClass(pageAt(0), "due");
    // G is 320003: the low string at the bottom, in the sixth row.
    const frets = first.inside.filter((d) => d.type === "b").map((d) => [row(d), d.text]);
    expect(frets.sort()).toEqual([
      ...[
        [1, "3"],
        [2, "0"],
        [3, "0"],
      ],
      ...[
        [4, "0"],
        [5, "2"],
        [6, "3"],
      ],
    ]);
  }
  test("each fret stands on its string, the high one on top", eachFretStandsOnItsString);
  // TRLC-LINKS: REQ-SND-902
  function mirroredForTheLeftHand(): void {
    choose("change-g-c-d", "chords");
    const open = () => withClass(withClass(pageAt(0), "now"), "open").map((d) => d.props.cx as number);
    const right = open();
    practice.leftHanded.value = true;
    const left = open();
    practice.leftHanded.value = false;
    // The open strings of G are the three in the middle, one step nearer to the high side: mirrored they move.
    expect(right).toHaveLength(3);
    expect(left).toEqual(right.map((x) => 132 - x));
  }
  test("the shape is mirrored for a left hand", mirroredForTheLeftHand);
  // TRLC-LINKS: REQ-SND-904
  function everyStringThatKeptSilentIsMarked(): void {
    choose("change-g-c-d", "chords");
    // Three times G with two strings silent, and two times C between them.
    const silent = (i: number): Mark => ({ ...right(i), verdict: "wrong", wrong: [59, 67] });
    const marks = [silent(0), silent(1), right(2), right(3), silent(4)];
    const all = withClass(pageAt(0, marks), "due");
    const [first, second] = [all[0], all[5]];
    expect(withClass([first], "gone").map(row).sort()).toEqual([1, 2]);
    expect([first, second].map((d) => d.props["data-sign"])).toEqual(["wrong", undefined]);
  }
  test("every string that kept silent is marked, on its own chord", everyStringThatKeptSilentIsMarked);
  // TRLC-LINKS: REQ-SND-902
  function howLongUntilTheNextChord(): void {
    choose("amazing-grace", "chords");
    const legends = (beat: number) => texts(withClass(withClass(pageAt(beat), "shapes"), "legend"));
    // G from beat 3 on, C at beat 9, G again at beat 12.
    expect(legends(3)).toEqual(["Now", "In 6 beats"]);
    expect(legends(8)).toEqual(["Now", "In 1 beat"]);
    expect(legends(9)).toEqual(["Now", "In 3 beats"]);
  }
  test("the beats until the next chord are counted from now", howLongUntilTheNextChord);
  // TRLC-LINKS: REQ-SND-902, REQ-SND-904
  function theNotesThatFall(): void {
    choose("ode-to-joy", "keys");
    const page = pageAt(1, [right(0), { ...right(1), off: 90, timing: "late" }]);
    const falling = withClass(page, "fallnote");
    // At the first beat C3 and G3 with the left hand and E4 with the right one, then E4.
    expect(falling.slice(0, 5).map((d) => [d.props["data-hand"], d.props["data-sign"]])).toEqual([
      ...[
        ["L", "right"],
        ["L", "right"],
        ["R", "right"],
      ],
      ...[
        ["R", "late"],
        ["R", undefined],
      ],
    ]);
    const lit = withClass(page, "due-now");
    expect(lit.map((d) => [d.props["data-hand"], d.text])).toEqual([["R", "3"]]);
  }
  test("each falling note has its hand and its own mark", theNotesThatFall);
  // TRLC-LINKS: REQ-SND-902
  function theChordChangesOnItsBeat(): void {
    choose("ode-to-joy", "tune");
    const name = (beat: number) => withClass(pageAt(beat), "nowname")[0].text;
    expect([name(3), name(4), name(8)]).toEqual(["Cthen G/B", "G/Bthen C", "Cthen G/B"]);
  }
  test("the name of the chord changes on its beat", theChordChangesOnItsBeat);
});

describe("a run", () => {
  beforeEach(practice.leave);
  // TRLC-LINKS: REQ-SND-902, REQ-SND-904
  function countsInMarksAndEnds(): void {
    choose("ode-to-joy", "tune");
    const { tempo, beats } = practice.chosen.value!.entry.song;
    practice.tempo.value = 50;
    expect(practice.beatsPerSecond()).toBeCloseTo(tempo / 120);
    practice.bars.value = { from: 2, to: 4 };
    expect(practice.played.value!.dues.map((d) => Math.floor(d.at / beats))).toContain(3);
    expect(practice.played.value!.dues.every((d) => d.at >= 2 * beats && d.at < 4 * beats)).toBe(true);
    practice.begin();
    const start = practice.clock.started;
    const moment = (beat: number, seconds = 0) => start + ((beat - beats) / practice.beatsPerSecond() + seconds) * 1000;
    expect(practice.position(start)).toBe(beats);
    expect(practice.position(moment(2 * beats))).toBeCloseTo(2 * beats);
    practice.advance(moment(2 * beats, 0.29));
    expect(practice.marks.value).toHaveLength(0);
    practice.advance(moment(2 * beats, 0.31));
    expect(practice.marks.value.map((m) => m.index)).toEqual([0]);
    expect(practice.stage.value).toBe("play");
    practice.advance(moment(4 * beats, 0.01));
    expect([practice.running.value, practice.stage.value]).toEqual([false, "result"]);
  }
  test("counts in one bar, marks each note 0.3 s after it, and ends with the last bar", countsInMarksAndEnds);
  // TRLC-LINKS: REQ-SND-902
  function aPauseLosesNothing(): void {
    choose("ode-to-joy", "tune");
    practice.begin();
    practice.clock.started -= 3000;
    practice.pause();
    const at = practice.clock.from;
    expect(practice.position(performance.now() + 5000)).toBe(at);
    practice.resumeRun();
    expect(practice.position(practice.clock.started + 1000)).toBeCloseTo(at + practice.beatsPerSecond());
    practice.finish();
    expect(practice.stage.value).toBe("ready"); // nothing was marked yet
  }
  test("goes on after a pause where it was", aPauseLosesNothing);
  // TRLC-LINKS: REQ-SND-906
  function theExerciseIsTakenOver(): void {
    choose("ode-to-joy", "tune");
    practice.marks.value = practice.played.value!.dues.map((d, i) =>
      d.at === 20 ? { ...right(i), verdict: "missed", off: null, timing: null } : right(i),
    );
    const { exercise } = practice.advice.value!;
    practice.practise(practice.advice.value!);
    expect(practice.bars.value).toEqual({ from: exercise.from, to: exercise.to });
    expect([practice.tempo.value, practice.stage.value]).toEqual([exercise.tempo, "play"]);
  }
  test("the coach's exercise sets the bars and the tempo", theExerciseIsTakenOver);
});

describe("the list of songs", () => {
  // TRLC-LINKS: REQ-SND-901
  function onlyWhatTheInstrumentCanPlay(): void {
    const names = () => withClass(drawn(h(Songs, {})), "song").map((d) => withClass([d], "cut")[0].text);
    practice.pickInstrument("guitar");
    expect(names()).toContain("Ode to Joy Tune");
    expect(names().some((n) => n.includes("Both hands"))).toBe(false);
    practice.pickInstrument("keys");
    expect(names()).toContain("Ode to Joy Both hands");
    expect(names().some((n) => n.includes("Chords"))).toBe(false);
    practice.pickInstrument("guitar");
  }
  test("shows the parts for the instrument", onlyWhatTheInstrumentCanPlay);
  // TRLC-LINKS: REQ-SND-901
  function lengthAndLevel(): void {
    const { song } = practice.ENTRIES.find((e) => e.id === "amazing-grace")!;
    const rows = withClass(drawn(h(Songs, {})), "song").filter((d) => d.text.includes("Amazing Grace"));
    const seconds = Math.round((song.bars * song.beats * 60) / song.tempo);
    for (const [i, r] of rows.entries()) {
      const { level } = song.parts.filter((p) => p.instrument === "guitar")[i];
      expect(withClass([r], "on")).toHaveLength(level);
      const [minutes, rest] = withClass([r], "quietfact")[0].text.split(":").map(Number);
      expect(60 * minutes + rest).toBe(seconds);
    }
    expect(rows.length).toBeGreaterThan(1);
  }
  test("says how long and how hard each part is", lengthAndLevel);
  // TRLC-LINKS: REQ-SND-901, REQ-SND-903
  function whatIsSetWhenASongOpens(): void {
    choose("amazing-grace", "chords");
    expect([practice.fullness.value, practice.stage.value]).toEqual(["strums", "ready"]);
    expect(practice.bars.value).toEqual({ from: 0, to: practice.chosen.value!.entry.song.bars });
    choose("ode-to-joy", "tune");
    expect(practice.fullness.value).toBe("full");
  }
  test("a song opens whole; chords on every beat, a tune with all its notes", whatIsSetWhenASongOpens);
});
