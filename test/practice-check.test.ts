// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The checker on strings that this file makes itself. How well it does on real guitars is measured by
// listen-proof/, with recordings that are not in the repository.
import { describe, expect, test } from "vitest";
import { complete, dice, type Recording, trials } from "../listen-proof/trials.ts";
import { attacks } from "../src/lib/practice/attack.ts";
import { check, together, verdictOf } from "../src/lib/practice/check.ts";
import { textOf } from "../src/lib/practice/chords.ts";
import { evidence, hertz, pieceAt } from "../src/lib/practice/evidence.ts";
import { chordHeard } from "../src/lib/practice/free.ts";
import { hear } from "../src/lib/practice/hear.ts";
import { RATE, slower } from "../src/lib/practice/spectrum.ts";

const G = [43, 47, 50, 55, 59, 67];
const C = [48, 52, 55, 60, 64];
const EM = [40, 47, 52, 55, 59, 64];
/** Adds a string that is struck at `at`: partials that fade, the high ones first. */
// TRLC-LINKS: REQ-SND-910
function pluck(x: Float32Array, note: number, at: number): void {
  const first = Math.round(at * RATE);
  for (let k = 1; k <= 14; k++) {
    const f = hertz(note) * k * Math.sqrt(1 + 6e-5 * k * k);
    if (f > 5000) break;
    // Struck at a fifth of its length, with a phase that differs from partial to partial.
    const size = (0.1 * Math.abs(Math.sin(k * 0.63))) / k;
    for (let i = first; i < x.length; i++) {
      const t = (i - first) / RATE;
      x[i] += size * Math.exp(-t * (0.8 + 0.4 * k)) * Math.sin(2 * Math.PI * f * t + k * k);
    }
  }
}
/** Strums at these times, 8 ms from string to string. */
// TRLC-LINKS: REQ-SND-910
function played(...strums: [number, number[]][]): Float32Array {
  const x = new Float32Array(3 * RATE).map((_, i) => 1e-5 * Math.sin(i * i));
  for (const [at, notes] of strums) notes.forEach((n, i) => pluck(x, n, at + 0.008 * i));
  return x;
}
// TRLC-LINKS: REQ-SND-910
function verdict(x: Float32Array, asked: number[], at = 1): string {
  return check(pieceAt(x, at), asked).verdict;
}

describe("expected notes", () => {
  // TRLC-LINKS: REQ-SND-910
  function chordsAreRight(): void {
    for (const chord of [G, C, EM]) expect(verdict(played([1, chord]), chord)).toBe("right");
    for (const note of [40, 52, 64, 76]) expect(verdict(played([1, [note]]), [note])).toBe("right");
  }
  test("chords and notes that were played are right", chordsAreRight);
  // TRLC-LINKS: REQ-SND-910
  function anotherNoteIsNotRight(): void {
    for (const note of [45, 57, 69])
      for (const off of [-1, 1]) expect(verdict(played([1, [note]]), [note + off])).not.toBe("right");
    expect(verdict(played([1, [57]]), [62])).toBe("wrong");
    // An octave lower lacks the odd partials. An octave higher has all of its own: only the partials between them speak
    // against it, which is not always enough (docs/practice-mode.md).
    const octaves = pieceAt(played([1, [57]]), 1);
    expect(check(octaves, [45]).verdict).not.toBe("right");
    expect(evidence(octaves, 69, [])).toBeLessThan(evidence(octaves, 57, []) - 0.9);
    // The limits are set so that hardly anything right is called wrong; what is wrong must not pass for right.
    expect(verdict(played([1, C]), G)).not.toBe("right");
    // C minor played, C major asked for.
    expect(verdict(played([1, C.map((n) => (n % 12 === 4 ? n - 1 : n))]), C)).not.toBe("right");
  }
  test("another note, another chord and minor for major do not pass", anotherNoteIsNotRight);
  // TRLC-LINKS: REQ-SND-910
  function theSilentStringIsNamed(): void {
    const { notes } = check(pieceAt(played([1, [48, 52, 55, 60]]), 1), [48, 52, 55, 60, 71]);
    expect(notes.filter((n) => n.verdict !== "right").map((n) => n.note)).toEqual([71]);
  }
  test("the note that is not there is named, the others are right", theSilentStringIsNamed);
  // TRLC-LINKS: REQ-SND-910
  function doubtIsNoError(): void {
    const limits = { no: 0.2, yes: 0.8 };
    expect([0.19, 0.2, 0.79, 0.8].map((c) => verdictOf(c, limits))).toEqual(["wrong", "unsure", "unsure", "right"]);
    const of = (...v: ("right" | "wrong" | "unsure")[]) => together(v.map((x) => ({ verdict: x })));
    expect([of("right", "unsure"), of("unsure", "wrong"), of("right", "right")]).toEqual(["unsure", "wrong", "right"]);
  }
  test("between the limits it is not sure, and one wrong note decides", doubtIsNoError);
});

