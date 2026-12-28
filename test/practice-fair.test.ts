// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Nobody who played as written is told otherwise, wherever on the page: made performances, and with TOLD=FILE... the
// recordings of `TOLD=1 node listen-proof/patternruns.ts`.
import { readFileSync } from "node:fs";
import { h } from "preact";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { chordOf, repeated } from "../src/lib/practice/coach.ts";
import type { Told } from "../src/lib/practice/listener.ts";
import type { Mark } from "../src/lib/practice/mark.ts";
import type { HeardStroke } from "../src/lib/practice/rounds.ts";
import { type Due, type Song, TUNING } from "../src/lib/practice/song.ts";
import { drawn, withClass } from "./drawn.ts";

const engine = vi.hoisted(() => ({
  ...{
    openInput: vi.fn(),
    closeInput: vi.fn(),
    listen: vi.fn(),
    chain: vi.fn(),
    phrase: vi.fn(),
    stop: vi.fn(),
    setVolume: vi.fn(),
  },
  ...{ clock: { currentTime: 10, outputLatency: 0 }, onLevels: null, onError: null },
}));
vi.mock("../src/audio/engine.ts", () => ({ engine }));
vi.mock("preact/hooks", () => ({ useEffect: () => {}, useRef: () => ({ current: null }) }));
vi.mock("../src/state/listen.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { playing: signal(false), stop: () => {}, subject: signal(null), tempo: signal(120) };
});
let answer: (t: Told) => void = () => {};
class FakeWorker {
  onmessage: ((e: { data: Told }) => void) | null = null;
  // TRLC-LINKS: REQ-SND-919
  constructor() {
    answer = (data) => this.onmessage?.({ data });
  }
  // TRLC-LINKS: REQ-SND-919
  postMessage(): void {}
}
vi.stubGlobal("Worker", FakeWorker);
vi.stubGlobal("navigator", { mediaDevices: { enumerateDevices: async () => [] } });
const practice = await import("../src/state/practice.ts");
const hearing = await import("../src/state/hearing.ts");
const { Result } = await import("../src/pages/practice/result.tsx");
const { wrongSaid } = await import("./wrongsaid.ts");

type Answer = Extract<Told, { m: "mark" }>;
// TRLC-LINKS: REQ-SND-915
function open(id: string, from = 0): void {
  const entry = practice.ENTRIES.find((e) => e.id === `pattern-${id}`)!;
  practice.open(entry, entry.song.parts[0]);
  practice.bars.value = { from, to: 4 };
  practice.begin();
}
interface More {
  from?: number;
  /** The strings of a stroke that did not ring. */
  silent?: (d: Due) => number[];
  verdict?: Mark["verdict"];
}
const markOf = (index: number, wrong: number[], verdict: Mark["verdict"] = "wrong"): Mark => ({
  ...{ index, verdict: wrong.length ? verdict : "right", off: 0, timing: "on time", wrong, unsure: [] },
});
/** Plays the open pattern; what the listener says of each stroke may be changed, or null for one it did not hear. */
// TRLC-LINKS: REQ-SND-917, REQ-SND-919
function play(id: string, change: (s: HeardStroke, step: number) => HeardStroke | null, more: More = {}): void {
  open(id, more.from);
  practice.played.value!.dues.forEach((due, index) => {
    const { at, stroke } = due;
    const { way, muted, accent } = stroke!;
    const heard = { at, way, sure: way === "down" ? 4 : -4, muted, there: 5, level: accent ? -14 : -20 };
    const mark = markOf(index, more.silent?.(due) ?? [], more.verdict);
    answer({ m: "mark", mark, stroke: change(heard, (at * 2) % 8), others: [] });
  });
}
const doubts = () => practice.rounds.value!.marks.flat().filter((m) => m === "missing").length;

/** The notes on the page of the marks. */
const lines = () => withClass(drawn(h(Result, {})), "note-line").map((d) => d.text);

