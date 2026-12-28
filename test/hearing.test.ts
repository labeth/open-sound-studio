// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The input as it came, and where the backing is: each at the frame of the audio device where it was.
import { describe, expect, test } from "vitest";
import { Backing, HEARD, RawInput } from "../src/audio/hearing.ts";
import { BLOCK } from "../src/audio/instance.ts";
import type { FromEngine, Heard, Phrase } from "../src/audio/messages.ts";
import { Player } from "../src/audio/player.ts";
import { stereo } from "../src/audio/voices.ts";

const QUANTUM = 128;
type Piece = Extract<Heard, { m: "heard" }>;
/** Two channels in which each sample tells its frame, and what the listener is told of them. */
// TRLC-LINKS: REQ-SND-790
function hearing(channel: number | null): {
  raw: RawInput;
  told: Piece[];
  run: (from: number, quanta: number) => void;
} {
  const told: Piece[] = [];
  const raw = new RawInput((m: FromEngine) => told.push(structuredClone(m) as Piece)); // (as a port does)
  raw.open(channel);
  const run = (from: number, quanta: number) => {
    for (let q = 0; q < quanta; q++) {
      const at = from + q * QUANTUM;
      const left = Float32Array.from({ length: QUANTUM }, (_, i) => at + i);
      raw.take(at, [left, left.map((v) => -v)]);
    }
  };
  return { raw, told, run };
}
/** The piece that begins at this frame. */
const piece = (frame: number, sign = 1): Piece => ({
  m: "heard",
  frame,
  samples: Float32Array.from({ length: HEARD }, (_, i) => sign * (frame + i)),
});
describe("the raw input", () => {
  // TRLC-LINKS: REQ-SND-790
  function inPieces(): void {
    const { told, run } = hearing(0);
    run(1280, 60); // 7680 samples
    expect(told).toEqual([0, 1, 2].map((k) => piece(1280 + k * HEARD)));
  }
  test("is told in pieces that follow each other, each with its frame", inPieces);

  // TRLC-LINKS: REQ-SND-790
  function secondChannel(): void {
    const { raw, told, run } = hearing(1);
    run(0, 19);
    expect(told).toEqual([piece(0, -1)]);
    raw.open(2);
    run(19 * QUANTUM, 19);
    raw.open(null);
    run(38 * QUANTUM, 19);
    expect(told).toHaveLength(1);
  }
  test("is the chosen channel, and nothing without one", secondChannel);

  // TRLC-LINKS: REQ-SND-790
  function lost(): void {
    const { raw, told, run } = hearing(0);
    run(0, 10);
    run(20 * QUANTUM, 20); // ten quanta are missing
    expect(told).toEqual([piece(20 * QUANTUM)]);
    raw.take(40 * QUANTUM, []); // the input is away for one
    run(41 * QUANTUM, 19);
    expect(told.slice(1)).toEqual([piece(41 * QUANTUM)]);
  }
  test("never joins what lies on two sides of a gap", lost);
});

const SECOND = 48000;
/** A backing of this phrase, played for so many blocks at a tempo; each call goes on from the last. */
// TRLC-LINKS: REQ-SND-790
function backing(phrase: Phrase) {
  const told: Heard[] = [];
  const player = new Player();
  player.load(phrase);
  const b = new Backing(player, (m) => told.push(m as Heard));
  let frame = 640;
  const play = (bpm: number, blocks: number) => {
    for (let i = 0; i < blocks; i++, frame += BLOCK) {
      b.before(frame, bpm);
      if (!bpm) continue;
      const from = player.sample;
      player.block(stereo(), () => {});
      b.after(frame + BLOCK, from);
    }
  };
  const skip = (frames: number) => {
    frame += frames;
  };
  return { told, b, play, skip, now: () => frame };
}
const AUDIO: Phrase = { t: "audio", left: new Float32Array(SECOND + 10), right: null };
const at = (frame: number, beat: number, bpm: number): Heard => ({ m: "backing", frame, beat, bpm });
describe("the backing", () => {
  // TRLC-LINKS: REQ-SND-790
  function startsAndTurns(): void {
    const { told, b, play } = backing(AUDIO);
    b.change();
    play(120, (2.5 * SECOND) / BLOCK);
    // The second turn begins within a block, at the very sample.
    expect(told).toEqual([at(640, 0, 120), at(640 + SECOND + 10, 0, 120), at(640 + 2 * (SECOND + 10), 0, 120)]);
  }
  test("is told at its start and at each turn, to the sample", startsAndTurns);

  // TRLC-LINKS: REQ-SND-790
  function deviceSkips(): void {
    const { told, b, play, skip } = backing(AUDIO);
    b.change();
    play(120, SECOND / 2 / BLOCK);
    skip(4096);
    play(120, SECOND / BLOCK);
    const resumed = 640 + SECOND / 2 + 4096;
    expect(told.slice(1)).toEqual([at(resumed, 1, 120), at(resumed + SECOND / 2 + 10, 0, 120)]);
  }
  test("is told anew when the device counted frames without asking for sound", deviceSkips);

  // TRLC-LINKS: REQ-SND-790
  function notesTurn(): void {
    const { told, b, play } = backing({ t: "notes", length: 10 * BLOCK + 1, events: [] });
    b.change();
    play(120, 12);
    expect(told).toEqual([at(640, 0, 120), at(640 + 11 * BLOCK, 0, 120)]);
  }
  test("of notes turns where its first note is played again", notesTurn);

  // TRLC-LINKS: REQ-SND-790
  function changes(): void {
    const { told, b, play, now } = backing(AUDIO);
    b.change();
    play(0, 3); // (never started: nothing to stop)
    expect(told).toEqual([]);
    b.change();
    play(120, SECOND / 2 / BLOCK);
    const faster = now();
    b.change();
    play(240, SECOND / 4 / BLOCK);
    const stopped = now();
    b.change();
    play(0, 5);
    expect(told.slice(1)).toEqual([at(faster, 2, 240), at(stopped, 3, 0)]);
  }
  test("is told at a change of tempo and at the stop, with the beat of that moment", changes);
});
