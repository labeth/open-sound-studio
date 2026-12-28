// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Songs from files, also from files that are wrong; and what a run of the player's own leaves behind.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { NoteEvent } from "../src/audio/voices.ts";
import { songOfFile } from "../src/lib/practice/songfile.ts";

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/state/db.ts", () => ({
  persistent: { value: true },
  db: {
    get: async (_: string, key: string) => store.get(key),
    all: async () => [],
    put: async (_: string, key: string, v: unknown) => void store.set(key, structuredClone(v)),
    del: async () => {},
    onChange: () => {},
  },
}));
const { notices } = await import("../src/state/app.ts");
const midi = await import("../src/state/midi.ts");
const { openSongs, ownSongs, removeSong } = await import("../src/state/ownsongs.ts");
const practice = await import("../src/state/practice.ts");
const { progress, today } = await import("../src/state/progress.ts");
const { undo } = await import("../src/state/undo.ts");

const text = readFileSync(new URL("../src/songs/ode-to-joy.json", import.meta.url), "utf8");
type Fields = Record<string, unknown>;
/** The song with something changed, in it or in its first part. */
// TRLC-LINKS: REQ-SND-654
function changed(head: Fields, part: Fields = {}): string {
  const song = JSON.parse(text) as { parts: Fields[] };
  song.parts[0] = { ...song.parts[0], ...part };
  return JSON.stringify({ ...song, ...head });
}
const said = () => notices.value.at(-1)?.text;

describe("a song file", () => {
  // TRLC-LINKS: REQ-SND-654
  function isRead(): void {
    expect(songOfFile(text).title).toBe("Ode to Joy");
  }
  test("is read", isRead);
  // TRLC-LINKS: REQ-SND-654
  function isRefusedInWords(file: string, words: string | RegExp): void {
    expect(() => songOfFile(file)).toThrow(words);
  }
  test.each([
    ["", "This is not a song file of the studio."],
    ["[1]", "This is not a song file of the studio."],
    ["null", "This is not a song file of the studio."],
    ["{}", "This file has no parts to play."],
    [changed({ parts: [] }), "This file has no parts to play."],
    [changed({ parts: [7] }), "Part 1 is not a part of a song."],
    [changed({}, { instrument: "drum" }), 'Part 1 is neither for "guitar" nor for "keys".'],
    [changed({}, { instrument: "__proto__" }), 'Part 1 is neither for "guitar" nor for "keys".'],
    [changed({ tempo: 0 }), 'The song has no "tempo" that the studio can read.'],
    [changed({ tempo: 1e9 }), /"tempo"/],
    [changed({ beats: "4" }), /"beats"/],
    [changed({ title: { a: 1 } }), /"title"/],
    [changed({ title: "x".repeat(301) }), /"title"/],
    [changed({ sections: [["All", 0, 1e12]] }), /"sections"/],
    [changed({ fingers: [1] }), /"fingers"/],
    [changed({}, { events: [] }), 'The part "Both hands" has no notes.'],
    [changed({}, { events: [[0, 1]] }), /"events"/],
    [changed({}, { events: Array(20_001).fill([0, 1, "x3xxxx"]) }), /"events"/],
    [changed({}, { level: 6 }), 'Part 1 has no "level" that the studio can read.'],
  ])("that is wrong is refused in words, %#", isRefusedInWords);
});
describe("the player's own songs", () => {
  beforeEach(() => {
    ownSongs.value = [];
    store.clear();
  });
  // TRLC-LINKS: REQ-SND-654
  async function areListedKeptAndRemoved(): Promise<void> {
    practice.pickInstrument("keys");
    const good = new File([text], "ode.json");
    await openSongs([new File(["x"], "notes.json"), good]);
    expect(notices.value.map((n) => n.text)).toEqual(
      expect.arrayContaining(["notes.json: This is not a song file of the studio.", "Ode to Joy is in your songs."]),
    );
    expect(practice.offered.value[0].entry.group).toBe("own");
    expect(store.get("practice songs")).toEqual([{ id: ownSongs.value[0].id, text }]);
    removeSong(ownSongs.value[0].id);
    expect(store.get("practice songs")).toEqual([]);
    undo();
    expect(ownSongs.value.map((s) => s.song.title)).toEqual(["Ode to Joy"]);
  }
  test("are listed first, kept in the browser, and come back after a removal", areListedKeptAndRemoved);
  // TRLC-LINKS: REQ-SND-654
  async function onceInTheList(): Promise<void> {
    await openSongs([new File([text], "ode.json"), new File([text], "ode (1).json")]);
    expect(ownSongs.value).toHaveLength(1);
    expect(said()).toBe("Ode to Joy is in your songs.");
    undo();
    expect(ownSongs.value).toEqual([]);
  }
  test("are in the list once, though the file is opened twice", onceInTheList);
  // TRLC-LINKS: REQ-SND-654
  async function tooLarge(): Promise<void> {
    await openSongs([new File([" ".repeat(1_000_001)], "big.json")]);
    expect(said()).toBe("big.json: The file is too large for a song.");
    expect(ownSongs.value).toEqual([]);
  }
  test("may not be of any size", tooLarge);
});