describe("strikes", () => {
  const ASKED = { index: 7, before: 0, after: 2 };
  // TRLC-LINKS: REQ-SND-911
  function aStrumCountsOnce(): void {
    const found = attacks(played([1, G], [1.6, C]), 0.5, 2);
    expect(found).toHaveLength(2);
    expect(Math.abs(found[0] - 1)).toBeLessThan(0.012);
    expect(Math.abs(found[1] - 1.6)).toBeLessThan(0.012);
  }
  test("a strum counts once, at its first string", aStrumCountsOnce);
  // TRLC-LINKS: REQ-SND-911
  function lateAndEarly(): void {
    const x = played([1, G]);
    const at = (due: number) => hear(x, { ...ASKED, due, asked: G }, "normal");
    expect(at(1)).toMatchObject({ index: 7, verdict: "right", timing: "on time" });
    expect(at(0.92).timing).toBe("late");
    expect(at(1.08).timing).toBe("early");
    expect(Math.abs(at(0.92).off! - 80)).toBeLessThanOrEqual(12);
  }
  test("80 ms off is late or early, with the right notes", lateAndEarly);
  // TRLC-LINKS: REQ-SND-911
  function nothingWasStruck(): void {
    const due = { ...ASKED, due: 1.5, asked: G };
    expect(hear(played(), due, "normal")).toMatchObject({ verdict: "missed", off: null, timing: null });
    expect(hear(played([0.8, [57]]), { ...due, asked: [62] }, "normal").verdict).toBe("missed");
    // The same chord still rings: a soft strike may have been missed, so it does not count.
    expect(hear(played([0.8, G]), due, "normal").verdict).toBe("unsure");
  }
  test("nothing struck is missed, unless the same chord still rings", nothingWasStruck);
});

describe("without a song", () => {
  // TRLC-LINKS: REQ-SND-914
  function theChordGetsItsName(): void {
    const names = [G, C, EM].map((chord) => chordHeard(pieceAt(played([1, chord]), 1)));
    expect(names.map((n) => n && textOf(n))).toEqual(["G", "C", "Em"]);
    expect(chordHeard(pieceAt(played([1, [57]]), 1))).toBeNull();
  }
  test("the chord that sounds gets its name, one note gets none", theChordGetsItsName);
});

describe("the proof asks what it should", () => {
  const strike = (at: number, next: number, notes: [number, number][]) => ({
    ...{ at, next, last: 0.02, notes, ringing: [] },
  });
  const events = [
    strike(1, 2, [
      [48, 1],
      [52, 2],
      [55, 3],
    ]),
    strike(2, 3, [
      [50, 1],
      [54, 2],
      [57, 3],
    ]),
  ];
  const recording: Recording = { name: "a", kind: "test", use: "learn", channels: 6, events };
  // TRLC-LINKS: REQ-SND-912
  function rightFirstThenTheMistakes(): void {
    const all = trials(recording, 0, dice("a"));
    expect(all[0]).toEqual({ kind: "right", asked: [48, 52, 55], wrong: [], without: null });
    expect(all.map((t) => t.kind).slice(1)).toEqual([
      "one finger a fret off",
      "major for minor",
      "one string muted",
      "the other chord",
    ]);
    expect(all.find((t) => t.kind === "major for minor")!.asked).toEqual([48, 51, 55]);
    expect(all.find((t) => t.kind === "the other chord")!.wrong).toEqual([50, 54, 57]);
    // A muted string is taken away, everything else asks for a note that does not sound.
    for (const t of all.slice(1)) {
      const sounds = [48, 52, 55].filter((_, i) => i + 1 !== t.without);
      expect(t.wrong.every((n) => !sounds.includes(n) && t.asked.includes(n))).toBe(true);
    }
  }
  test("the right chord, and each mistake with the note that is not there", rightFirstThenTheMistakes);
  // TRLC-LINKS: REQ-SND-912
  function enoughSignal(): void {
    expect(complete(new Float32Array(RATE), events[0])).toBe(false);
    expect(complete(new Float32Array(2 * RATE), events[0])).toBe(true);
  }
  test("a strike at the very end is left out", enoughSignal);
  // TRLC-LINKS: REQ-SND-910
  function onlyWhatCanBeHeard(): void {
    const tone = (f: number) => Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * f * i) / 48000));
    const size = (x: Float32Array) => Math.max(...x.subarray(200, 1000).map(Math.abs));
    expect(size(slower(tone(1000)))).toBeGreaterThan(0.95);
    expect(size(slower(tone(9000)))).toBeLessThan(0.01);
  }
  test("every fourth sample, without what would fold back", onlyWhatCanBeHeard);
});