describe("the whole page", () => {
  // TRLC-LINKS: REQ-SND-999
  function gapsAreSaid(): void {
    play("campfire", (s) => s);
    expect(lines()).toEqual([]);
    open("campfire");
    practice.played.value!.dues.forEach((_, index) => {
      const mark: Mark = index < 2 ? { ...markOf(index, []), verdict: "unsure", lost: true } : markOf(index, []);
      answer({ m: "mark", mark, stroke: null, others: [] });
    });
    expect(lines()).toEqual([
      "Your sound had gaps at 2 of the marks, most likely because this computer was busy. Close other programs and play again.",
    ]);
  }
  test("says at how many marks the sound had a gap, and nothing without one", gapsAreSaid);
  beforeAll(async () => {
    await hearing.openInput({ device: undefined, channel: 0 });
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.1 });
  });
  // TRLC-LINKS: REQ-SND-904, REQ-SND-906, REQ-SND-917
  function onceIsHeldAgainstNobody(): void {
    play("campfire", (s) => s);
    expect([wrongSaid(), practice.advice.value!.title]).toEqual([[], "All strokes are there"]);
    play("campfire", (s) => (s.at === 6.5 ? null : s));
    expect([wrongSaid(), doubts()]).toEqual([[], 1]);
    expect(practice.result.value).toMatchObject({ points: 100, missed: 0, unsure: 1 });
    expect(practice.advice.value!.title).toBe("I heard nothing that keeps coming back wrong");
  }
  test("a stroke not heard once is held against the player nowhere", onceIsHeldAgainstNobody);
  // TRLC-LINKS: REQ-SND-904, REQ-SND-906, REQ-SND-917
  function aHabitIsToldEverywhere(): void {
    play("campfire", (s, step) => (step === 7 ? null : s));
    const places = ["the points", "a sign: missed", "an arrow: missing", "a step of the pattern", "the advice: hand"];
    const told = wrongSaid().map((s) => s.replace("while playing, ", ""));
    expect(told).toEqual(expect.arrayContaining(places));
  }
  test("a habit is told in all places", aHabitIsToldEverywhere);
  // TRLC-LINKS: REQ-SND-904, REQ-SND-917
  function aSilentBar(): void {
    play("campfire", (s) => (s.at >= 4 && s.at < 8 ? null : s));
    expect(practice.result.value).toMatchObject({ missed: 6, unsure: 0 });
    expect(practice.advice.value!.title).toBe("I heard nothing in round 2");
  }
  test("a bar without any sound was not played", aSilentBar);
  // TRLC-LINKS: REQ-SND-904, REQ-SND-906, REQ-SND-917
  function aStringOnceOrOften(): void {
    const silent = (rounds: number) => (due: Due) => (due.at % 4 === 2.5 && due.at < 4 * rounds ? [59] : []);
    for (const rounds of [1, 2]) {
      play("campfire", (s) => s, { silent: silent(rounds) });
      expect(wrongSaid()).toEqual([]);
      expect(practice.advice.value!.title).toBe("I heard nothing that keeps coming back wrong");
      const words = `I did not hear the B string on the "and" of 3, ${rounds} of 4 times.`;
      expect(practice.doubts.value).toContain(words);
    }
    play("campfire", (s) => s, { silent: silent(3) });
    expect(practice.result.value).toMatchObject({ wrong: 3, points: 88 });
    expect(wrongSaid()).toEqual(expect.arrayContaining(["a sign: wrong", "the points"]));
    // What was missed says nothing about its strings.
    play("campfire", (s) => s, { silent: silent(1), verdict: "missed" });
    expect(practice.doubts.value.join()).not.toContain("string");
  }
  test("a string is told when it fails in three of four rounds", aStringOnceOrOften);
  // TRLC-LINKS: REQ-SND-904, REQ-SND-906
  function aStringOfAChordByItself(): void {
    const { song } = practice.ENTRIES.find((e) => e.id === "change-g-c-d")!;
    const strikes = (n: number, wrong: number, name = "G") => {
      practice.open(practice.ENTRIES.find((e) => e.song === song)!, song.parts[0]);
      const { dues } = practice.played.value!;
      const all = dues.flatMap((d, i) => (chordOf(d) === name ? [i] : [])).slice(0, n);
      practice.marks.value = all.map((index, i) => markOf(index, i < wrong ? [59] : []));
      return [practice.result.value.wrong, practice.doubts.value.length];
    };
    expect(strikes(4, 2)).toEqual([0, 1]);
    expect(practice.doubts.value).toEqual(["I did not hear the B string in G, 2 of 4 times."]);
    expect(withClass(drawn(h(Result, {})), "doubts")).toHaveLength(1);
    expect(strikes(4, 3)).toEqual([3, 0]);
    expect(strikes(2, 2)).toEqual([0, 1]);
  }
  test("a chord by itself is counted by its strikes", aStringOfAChordByItself);
  // TRLC-LINKS: REQ-SND-906, REQ-SND-917
  function tooShortToJudge(): void {
    play("campfire", (s, step) => (step === 7 ? null : s), { from: 3 });
    expect(practice.result.value).toMatchObject({ points: 100, missed: 0 });
    const { title, exercise } = practice.advice.value!;
    expect(title).toBe("I judge strokes only when a part is repeated");
    expect(exercise).toEqual({ from: 0, to: 4, tempo: practice.tempo.value });
    // In a longer song they begin where the player was.
    expect(repeated({ from: 2, to: 3 }, 16)).toEqual({ from: 2, to: 6 });
    expect(repeated({ from: 2, to: 9 }, 16)).toEqual({ from: 2, to: 9 });
  }
  test("a bar played once is not judged, and four are offered", tooShortToJudge);
});

interface Case {
  hand: string;
  chord: [number, number][]; // pitch and string
  plan: { pattern: string; mistake: string };
  told: Answer[];
}
/** The page's exercise with the chord of the recording. */
// TRLC-LINKS: REQ-SND-912
function hears({ chord, plan, told }: Case): void {
  open(plan.pattern);
  const part = practice.chosen.value!.part;
  const notes = chord.map(([pitch, string]) => ({ pitch, string, fret: pitch - TUNING[string] }));
  const held = { ...part, dues: part.dues.map((d) => ({ ...d, notes })) };
  const { entry } = practice.chosen.value!;
  const song: Song = { ...entry.song, parts: [held] };
  practice.chosen.value = { entry: { ...entry, song }, part: held };
  told.forEach(answer);
}
// TRLC-LINKS: REQ-SND-912
function recorded(): void {
  const lines = process.env.TOLD!.split(" ").flatMap((f) => readFileSync(f, "utf8").split("\n"));
  const cases = lines.filter((l) => l.startsWith("TOLD\t")).map((l) => JSON.parse(l.slice(5)) as Case);
  const clean = cases.filter((c) => c.plan.mistake === "none");
  const found = clean.map((c) => {
    hears(c);
    return { c, said: wrongSaid(), title: practice.advice.value!.title };
  });
  const nothing = found.filter(({ said }) => !said.length).length;
  const places = new Map<string, number>();
  for (const s of found.flatMap(({ said }) => said)) places.set(s, (places.get(s) ?? 0) + 1);
  console.log(`nothing wrong said anywhere: ${nothing} of ${clean.length}`, places);
  for (const { c, said, title } of found) if (said.length) console.log(c.hand, c.plan.pattern, title, said.join("; "));
}
if (process.env.TOLD) test("the recordings", recorded);