describe("a run on a MIDI keyboard", () => {
  const sent: NoteEvent[] = [];
  let input: { name: string; onmidimessage?: (m: { data: Uint8Array; timeStamp: number }) => void };
  let access: { inputs: Map<string, typeof input>; onstatechange?: () => void };
  /** Presses a key at a beat of the song. */
  // TRLC-LINKS: REQ-SND-905
  function press(pitch: number, beat: number): void {
    const { started, from } = practice.clock;
    const timeStamp = started + ((beat - from) / practice.beatsPerSecond()) * 1000;
    input.onmidimessage!({ data: Uint8Array.of(0x90, pitch, 90), timeStamp });
  }
  const moment = (beat: number) =>
    practice.clock.started + ((beat - practice.clock.from) / practice.beatsPerSecond()) * 1000;
  // TRLC-LINKS: REQ-SND-905
  async function connected(): Promise<void> {
    sent.length = 0;
    store.clear();
    progress.value = {};
    input = { name: "Test keys" };
    access = { inputs: new Map([["1", input]]) };
    vi.stubGlobal("navigator", { requestMIDIAccess: async () => access });
    await midi.enableMidi();
    const entry = practice.ENTRIES.find((e) => e.id === "scale-c-major")!;
    practice.open(entry, entry.song.parts.find((p) => p.instrument === "keys")!);
    practice.come();
    practice.begin();
  }
  beforeEach(connected);
  // TRLC-LINKS: REQ-SND-653, REQ-SND-905
  function isMarkedByItsKeysAndKept(): void {
    const { dues } = practice.played.value!;
    press(30, -2); // in the count-in
    dues.forEach((d, i) => d.notes.forEach((n) => i !== 1 && press(n.pitch, d.at)));
    press(31, dues[3].at + 0.5);
    practice.advance(moment(dues[2].at + 0.9));
    expect(practice.marks.value.map((m) => m.verdict)).toEqual(["right", "missed", "right"]);
    practice.advance(moment(practice.bars.value.to * 4 + 0.1));
    expect(practice.stage.value).toBe("result");
    expect(practice.extraKeys.value).toBe(1);
    const points = practice.result.value.points!;
    expect(points).toBe(Math.round((100 * (dues.length - 1)) / dues.length));
    const { entry, part } = practice.chosen.value!;
    const kept = { [practice.pieceOf(entry, part)]: { day: today(), step: 0, points, best: points } };
    expect(progress.value).toEqual(kept);
    expect(store.get("practice progress")).toEqual(kept);
  }
  test("is marked by its keys, and its points are kept", isMarkedByItsKeysAndKept);
  /** Plays the bars that are chosen to their end, all keys or none. */
  // TRLC-LINKS: REQ-SND-907
  function round(well: boolean): void {
    const keys = practice.played.value!.dues.flatMap((d) => d.notes.map((n) => ({ pitch: n.pitch, at: d.at })));
    if (well) for (const k of keys) press(k.pitch, k.at);
    practice.advance(moment(practice.bars.value.to * 4 + 0.1));
  }
  const tempoNow = () => [practice.stage.value, practice.tempo.value];
  // TRLC-LINKS: REQ-SND-907
  function theCoachesBarsGoRound(): void {
    round(false);
    expect(practice.stage.value).toBe("result");
    practice.practise(practice.advice.value!);
    const { from, to } = practice.bars.value;
    const slow = practice.tempo.value;
    round(true);
    expect([...tempoNow(), practice.marks.value.length]).toEqual(["play", slow, 0]);
    round(true);
    expect(tempoNow()).toEqual(["play", slow + 5]);
    expect(practice.bars.value).toEqual({ from, to });
    // A bad round shows what went wrong; the second one makes it slower.
    round(false);
    expect(tempoNow()).toEqual(["result", slow + 5]);
    practice.begin();
    expect(tempoNow()).toEqual(["play", slow + 5]);
    round(false);
    practice.begin();
    expect(tempoNow()).toEqual(["play", slow - 5]);
    expect(said()).toBe(`Two rounds were hard. Now it goes slower, at ${slow - 5}%.`);
    // Other bars are not that exercise any more.
    practice.bars.value = { from: 0, to: 2 };
    practice.begin();
    round(true);
    expect(tempoNow()).toEqual(["result", slow - 5]);
  }
  test(
    "the bars of the coach go round, faster after two good rounds and slower after two bad ones",
    theCoachesBarsGoRound,
  );
  // TRLC-LINKS: REQ-SND-907
  function upToTheFullTempo(): void {
    round(false);
    practice.practise({ ...practice.advice.value!, exercise: { from: 0, to: 2, tempo: 100 } });
    round(true);
    expect(tempoNow()).toEqual(["play", 100]);
    round(true);
    expect(tempoNow()).toEqual(["result", 100]);
    practice.begin();
    round(true);
    expect(tempoNow()).toEqual(["play", 100]);
  }
  test("they end after two good rounds at the full tempo, and can be played again", upToTheFullTempo);
  // TRLC-LINKS: REQ-SND-907
  function aSongKeepsItsTempo(): void {
    const ode = practice.ENTRIES.find((e) => e.id === "ode-to-joy")!;
    practice.open(ode, ode.song.parts.find((p) => p.instrument === "keys")!);
    const { value: tempo } = practice.tempo;
    for (let n = 0; n < 3; n++) {
      practice.begin();
      round(false);
    }
    expect(tempoNow()).toEqual(["result", tempo]);
  }
  test("a song that is played whole keeps the tempo of the player", aSongKeepsItsTempo);
  // TRLC-LINKS: REQ-SND-905
  function goesOnFromTheBar(): void {
    const { dues } = practice.played.value!;
    for (const d of dues.slice(0, 6)) press(d.notes[0].pitch, d.at);
    practice.advance(moment(5.9));
    expect(practice.marks.value).toHaveLength(6);
    practice.clock.started = performance.now() - (moment(5.9) - practice.clock.started);
    practice.pause();
    practice.resumeRun();
    expect(practice.clock.from).toBe(0); // the bar before the second one counts in
    expect(practice.marks.value).toHaveLength(4);
    press(60, 2); // in the count-in
    practice.advance(moment(5.9));
    expect(practice.marks.value.map((m) => m.verdict).slice(3)).toEqual(["right", "missed", "missed"]);
    expect(practice.extraKeys.value).toBe(0);
  }
  test("goes on from the beginning of the bar, whose keys are played anew", goesOnFromTheBar);
  // TRLC-LINKS: REQ-SND-908
  function endsWhenTheKeyboardIsGone(): void {
    access.inputs.clear();
    access.onstatechange!();
    expect([practice.running.value, practice.stage.value]).toEqual([false, "ready"]);
    expect(said()).toBe("The MIDI keyboard was taken away. Connect it and start again.");
    practice.begin();
    expect(practice.player.value).toBe("nobody");
    practice.advance(moment(practice.bars.value.to * 4 + 0.1));
    expect(practice.stage.value).toBe("result");
    expect(progress.value).toEqual({});
  }
  test("ends when the keyboard is taken away, and an example is not kept", endsWhenTheKeyboardIsGone);
  // TRLC-LINKS: REQ-SND-653
  function partsAreNotKept(): void {
    practice.bars.value = { from: 0, to: 2 };
    practice.begin();
    practice.advance(moment(8.1));
    expect(practice.stage.value).toBe("result");
    expect(progress.value).toEqual({});
  }
  test("of some bars only is not kept as the piece", partsAreNotKept);
});
