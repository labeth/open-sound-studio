// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The way of the input from the audio device to the answers, in pieces and with its frames. The sounds are made here;
// listen-proof/ measures the same way with recordings.
import { describe, expect, test } from "vitest";
import type { Heard } from "../src/audio/messages.ts";
import { Beats } from "../src/lib/practice/beats.ts";
import { hertz } from "../src/lib/practice/evidence.ts";
import { learnedFrom } from "../src/lib/practice/lean.ts";
import { type Ask, Listener, offsetOf, type Run, type Told } from "../src/lib/practice/listener.ts";
import { Signal } from "../src/lib/practice/signal.ts";
import type { Due } from "../src/lib/practice/song.ts";
import { slower } from "../src/lib/practice/spectrum.ts";
import type { Ear } from "../src/lib/practice/strum.ts";

const RATE = 48000;
const PIECE = 2400;
/** One string from `at` seconds on, at 48 kHz. */
// TRLC-LINKS: REQ-SND-919
function pluck(x: Float32Array, note: number, at: number): void {
  for (let k = 1; k <= 8; k++) {
    const w = (2 * Math.PI * hertz(note) * k) / RATE;
    const size = (0.1 * Math.abs(Math.sin(k * 0.63))) / k;
    for (let i = Math.round(at * RATE); i < x.length; i++) {
      const t = i - at * RATE;
      x[i] += size * Math.exp((-t / RATE) * (1.5 + 0.5 * k)) * Math.sin(w * t);
    }
  }
}
// TRLC-LINKS: REQ-SND-919
function played(seconds: number, ...notes: [at: number, note: number][]): Float32Array {
  const x = new Float32Array(seconds * RATE).map((_, i) => 1e-5 * Math.sin(i * i));
  for (const [at, note] of notes) pluck(x, note, at);
  return x;
}
/** The pieces that the engine sends, from a frame on. */
// TRLC-LINKS: REQ-SND-919
function pieces(x: Float32Array, frame: number): Extract<Heard, { m: "heard" }>[] {
  return Array.from({ length: Math.floor(x.length / PIECE) }, (_, i) => ({
    ...{ m: "heard" as const, frame: frame + i * PIECE, samples: x.slice(i * PIECE, (i + 1) * PIECE) },
  }));
}
const DEAF: Ear = () => [];
interface Heardsay {
  ask: Ask;
  x: Float32Array;
  before?: Heard[];
  ear?: Ear;
  lose?: number[];
}
const START = 96_000; // frames: the device has run for two seconds
/** All that the listener tells but the levels. */
// TRLC-LINKS: REQ-SND-919
function told({ ask, x, before = [], ear = DEAF, lose = [] }: Heardsay): Told[] {
  const all: Told[] = [];
  const listener = new Listener(ear, (t) => void (["level", "beat"].includes(t.m) || all.push(t)));
  listener.ask(ask);
  for (const h of before) listener.take(h);
  for (const [i, h] of pieces(x, START).entries()) if (!lose.includes(i)) listener.take(h);
  return all;
}
const backing = (seconds: number, beat: number, bpm = 60): Heard => ({
  ...{ m: "backing", frame: START + seconds * RATE, beat, bpm },
});

describe("the signal", () => {
  // TRLC-LINKS: REQ-SND-919
  function pieceByPieceIsTheSameAsAtOnce(): void {
    const x = played(3, [0.5, 57], [1.7, 45]);
    const whole = slower(x);
    for (const start of [0, 128, 4099]) {
      const s = new Signal();
      for (const p of pieces(x, start)) s.take(p.frame, p.samples);
      const from = 1;
      const cut = s.cut(start / RATE + from, start / RATE + from + 1)!;
      // At a frame that is no multiple of four the values stand up to two frames beside those of the whole.
      const shift = (Math.ceil(start / 4) * 4 - start) / 4;
      const like = (i: number) => whole[Math.round(from * 12000 + i + shift)];
      const worst = Math.max(...cut.map((v, i) => Math.abs(v - like(i))));
      expect(worst).toBeLessThan(start % 4 ? 0.02 : 1e-6);
    }
  }
  test("piece by piece it is the same as at once", pieceByPieceIsTheSameAsAtOnce);
  // TRLC-LINKS: REQ-SND-919
  function whatWasLostIsNotGuessed(): void {
    const s = new Signal();
    const [a, b, , d, ...more] = pieces(played(2, [0, 57]), 0);
    for (const p of [a, b, d, ...more]) s.take(p.frame, p.samples);
    expect(s.cut(0.01, 0.09)).toHaveLength(960);
    expect(s.cut(0.05, 0.12)).toBeNull(); // the third piece, from 0.1 to 0.15 s, is missing
    expect(s.cut(0.2, 1.9)).toHaveLength(20_400);
    expect(s.cut(1.5, 2.1)).toBeNull(); // has not come yet
    s.take(0, a.samples); // another count of frames
    expect(s.cut(0.01, 0.04)).toHaveLength(360);
    expect(s.cut(0.2, 0.3)).toBeNull();
  }
  test("a piece that was lost, or has not come, is not guessed", whatWasLostIsNotGuessed);
});

