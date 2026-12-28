// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The strumming hand on the page: patterns in the list, arrows, rounds that go on by themselves, and the one advice; and
// the audio input, with an engine and a listener that this test plays.
import { h } from "preact";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { phrase } from "../src/audio/phrases.ts";
import type { Told } from "../src/lib/practice/listener.ts";
import type { Mark } from "../src/lib/practice/mark.ts";
import { PATTERNS } from "../src/lib/practice/patterns.ts";
import type { HeardStroke } from "../src/lib/practice/rounds.ts";
import { Listening, Tuning } from "../src/pages/practice/listening.tsx";
import { Recorded, RecordOffer } from "../src/pages/practice/recording.tsx";
import { Result } from "../src/pages/practice/result.tsx";
import { Songs } from "../src/pages/practice/songs.tsx";
import { PatternSheet, plainOf } from "../src/pages/practice/strokes.tsx";
import { drawn, withClass } from "./drawn.ts";

const engine = vi.hoisted(() => ({
  ...{ openInput: vi.fn(), closeInput: vi.fn(), listen: vi.fn(), chain: vi.fn(), phrase: vi.fn(), stop: vi.fn() },
  ...{ clock: { currentTime: 10, outputLatency: 0.25 }, onLevels: null, onError: null },
}));
vi.mock("../src/audio/engine.ts", () => ({ engine }));
vi.mock("preact/hooks", () => ({ useEffect: () => {}, useRef: () => ({ current: null }) }));
vi.mock("../src/state/listen.ts", async () => {
  const { signal } = await import("@preact/signals");
  const playing = signal(false);
  const stop = () => {
    playing.value = false;
  };
  return { playing, stop, subject: signal(null), tempo: signal(120) };
});
/** What was asked of the listener, and the way to answer in its place. */
const asked: { m: string; tape?: boolean }[] = [];
let answer: (t: Told) => void = () => {};
class FakeWorker {
  onmessage: ((e: { data: Told }) => void) | null = null;
  // TRLC-LINKS: REQ-SND-919
  constructor() {
    answer = (data) => this.onmessage?.({ data });
  }
  // TRLC-LINKS: REQ-SND-919
  postMessage(m: { m: string }): void {
    asked.push(m);
  }
}
vi.stubGlobal("Worker", FakeWorker);
vi.stubGlobal("navigator", {
  mediaDevices: { enumerateDevices: async () => [{ kind: "audioinput", deviceId: "a", label: "" }] },
});
const practice = await import("../src/state/practice.ts");
const hearing = await import("../src/state/hearing.ts");
const taping = await import("../src/state/recording.ts");
const { source } = await import("../src/state/source.ts");
const { playing, tempo } = await import("../src/state/listen.ts");
const { notices } = await import("../src/state/app.ts");

const CAMPFIRE = PATTERNS.find((p) => p.id === "campfire")!;
// TRLC-LINKS: REQ-SND-915
function chooseThePattern(): void {
  const entry = practice.ENTRIES.find((e) => e.pattern === CAMPFIRE)!;
  practice.open(entry, entry.song.parts[0]);
}
const RIGHT = { verdict: "right", off: 0, timing: "on time" } as const;
/** Every stroke of the run is heard, some of them changed. */
// TRLC-LINKS: REQ-SND-917
function strummed(change: (s: HeardStroke, step: number) => HeardStroke | null = (s) => s): void {
  practice.marks.value = practice.played.value!.dues.map(
    (_, index): Mark => ({ ...RIGHT, index, wrong: [], unsure: [] }),
  );
  practice.strokes.value = practice.played.value!.dues.flatMap(({ at, stroke }) => {
    const { way, muted, accent } = stroke!;
    const heard = { at, way, sure: way === "down" ? 4 : -4, muted, there: 5, level: accent ? -14 : -20 };
    return change(heard, (at * 2) % 8) ?? [];
  });
}
const words = () => withClass(drawn(h(PatternSheet, {})), "outcome").map((d) => d.text);
const hints = () => withClass(drawn(h(Result, {})), "doubts")[0].text;

