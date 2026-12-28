// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
import { describe, expect, test } from "vitest";
import { nameOfNotes, textOf } from "../src/lib/practice/chords.ts";
import { easier, fretsOf, namedChords, type Part, pitchOf, readSong, type SongFile } from "../src/lib/practice/song.ts";
import { ENTRIES } from "../src/state/practice.ts";

const FILE: SongFile = {
  ...{
    format: 1,
    title: "T",
    origin: "O",
    arrangement: "A",
    license: "GPL-3.0-or-later",
    key: "C",
    tempo: 60,
    beats: 4,
  },
  ...{ sections: [["All", 0, 2]], fingers: {} },
  parts: [
    {
      ...{ id: "keys", name: "Keys", level: 1, instrument: "keys" },
      events: [
        [0, 2, "L51", "C3+G3"],
        [0, 1, "R3", "E4"],
        [4, 4, "L51", "D3+A3"],
        [4, 1.5, "R4", "F4"],
        [5.5, 0.5, "R3", "E4"],
      ],
    },
  ],
};
const withEvents = (events: unknown): SongFile => ({ ...FILE, parts: [{ ...FILE.parts[0], events }] }) as SongFile;
const part = (id: string, which: string): Part =>
  ENTRIES.find((e) => e.id === id)!.song.parts.find((p) => p.id === which)!;

describe("song files", () => {
  // TRLC-LINKS: REQ-SND-900
  function aFretForEachStringAlsoAboveTheNinth(): void {
    expect(fretsOf("x32010")).toEqual([null, 3, 2, 0, 1, 0]);
    expect(fretsOf("x-10-12-12-x-x")).toEqual([null, 10, 12, 12, null, null]);
    expect(() => fretsOf("x3201")).toThrow('"x3201" does not give a fret or an x for each of the six strings.');
    expect(() => fretsOf("x32?10")).toThrow("six strings");
  }
  test("a fret for each string, also above the ninth", aFretForEachStringAlsoAboveTheNinth);
  // TRLC-LINKS: REQ-SND-900
  function namesOfKeys(): void {
    expect(["C4", "A4", "F#3", "Bb2"].map(pitchOf)).toEqual([60, 69, 54, 46]);
    expect(() => pitchOf("H4")).toThrow('"H4" is not the name of a key, such as C4 or F#3.');
  }
  test("names of keys", namesOfKeys);
  // TRLC-LINKS: REQ-SND-900
  function bothHandsAtOneBeatAreDueTogetherWith(): void {
    const [first] = readSong(FILE).parts[0].dues;
    expect(first).toEqual({
      ...{ at: 0, length: 2 },
      notes: [
        { pitch: 48, hand: "L", finger: 5 },
        { pitch: 55, hand: "L", finger: 1 },
        { pitch: 64, hand: "R", finger: 3 },
      ],
    });
  }
  test("both hands at one beat are due together, with hand and finger", bothHandsAtOneBeatAreDueTogetherWith);
  // TRLC-LINKS: REQ-SND-900
  function theLongestNoteSaysHowLong(): void {
    const { dues } = readSong(
      withEvents([
        [0, 1, "R1", "C4"],
        [0, 3, "L1", "C3"],
        [0, 2, "R3", "E4"],
      ]),
    ).parts[0];
    expect(dues.map((d) => [d.at, d.length, d.notes.length])).toEqual([[0, 3, 3]]);
  }
  test("of notes at one beat the longest says how long", theLongestNoteSaysHowLong);
  // TRLC-LINKS: REQ-SND-900
  function aBrokenFileIsRefused(_: string, file: unknown, reason: string): void {
    expect(() => readSong(file as SongFile)).toThrow(reason);
  }
  test.each([
    ["another format", { ...FILE, format: 2 }, "This song was written for another version of the studio."],
    ["no tempo", { ...FILE, tempo: 0 }, "The song has no tempo or no number of beats in a bar."],
    ["an empty part", withEvents([]), `" has no notes.`],
    ["a note without length", withEvents([[0, 0, "R1", "C4"]]), `" has no place or no length.`],
    ["a note without a hand", withEvents([[0, 1, "1", "C4"]]), `" does not begin with L or R for the hand.`],
  ])("%s is refused with the reason", aBrokenFileIsRefused);
  // TRLC-LINKS: REQ-SND-901
  function theSongsOfTheStudioSayWhereTheyCome(): void {
    expect(ENTRIES.filter((e) => e.group !== "patterns")).toHaveLength(4);
    for (const { group, song } of ENTRIES.filter((e) => e.group !== "patterns")) {
      expect(song.origin).toMatch(group === "songs" ? /1[678]\d\d/ : /Exercise/);
      expect(song.sections[0].from).toBe(0);
      expect(song.sections.at(-1)!.to).toBe(song.bars);
    }
  }
  test(
    "the songs of the studio say where they come from, under a licence of their own",
    theSongsOfTheStudioSayWhereTheyCome,
  );
  // TRLC-LINKS: REQ-SND-901
  function theTwoTunesBeginAsEverybodyKnowsThemAt(): void {
    const steps = (p: Part, n: number) => p.dues.slice(0, n).map((d) => d.notes.at(-1)!.pitch);
    expect(steps(part("ode-to-joy", "tune"), 8)).toEqual([64, 64, 65, 67, 67, 65, 64, 62]);
    expect(steps(part("amazing-grace", "tune"), 7)).toEqual([50, 55, 59, 55, 59, 57, 55]);
  }
  test(
    "the two tunes begin as everybody knows them, at every beat of the tune",
    theTwoTunesBeginAsEverybodyKnowsThemAt,
  );
  // TRLC-LINKS: REQ-SND-901
  function everyShapeInTheChordPartIsTheChord(): void {
    const { song } = ENTRIES.find((e) => e.id === "amazing-grace")!;
    for (const d of part("amazing-grace", "chords").dues) {
      const above = song.chords.findLast((c) => c.at <= d.at)!.name;
      expect(textOf(nameOfNotes(d.notes.map((n) => n.pitch))!)).toBe(above);
    }
  }
  test("every shape in the chord part is the chord that stands above it", everyShapeInTheChordPartIsTheChord);
});