describe("the beats", () => {
  // TRLC-LINKS: REQ-SND-919
  function goOnOverTheTurnsOfTheBacking(): void {
    const b = new Beats(4, -4);
    expect(b.timeOf(0)).toBeNull();
    b.take({ m: "backing", frame: 48_000, beat: 0, bpm: 120 });
    expect([b.timeOf(-4), b.timeOf(0), b.beatAt(2)]).toEqual([1, 3, -2]);
    b.take({ m: "backing", frame: 144_000, beat: 0, bpm: 120 });
    expect(b.timeOf(2)).toBe(4);
    // The device jumped: beat 1 of the bar comes 0.1 s later than it would have.
    b.take({ m: "backing", frame: 172_800, beat: 1, bpm: 120 });
    expect(b.timeOf(1)).toBeCloseTo(3.6);
    expect(b.timeOf(4)).toBeCloseTo(5.1);
    b.take({ m: "backing", frame: 244_800, beat: 0, bpm: 120 });
    expect(b.timeOf(5)).toBeCloseTo(5.6);
  }
  test("go on over the turns of the backing, also when the device jumps", goOnOverTheTurnsOfTheBacking);
});

const single = (at: number, pitch: number): Due => ({ at, length: 1, notes: [{ pitch, string: 2, fret: 0 }] });
const RUN: Run = { dues: [], first: -4, round: 4, offset: 0, lean: 0, strictness: "normal", start: 0 };
describe("a run", () => {
  const dues = [single(0, 57), single(1, 59), single(2, 60)];
  const x = played(9, [4.1, 57], [5.2, 59], [6.1, 55]);
  // TRLC-LINKS: REQ-SND-919
  function eachNoteAtItsBeat(): void {
    // Everything comes 0.1 s after its beat, which is what this computer needs; the second one 0.1 s later still.
    const run = { ...RUN, dues, offset: 0.1 };
    const marks = told({ ask: { m: "run", run }, x, before: [backing(0, 0)] });
    const seen = marks.map((t) => t.m === "mark" && [t.mark.index, t.mark.verdict, t.mark.timing]);
    expect(seen).toEqual([
      [0, "right", "on time"],
      [1, "right", "late"],
      [2, "wrong", "on time"],
    ]);
  }
  test("each note is marked at its beat, less the way through the computer", eachNoteAtItsBeat);
  // TRLC-LINKS: REQ-SND-919
  function whatWasLostIsNotTheFaultOfThePlayer(): void {
    const run = { ...RUN, dues, offset: 0.1 };
    const lose = [Math.floor(5.25 / 0.05)];
    const marks = told({ ask: { m: "run", run }, x, before: [backing(0, 0)], lose });
    expect(marks.map((t) => t.m === "mark" && t.mark.verdict)).toEqual(["right", "unsure", "wrong"]);
    expect(marks.map((t) => t.m === "mark" && t.mark.lost)).toEqual([undefined, true, undefined]);
  }
  // TRLC-LINKS: REQ-SND-917, REQ-SND-919
  function theFirstStrokeIsNotLookedForInTheCountIn(): void {
    const spans: number[] = [];
    const ear: Ear = (_, { from, to }) => {
      spans.push(to - from);
      return [];
    };
    const notes = [40, 47, 52, 55].map((pitch, string) => ({ pitch, string, fret: 0 }));
    const stroke = { way: "down", muted: false, accent: false } as const;
    const run = { ...RUN, dues: [{ at: 0, length: 1, notes, stroke }] };
    told({ ask: { m: "run", run }, x, before: [backing(0, 0)], ear });
    expect(spans).toEqual([expect.closeTo(1)]);
  }
  test("the first stroke is not looked for in the count-in", theFirstStrokeIsNotLookedForInTheCountIn);
  test("a note in a gap of the signal is not sure", whatWasLostIsNotTheFaultOfThePlayer);
  // TRLC-LINKS: REQ-SND-919
  function anotherDeviceEndsIt(): void {
    for (const why of ["ended", "clock"] as const) {
      const all = told({ ask: { m: "run", run: { ...RUN, dues } }, x, before: [backing(0, 0), { m: why }] });
      expect(all).toEqual([{ m: "lost", why }]);
    }
  }
  test("ends when the input is taken away or the audio device is another one", anotherDeviceEndsIt);
});

