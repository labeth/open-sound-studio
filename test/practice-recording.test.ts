// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A recording by choice: the piece that is recorded, the file that is made of it, and what is not in it.
import { describe, expect, test } from "vitest";
import { Listener, type Run, type Told } from "../src/lib/practice/listener.ts";
import type { Due } from "../src/lib/practice/song.ts";
import { LONGEST, outline, type Recording, TAPE_RATE, Tape } from "../src/lib/practice/tape.ts";
import { aboutTape, type TapeSettings, tapeFile } from "../src/lib/practice/tapefile.ts";

const PIECE = 2400;
const START = 96_000;
const due = (at: number, way: "down" | "up" = "down"): Due => ({
  ...{ at, length: 1, notes: [{ pitch: 40, string: 0, fret: 0 }] },
  stroke: { way, muted: false, accent: false },
});
const piece = (frame: number, value: number) => ({
  ...{ m: "heard" as const, frame, samples: new Float32Array(PIECE).fill(value) },
});
const SETTINGS: TapeSettings = {
  ...{ pattern: { id: "campfire", name: "Campfire" }, bpm: 60, offset: 0.1, lean: null, alike: true },
};

describe("a recording", () => {
  // TRLC-LINKS: REQ-SND-974
  function oneRunAndNoMore(): void {
    const all: Told[] = [];
    const listener = new Listener(
      () => [],
      (t) => void (["level", "beat"].includes(t.m) || all.push(t)),
    );
    const run: Run = {
      ...{ dues: [due(0), due(1, "up"), due(9)], first: 0, round: 4, offset: 0.1, lean: 0 },
      ...{ strictness: "normal", start: 0 },
    };
    const play = (from: number, to: number, value: number) => {
      for (let i = from; i < to; i++) listener.take(piece(START + i * PIECE, value));
    };
    listener.ask({ m: "tune" });
    play(0, 20, 0.9);
    // Without the button nothing of a run is told as a recording.
    listener.ask({ m: "run", run });
    listener.ask({ m: "run", run, tape: true });
    expect(all.filter((t) => t.m === "taped")).toEqual([]);
    listener.take({ m: "backing", frame: START + 20 * PIECE, beat: 0, bpm: 60 });
    play(20, 80, 0.5);
    listener.ask({ m: "rest" });
    play(80, 100, 0.9);
    listener.ask({ m: "rest" });
    const taped = all.flatMap((t) => (t.m === "taped" ? [t.recording!] : []));
    expect(taped).toHaveLength(1);
    expect(taped[0].samples).toHaveLength(60 * PIECE);
    expect(new Set(taped[0].samples)).toEqual(new Set([16384]));
    // The strokes stand where the player's stroke belongs; one that was not reached is not in it.
    expect(taped[0].asked.map((a) => a.due.at)).toEqual([0, 1]);
    expect(taped[0].asked.map((a) => a.time)).toEqual([expect.closeTo(0.1), expect.closeTo(1.1)]);
    // When the device starts anew there is no whole recording.
    listener.ask({ m: "run", run, tape: true });
    play(100, 110, 0.5);
    listener.take({ m: "clock" });
    listener.ask({ m: "rest" });
    expect(all.filter((t) => t.m === "taped")).toHaveLength(1);
  }
  test("holds the one run that was asked for, and its strokes at their times", oneRunAndNoMore);
  // TRLC-LINKS: REQ-SND-974
  function gapsAndTheEnd(): void {
    expect(new Tape().end()).toBeNull();
    const tape = new Tape();
    tape.take(piece(START, 2));
    tape.take(piece(START + 3 * PIECE, -2));
    const r = tape.end()!;
    expect(r.samples).toHaveLength(4 * PIECE);
    expect([r.samples[0], r.samples[PIECE], r.samples[3 * PIECE]]).toEqual([32767, 0, -32767]);
    expect(r.missing).toEqual([{ from: 0.05, to: 0.15 }]);
    // A piece that would make it too long is not taken.
    tape.take(piece(START + LONGEST * TAPE_RATE, 1));
    expect(tape.end()!.samples).toHaveLength(4 * PIECE);
  }
  test("is silent where sound was lost, and has a longest length", gapsAndTheEnd);
  // TRLC-LINKS: REQ-SND-975
  function theDrawing(): void {
    const samples = new Int16Array(TAPE_RATE).fill(-32767, TAPE_RATE / 2);
    expect(outline({ samples, asked: [], missing: [] }, { from: 0, to: 2 }, 4)).toEqual([0, 1, 0, 0]);
  }
  test("is drawn by its largest samples", theDrawing);
  const RECORDING: Recording = {
    ...{ samples: Int16Array.of(1, -2, 300), asked: [{ time: 0.123456, due: due(0, "up") }] },
    missing: [{ from: 1, to: 1.5 }],
  };
  // TRLC-LINKS: REQ-SND-976
  function aFileThatPlayersPlay(): void {
    const file = tapeFile(RECORDING, SETTINGS);
    const v = new DataView(file.buffer);
    const name = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
    expect([name(0), v.getUint32(4, true), name(8)]).toEqual(["RIFF", file.length - 8, "WAVE"]);
    const parts = new Map<string, number>();
    for (let at = 12; at < file.length; at += 8 + v.getUint32(at + 4, true) + (v.getUint32(at + 4, true) % 2))
      parts.set(name(at), at + 8);
    expect([...parts.keys()]).toEqual(["fmt ", "LIST", "data"]);
    const f = parts.get("fmt ")!;
    expect([v.getUint16(f, true), v.getUint16(f + 2, true), v.getUint32(f + 4, true)]).toEqual([1, 1, 48000]);
    expect([v.getUint32(f + 8, true), v.getUint16(f + 12, true), v.getUint16(f + 14, true)]).toEqual([96000, 2, 16]);
    const d = parts.get("data")!;
    expect([v.getUint32(d - 4, true), ...[0, 2, 4].map((i) => v.getInt16(d + i, true))]).toEqual([6, 1, -2, 300]);
    const list = parts.get("LIST")!;
    expect([name(list), name(list + 4)]).toEqual(["INFO", "ICMT"]);
    const text = new TextDecoder().decode(file.subarray(list + 12, list + 12 + v.getUint32(list + 8, true) - 1));
    expect(text).toBe(aboutTape(RECORDING, SETTINGS));
  }
  test("is a WAV with one channel and the text in its comment", aFileThatPlayersPlay);
  // TRLC-LINKS: REQ-SND-976
  function nothingOfThePlayer(): void {
    // Exactly this and no more: what is added here has to be added to the words on the page too.
    expect(JSON.parse(aboutTape(RECORDING, SETTINGS))).toEqual({
      about: "open-helixlt strumming, version 1",
      settings: { pattern: "Campfire", bpm: 60, offset: 0.1, lean: null, alike: true },
      strokes: [{ time: 0.1235, way: "up", damped: false, accent: false, notes: [{ pitch: 40, string: 0 }] }],
      missing: [{ from: 1, to: 1.5 }],
    });
  }
  test("says what was asked for and the settings, and nothing of the player", nothingOfThePlayer);
});