describe("names of chords", () => {
  // TRLC-LINKS: REQ-SND-913
  function hasTheName(name: string, notes: number[]): void {
    expect(textOf(nameOfNotes(notes)!)).toBe(name);
  }
  test.each([
    ["C", [48, 52, 55, 60, 64]],
    ["Am", [45, 52, 57, 60, 64]],
    ["G7", [43, 47, 50, 55, 59, 65]],
    ["E5", [40, 47, 52]],
    ["D/F♯", [42, 45, 50, 57, 62]],
    ["Dm7", [50, 57, 60, 65]],
    ["Cmaj7", [48, 52, 55, 59, 64]],
    ["Asus4", [45, 52, 57, 62, 64]],
  ])("%s", hasTheName);
  // TRLC-LINKS: REQ-SND-913
  function oneNoteOrNotesSideBySideHaveNo(): void {
    expect(nameOfNotes([60])).toBeNull();
    expect(nameOfNotes([60, 61, 62, 63])).toBeNull();
  }
  test("one note, or notes side by side, have no name", oneNoteOrNotesSideBySideHaveNo);
  // TRLC-LINKS: REQ-SND-913
  function aSongWithoutNamesGetsThemFromItsNotes(): void {
    expect(readSong(FILE).chords).toEqual([
      { at: 0, name: "C" },
      { at: 4, name: "Dm" },
    ]);
    const { song } = ENTRIES.find((e) => e.id === "change-g-c-d")!;
    expect(namedChords(song.parts[0].dues, song.beats, song.bars)).toEqual(song.chords);
  }
  test("a song without names gets them from its notes, once for each change", aSongWithoutNamesGetsThemFromItsNotes);
  // TRLC-LINKS: REQ-SND-913
  function aChordThatIsHeldNamesTheNextBarToo(): void {
    const held = { at: 0, length: 8, notes: [48, 52, 55].map((pitch) => ({ pitch })) };
    const above = { at: 4, length: 4, notes: [{ pitch: 57 }] };
    // C with an A above it is Am7 over C; without the held notes the second bar would have no name.
    expect(namedChords([held, above], 4, 2).map((c) => c.at)).toEqual([0, 4]);
    expect(namedChords([{ ...held, length: 4 }, above], 4, 2).map((c) => c.at)).toEqual([0]);
  }
  test("a chord that is held counts in the next bar too", aChordThatIsHeldNamesTheNextBarToo);
});

describe("easier versions", () => {
  // TRLC-LINKS: REQ-SND-903
  function onlyTheFirstBeatOnlyWholeBeatsOrEverything(): void {
    const { dues } = part("amazing-grace", "tune");
    const at = (how: "beats" | "strums" | "full") => easier(dues, how, 3).map((d) => d.at);
    expect(at("beats").every((b) => b % 3 === 0)).toBe(true);
    expect(at("strums")).toEqual(dues.map((d) => d.at).filter((b) => Number.isInteger(b)));
    expect(at("full")).toEqual(dues.map((d) => d.at));
    expect(at("beats").length).toBeLessThan(at("strums").length);
  }
  test("only the first beat, only whole beats, or everything", onlyTheFirstBeatOnlyWholeBeatsOrEverything);
  // TRLC-LINKS: REQ-SND-903
  function aNoteThatStaysIsHeldUntilTheNext(): void {
    expect(easier(part("amazing-grace", "chords").dues, "beats", 3)[0]).toMatchObject({ at: 3, length: 3 });
  }
  test("a note that stays is held until the next one", aNoteThatStaysIsHeldUntilTheNext);
});