describe("a strumming pattern", () => {
  beforeEach(practice.leave);
  // TRLC-LINKS: REQ-SND-915
  function inTheListWithItsArrows(): void {
    practice.pickInstrument("guitar");
    const rows = withClass(drawn(h(Songs, {})), "patternrow");
    expect(rows).toHaveLength(PATTERNS.length);
    const campfire = rows[PATTERNS.indexOf(CAMPFIRE)];
    const arrows = withClass([campfire], "stroke").map((d) => d.props["data-way"]);
    expect(arrows).toEqual(["down", "down", "up", "up", "down", "up"]);
    expect(withClass([campfire], "rest")).toHaveLength(2);
    // The arrow is drawn pointing down, and turned round for an up.
    const turned = withClass([campfire], "stroke").map((d) => d.inside[0].props.transform !== undefined);
    expect(turned).toEqual([false, false, true, true, false, true]);
  }
  test("stands in the list with its arrows", inTheListWithItsArrows);
  // TRLC-LINKS: REQ-SND-917
  function eachStepAfterwards(): void {
    chooseThePattern();
    strummed();
    expect(words()).toEqual(["4 of 4", "", "4 of 4", "4 of 4", "", "4 of 4", "4 of 4", "4 of 4"]);
    expect(practice.patternAdvice.value).toMatchObject({ cause: "clean" });
    strummed((s, step) => (step === 5 ? null : step === 7 ? { ...s, way: "down", sure: 4 } : s));
    expect(words()[5]).toBe("0 of 4");
    expect(words()[7]).toBe("4 of 4");
    expect(hints()).toContain(
      'The stroke on the "and" of 4 may have sounded like a down stroke; the pattern has it up.',
    );
    // What cannot be told is neither for the player nor against him: the points stay, and the page says so.
    const points = practice.result.value!.points;
    strummed((s, step) => (step === 7 ? { ...s, way: null, sure: 0.3 } : s));
    expect(hints()).toContain('The stroke on the "and" of 4: down or up could not be told.');
    expect(practice.result.value!.points).toBe(points);
    expect(practice.patternAdvice.value).toMatchObject({
      ...{ cause: "clean", title: "All strokes are there", why: "4 rounds in a row." },
    });
  }
  test("says after the rounds what became of each step", eachStepAfterwards);
  // TRLC-LINKS: REQ-SND-917
  function oneStrokeSaysNoWay(): void {
    const all = ["right", "other way", "unsure", "missing", "damped", "not damped", undefined] as const;
    expect(all.map(plainOf)).toEqual([undefined, undefined, undefined, "missing", "damped", "not damped", undefined]);
  }
  test("a single stroke is not judged by its way while it is played", oneStrokeSaysNoWay);
  // TRLC-LINKS: REQ-SND-906, REQ-SND-917
  function theHandComesFirst(): void {
    chooseThePattern();
    strummed((s, step) => (step === 7 ? null : s));
    expect(practice.advice.value).toMatchObject({ cause: "hand", title: 'The up on the "and" of 4 is missing' });
    expect(practice.advice.value!.exercise.tempo).toBeLessThan(practice.tempo.value + 1);
    expect(withClass(drawn(h(Result, {})), "coach")[0].text).toContain("Let the hand go on like a pendulum");
  }
  test("the advice is about the hand, and slower", theHandComesFirst);
  // TRLC-LINKS: REQ-SND-907
  function goodRoundsGoOn(): void {
    chooseThePattern();
    const slow = practice.tempo.value;
    const round = () => {
      practice.running.value = true;
      strummed();
      practice.finish();
      return [practice.stage.value, practice.tempo.value];
    };
    practice.begin();
    expect(round()).toEqual(["play", slow]);
    expect(round()).toEqual(["play", slow + 5]);
    // The way is a hint and no fault: the round counts, and the next good one makes it faster.
    practice.running.value = true;
    strummed((s, step) => (step === 7 ? { ...s, way: "down", sure: 4 } : s));
    practice.finish();
    expect([practice.stage.value, practice.tempo.value]).toEqual(["play", slow + 5]);
    expect(round()).toEqual(["play", slow + 10]);
    // A stroke that is always missing stops the exercise to show it.
    practice.running.value = true;
    strummed((s, step) => (step === 7 ? null : s));
    practice.finish();
    expect(practice.stage.value).toBe("result");
  }
  test("goes on after a good round, and faster after two", goodRoundsGoOn);
  // TRLC-LINKS: REQ-SND-922
  function aSongWithAPickup(): void {
    const grace = practice.ENTRIES.find((e) => e.id === "amazing-grace")!;
    practice.open(grace, grace.song.parts.find((p) => p.id === "chords")!);
    practice.pattern.value = practice.patterns.value.find((p) => p.id === "waltz-ups")!;
    // The first chord comes with the second bar, so the first one has no stroke that could be missing.
    expect(practice.played.value!.dues[0].at).toBe(3);
    strummed();
    expect(practice.patternAdvice.value).toMatchObject({ title: "All strokes are there", why: "16 rounds in a row." });
    expect(words().filter(Boolean)).toEqual(Array(5).fill("16 of 16"));
    expect(practice.result.value.points).toBe(100);
    // A real fault is told at its place.
    const quiet = (at: number) => at % 3 === 1;
    strummed();
    practice.strokes.value = practice.strokes.value.filter((s) => !quiet(s.at));
    expect(practice.advice.value!.title).toBe("The down on 2 is missing");
    // From a later bar on, and when a whole bar is left out.
    practice.bars.value = { from: 4, to: 8 };
    strummed();
    practice.strokes.value = practice.strokes.value
      .map((s) => ({ ...s, at: s.at - 12 }))
      .filter((s) => s.at < 3 || s.at >= 6);
    expect(practice.advice.value!.title).toBe("I heard nothing in round 2");
  }
  test("a song with a pickup is judged from its first stroke on", aSongWithAPickup);
  // TRLC-LINKS: REQ-SND-916
  function aSongWithIt(): void {
    const song = practice.ENTRIES.find((e) => e.id === "change-g-c-d")!;
    practice.open(song, song.song.parts.find((p) => p.id === "chords")!);
    expect(practice.patterns.value).toContain(CAMPFIRE);
    practice.pattern.value = CAMPFIRE;
    expect(practice.played.value!.dues).toHaveLength(6 * song.song.bars);
    expect(practice.played.value!.dues[1].stroke).toMatchObject({ way: "down" });
  }
  test("any song with chords and as many beats can be played with it", aSongWithIt);
});