describe("before a run", () => {
  // TRLC-LINKS: REQ-SND-918
  function eachOpenString(): void {
    for (const [string, open] of [40, 45, 50, 55, 59, 64].entries())
      for (const cents of [-60, -14, 0, 30]) {
        const all = told({ ask: { m: "tune" }, x: played(2, [0.5, open + cents / 100]) });
        const last = all.flatMap((t) => (t.m === "tuned" && t.tuned ? [t.tuned] : [])).at(-1)!;
        expect(last.string).toBe(string);
        expect(Math.abs(last.cents - cents)).toBeLessThan(3);
      }
    expect(told({ ask: { m: "tune" }, x: played(1) }).every((t) => t.m === "tuned" && !t.tuned)).toBe(true);
  }
  test("names the string that sounds and how far it is off", eachOpenString);
  // TRLC-LINKS: REQ-SND-920
  function eightClicks(): void {
    const late = [0.12, 0.11, 0.13, 0.12, 0.12, 0.14, 0.11, 0.12];
    const x = played(13, ...late.map((by, i): [number, number] => [5 + i + by, 57]));
    const [t] = told({ ask: { m: "clicks", clicks: 8 }, x, before: [backing(1, 0)] });
    expect(t.m === "offset" && t.offset).toBeCloseTo(0.12, 1);
    expect(Math.abs((t.m === "offset" && t.offset ? t.offset : 0) - 0.12)).toBeLessThan(0.008);
    const silent = told({ ask: { m: "clicks", clicks: 8 }, x: played(13), before: [backing(1, 0)] });
    expect(silent).toEqual([{ m: "offset", offset: null }]);
    expect(offsetOf([0.1, 0.2, -0.2, 0.3, 0, 0.1, -0.1, 0.25], 8)).toBeNull();
  }
  test("the delay comes from eight clicks that were played along, or not at all", eightClicks);
  // TRLC-LINKS: REQ-SND-921
  function whatTheGuitarAddsToEveryStrum(): void {
    const of = (...ways: number[]) => learnedFrom(ways.map((way) => ({ way }))).lean;
    expect(of(1, 1, -3, -3)).toBe(-1);
    expect(of(9, 9, -1, -1)).toBe(1);
    expect(of(0.5, 0.2, -0.5, 0.1)).toBeNull();
    // One of eight may stray; with two of them down and up overlap, however far apart their means are.
    expect(of(3, 3, 3, -3, -3, -3, -3, -3)).toBe(-0.75);
    expect(of(3, 3, 3, -3, 3, -3, -3, -3)).toBeNull();
    // Up first, or in turn as the page asked once: nothing is learned from it.
    expect([of(-3, -3, 3, 3), of(3, -3, 3, -3)]).toEqual([null, null]);
    const at = [0.6, 1.4, 2.2, 3];
    const ear: Ear = (_, { from }) => {
      calls++;
      const strum = { first: from, at: from, way: calls <= 2 ? 2 : -4, damped: -3, there: 5, level: -20 };
      return calls <= at.length ? [strum] : [];
    };
    let calls = 0;
    const all = told({ ask: { m: "strums", chord: [[57, 3]], count: 4 }, x: played(5), ear });
    expect(all.map((t) => t.m === "strums" && t.heard)).toEqual([1, 2, 3, 4]);
    expect(all.at(-1)).toMatchObject({ learned: { lean: -0.5 } });
  }
  test("the strumming step learns what this guitar adds to every strum", whatTheGuitarAddsToEveryStrum);
});