const INPUT = { device: undefined, channel: 0 };
const said = () => notices.value.map((n) => n.text);
/** Which of the buttons that begin to listen for something cannot be pressed. */
const begins = () =>
  withClass(drawn(h(Listening, {})), "btn")
    .filter((d) => /^(Play along with|Strum E minor)/.test(d.text))
    .map((d) => d.props.disabled);
describe("the audio input", () => {
  beforeEach(async () => {
    engine.openInput.mockReset();
    asked.length = 0;
    practice.leave();
    await hearing.openInput(INPUT);
  });
  afterEach(hearing.closeInput);
  // TRLC-LINKS: REQ-SND-918, REQ-SND-919
  function opensWithTheTuning(): void {
    const words = drawn(h(Listening, {})).map((d) => d.text);
    expect(words.join()).toContain("It never plays your guitar back, and nothing of it is sent.");
    expect(words.join()).toContain("It is recorded only when you press the button for that.");
    expect(engine.openInput).toHaveBeenCalledWith(undefined, 0);
    expect(hearing.inputs.value).toEqual([{ id: "a", name: "Input 1" }]);
    expect([hearing.doing.value, asked.at(-1)!.m]).toEqual(["tuning", "tune"]);
    answer({ m: "tuned", tuned: { string: 1, cents: -20 } });
    answer({ m: "tuned", tuned: { string: 2, cents: 3 } });
    answer({ m: "tuned", tuned: { string: 3, cents: 12 } });
    const rows = withClass(drawn(h(Tuning, {})), "tuning")[0].inside.map((d) => d.text);
    expect(rows).toEqual(["EPlay it", "AToo low", "DIn tune", "GToo high", "BPlay it", "ePlay it"]);
  }
  test("opens with the tuning, string by string", opensWithTheTuning);
  // TRLC-LINKS: REQ-SND-919, REQ-SND-920
  function theDelayBelongsToTheInput(): void {
    expect(hearing.ready.value).toBe(false);
    hearing.measureDelay();
    expect([hearing.doing.value, asked.at(-1)]).toEqual(["clicks", { m: "clicks", clicks: 8 }]);
    expect(engine.phrase).toHaveBeenCalled();
    answer({ m: "offset", offset: null });
    expect(said()).toContain("The notes did not come with the clicks. Play one string on each click, and try again.");
    expect(hearing.ready.value).toBe(false);
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.12 });
    expect(hearing.ready.value).toBe(true);
    expect(
      drawn(h(Listening, {}))
        .map((d) => d.text)
        .join(),
    ).toContain("120 ms from click to string");
  }
  test("without the delay it is not ready, and the delay is kept with the input", theDelayBelongsToTheInput);
  // TRLC-LINKS: REQ-SND-921
  function theStrummingStep(): void {
    hearing.learnGuitar([[40, 0]]);
    answer({ m: "strums", heard: 3, learned: null });
    expect([hearing.strumsHeard.value, hearing.doing.value]).toEqual([3, "strums"]);
    const page = () =>
      drawn(h(Listening, {}))
        .map((d) => d.text)
        .join();
    expect(page()).toContain("Now down: 3 of 4 heard.");
    answer({ m: "strums", heard: 5, learned: null });
    expect(page()).toContain("Now up: 1 of 4 heard.");
    answer({ m: "strums", heard: 8, learned: { lean: null } });
    const text = "Down and up sound much alike here, so I leave them out. All else is marked as usual: just play.";
    expect(notices.value.at(-1)).toMatchObject({ tone: "info", text });
    expect(page()).toContain("Down and up are left out, all else is marked");
    // A later warm-up may still learn it.
    hearing.learnGuitar([[40, 0]]);
    answer({ m: "strums", heard: 8, learned: { lean: -0.4 } });
    expect([hearing.setup.value.lean, hearing.doing.value]).toEqual([-0.4, "nothing"]);
    expect(page()).toContain("This guitar is known");
  }
  test("the strumming step counts, and says what it found", theStrummingStep);
  /** Four rounds of the pattern as the listener tells them, every stroke of them down. */
  // TRLC-LINKS: REQ-SND-921
  function fourRoundsDown(): void {
    practice.begin();
    for (const [index, { at }] of practice.played.value!.dues.entries()) {
      const stroke: HeardStroke = { at, way: "down", sure: 4, muted: false, there: 5, level: -20 };
      answer({ m: "mark", mark: { ...RIGHT, index, wrong: [], unsure: [] }, stroke, others: [] });
    }
    practice.pause(); // a good round would be followed by the next one
  }
  // TRLC-LINKS: REQ-SND-921
  function goesOnWithoutTheWays(): void {
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.1 });
    hearing.learnGuitar([[40, 0]]);
    answer({ m: "strums", heard: 8, learned: { lean: null } });
    // Nothing is asked for again: the next press of Start plays.
    expect(hearing.ready.value).toBe(true);
    chooseThePattern();
    fourRoundsDown();
    expect(asked.some((a) => a.m === "run")).toBe(true);
    expect(practice.strokes.value.every((s) => s.way === null)).toBe(true);
    expect(practice.result.value.points).toBe(100);
    expect(hints()).toContain("Down and up: left out");
    expect(hints()).not.toMatch(/may have sounded|could not be told|sometimes/);
    // The same strokes on a guitar whose ways are known.
    hearing.learnGuitar([[40, 0]]);
    answer({ m: "strums", heard: 8, learned: { lean: 0.2 } });
    fourRoundsDown();
    expect(hints()).toContain("may have sounded like a down stroke; the pattern has it up.");
  }
  test("a guitar whose ways are alike is practised at once, without them", goesOnWithoutTheWays);
  const RECORDING = { samples: new Int16Array(480_000).fill(900), asked: [], missing: [] };
  const textOf = (page: typeof Recorded) =>
    drawn(h(page, {}))
      .map((d) => d.text)
      .join();
  /** Ready to play the pattern with a guitar that is heard. */
  // TRLC-LINKS: REQ-SND-974
  function readyToPlay(): void {
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.1 });
    chooseThePattern();
  }
  // TRLC-LINKS: REQ-SND-909, REQ-SND-974, REQ-SND-975
  function recordedByTheButtonOnly(): void {
    readyToPlay();
    practice.pattern.value = null;
    expect(textOf(RecordOffer)).toBe("");
    chooseThePattern();
    // What is recorded and what the file holds stands above the button.
    const offer = textOf(RecordOffer);
    for (const words of ["what is said in the room", "It holds no name, date or song title. Nothing is sent."])
      expect(offer.indexOf(words)).toBeGreaterThan(0);
    expect(offer.indexOf("The file holds")).toBeLessThan(offer.indexOf("Start and record"));
    practice.begin();
    expect([asked.at(-1)!.tape, taping.recording.value]).toEqual([false, false]);
    practice.beginRecorded();
    expect([asked.at(-1)!.tape, taping.recording.value]).toEqual([true, true]);
    // A good run would be followed by the next one; here the recording is shown.
    for (const [index] of practice.played.value!.dues.entries())
      answer({ m: "mark", mark: { ...RIGHT, index, wrong: [], unsure: [] }, stroke: null, others: [] });
    strummed();
    practice.finish();
    expect([asked.at(-1)!.m, taping.recording.value]).toEqual(["rest", false]);
    answer({ m: "taped", recording: RECORDING });
    expect(practice.stage.value).toBe("result");
    expect(textOf(Recorded)).toContain("Your recording, 10 seconds");
    expect(textOf(Recorded)).toContain("is gone when you play again or leave, unless you save it.");
    taping.throwAway();
    expect(textOf(Recorded)).toBe("");
  }
  test("is recorded by its button only, and drawn afterwards", recordedByTheButtonOnly);
  // TRLC-LINKS: REQ-SND-974, REQ-SND-975
  function theEndOfARecording(): void {
    readyToPlay();
    practice.beginRecorded();
    practice.pause();
    answer({ m: "taped", recording: RECORDING });
    expect([taping.recording.value, taping.recorded.value?.recording]).toEqual([false, RECORDING]);
    // It goes on without a recording, and what there is stays.
    practice.resumeRun();
    expect([asked.at(-1)!.tape, taping.recorded.value?.recording]).toEqual([false, RECORDING]);
    practice.begin();
    expect(taping.recorded.value).toBeNull();
    practice.beginRecorded();
    practice.pause();
    answer({ m: "taped", recording: null });
    expect([said().at(-1), taping.recorded.value]).toEqual(["No sound came, so there is no recording.", null]);
    // One that comes after the player has gone belongs to nobody.
    practice.beginRecorded();
    practice.leave();
    answer({ m: "taped", recording: RECORDING });
    expect(taping.recorded.value).toBeNull();
  }
  test("ends with a pause, and is gone when the player goes on", theEndOfARecording);
  // TRLC-LINKS: REQ-SND-902
  function changeStopsTheRun(): void {
    readyToPlay();
    practice.beginRecorded();
    practice.change();
    expect([practice.running.value, asked.at(-1)!.m, playing.value]).toEqual([false, "rest", false]);
    expect([practice.stage.value, taping.taped.value]).toEqual(["ready", false]);
  }
  test("a run is over when the player changes the settings", changeStopsTheRun);
  // TRLC-LINKS: REQ-SND-919
  function aRunThatIsHeard(): void {
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.1 });
    chooseThePattern();
    practice.begin();
    expect(asked.at(-1)).toMatchObject({ m: "run", run: { offset: 0.1, first: -4, round: 4, start: 0 } });
    // The simulated player is quiet, and the beat is that of the device as it is heard.
    practice.advance(performance.now() + 9000);
    expect(practice.marks.value).toHaveLength(0);
    answer({ m: "beat", time: 9.25, beat: 2, speed: 1 });
    expect(practice.position(performance.now())).toBeCloseTo(2 + 0.5 * practice.beatsPerSecond(), 1);
    const mark: Mark = { ...RIGHT, index: 0, wrong: [], unsure: [] };
    const stroke: HeardStroke = { at: 0, way: "up", sure: -4, muted: false, there: 5, level: -20 };
    answer({ m: "mark", mark, stroke, others: [{ ...stroke, at: 0.5 }] });
    expect(practice.marks.value).toEqual([{ ...mark, stroke: "other way" }]);
    expect(practice.strokes.value.map((s) => s.at)).toEqual([0, 0.5]);
    // A stroke whose sound was lost is not one that the player left out.
    const gone: Mark = { ...mark, index: 1, verdict: "unsure", lost: true };
    answer({ m: "mark", mark: gone, stroke: null, others: [] });
    expect(practice.marks.value.at(-1)).toEqual({ ...gone, stroke: "unsure" });
  }
  test("in a run the marks and the beat come from the listener", aRunThatIsHeard);
  // TRLC-LINKS: REQ-SND-711, REQ-SND-909, REQ-SND-919
  function theOtherPagesAreAsBefore(): void {
    tempo.value = 97;
    source.value = "arp";
    hearing.measureDelay();
    expect(tempo.value).toBe(80);
    answer({ m: "offset", offset: 0.1 });
    chooseThePattern();
    practice.begin();
    expect([playing.value, tempo.value]).toEqual([true, 55]);
    practice.goAway();
    expect([playing.value, tempo.value, practice.stage.value]).toEqual([false, 97, "ready"]);
    expect(engine.phrase).toHaveBeenLastCalledWith(phrase("arp"));
    expect([hearing.input.value, engine.closeInput]).toEqual([null, expect.toSatisfy((f) => f.mock.calls.length > 0)]);
  }
  test(
    "leaving the page stops the clicks and the input, and leaves tempo and source as before",
    theOtherPagesAreAsBefore,
  );
  // TRLC-LINKS: REQ-SND-919
  function whatIsTakenAway(): void {
    hearing.measureDelay();
    answer({ m: "offset", offset: 0.1 });
    chooseThePattern();
    practice.begin();
    answer({ m: "lost", why: "clock" });
    expect(said()).toContain("The sound of this computer started anew. Play along with the clicks once more.");
    expect(hearing.ready.value).toBe(false);
    answer({ m: "lost", why: "ended" });
    expect(said()).toContain("The audio input was taken away. Connect it and choose it again.");
    expect(hearing.input.value).toBeNull();
  }
  test("says when the device is another one, or the input is taken away", whatIsTakenAway);
  // TRLC-LINKS: REQ-SND-919, REQ-SND-920
  async function changesInOneStep(): Promise<void> {
    let list = (_: never[]) => {};
    const asks = vi.spyOn(navigator.mediaDevices, "enumerateDevices").mockReturnValue(new Promise((r) => (list = r)));
    const opened = hearing.openInput({ ...INPUT, channel: 1 });
    await vi.waitFor(() => expect(asks).toHaveBeenCalled());
    expect([hearing.input.value!.channel, begins()]).toEqual([0, [true, true]]);
    list([]);
    await vi.waitFor(() => expect(hearing.input.value!.channel).toBe(1));
    hearing.measureDelay();
    await opened;
    expect([hearing.doing.value, asked.at(-1)!.m]).toEqual(["clicks", "clicks"]);
    asks.mockRestore();
  }
  test("shows another channel when it can be used, and does not stop the clicks that follow", changesInOneStep);
  // TRLC-LINKS: REQ-SND-919
  async function notAllowed(): Promise<void> {
    hearing.closeInput();
    engine.openInput.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    await hearing.openInput(INPUT);
    expect(said().join()).toContain("The browser did not allow the audio input. Allow the microphone for this page.");
    expect(hearing.input.value).toBeNull();
  }
  test("says when the browser does not allow it", notAllowed);
});
