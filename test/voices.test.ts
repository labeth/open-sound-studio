// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import type { ModuleNode } from "../src/audio/dsp.ts";
import type { NoteEvent } from "../src/audio/voices.ts";
import { node, samples } from "./helpers.ts";

const on = (note: number): NoteEvent => ({ t: "on", note, vel: 1 });
const off = (note: number): NoteEvent => ({ t: "off", note });
/** Gives the sum of the frequencies of the voices with an open gate. */
// TRLC-LINKS: REQ-SND-709
function gates(voices: number): Promise<ModuleNode> {
  return node(`declare nvoices "${voices}"; process = hslider("freq", 440, 20, 20000, 0.001) * button("gate");`);
}
// TRLC-LINKS: REQ-SND-709
function sum(...notes: number[]): number {
  return notes.reduce((a, n) => a + 440 * 2 ** ((n - 69) / 12), 0);
}
/** What sounds after these events, two blocks after the last. */
// TRLC-LINKS: REQ-SND-709
function heard(n: ModuleNode, ...events: NoteEvent[]): number {
  for (const e of events) {
    n.event(e);
    samples(n, 2);
  }
  return samples(n, 1)[0];
}
describe("the voices of an instrument", () => {
  // TRLC-LINKS: REQ-SND-709
  async function areAsManyAsTheModuleSays(): Promise<void> {
    expect(heard(await gates(3), on(60), on(64), on(67))).toBeCloseTo(sum(60, 64, 67), 1);
  }
  test("are as many as the module says", areAsManyAsTheModuleSays);
  // TRLC-LINKS: REQ-SND-709
  async function giveUpTheOldestNote(): Promise<void> {
    const n = await gates(2);
    expect(heard(n, on(60), on(64), on(67))).toBeCloseTo(sum(60, 67), 1);
    expect(heard(n, on(72))).toBeCloseTo(sum(60, 72), 1);
  }
  test("give up the oldest note but the lowest when there are too many", giveUpTheOldestNote);
  // TRLC-LINKS: REQ-SND-709
  async function giveUpAReleasedNoteFirst(): Promise<void> {
    expect(heard(await gates(2), on(60), on(64), off(64), on(67))).toBeCloseTo(sum(60, 67), 1);
  }
  test("give up a released note before a held one", giveUpAReleasedNoteFirst);
  // TRLC-LINKS: REQ-SND-709
  async function soundOnWhileThePedalIsDown(): Promise<void> {
    const n = await gates(2);
    expect(heard(n, { t: "sustain", on: true }, on(60), off(60))).toBeCloseTo(sum(60), 1);
    expect(heard(n, { t: "sustain", on: false })).toBe(0);
  }
  test("sound on while the sustain pedal is down", soundOnWhileThePedalIsDown);
  // TRLC-LINKS: REQ-SND-709
  async function followTheWheelWithAControlForIt(): Promise<void> {
    const wheel: NoteEvent = { t: "bend", semitones: 2 };
    expect(heard(await gates(1), on(60), wheel)).toBeCloseTo(sum(60), 1);
    const own = 'process = hslider("bend", 0, -2, 2, 0.01) * button("gate") + 0*hslider("freq", 440, 20, 20000, 1);';
    expect(heard(await node(`declare nvoices "1"; ${own}`), on(60), wheel)).toBe(2);
  }
  test("follow the pitch wheel if they have a control for it", followTheWheelWithAControlForIt);
  // TRLC-LINKS: REQ-SND-931
  async function forgetTheBendWhenAllStop(): Promise<void> {
    const own = 'process = hslider("bend", 0, -2, 2, 0.01) * button("gate") + 0*hslider("freq", 440, 20, 20000, 1);';
    const n = await node(`declare nvoices "1"; ${own}`);
    const wheel = (semitones: number): NoteEvent => ({ t: "bend", semitones });
    expect(heard(n, wheel(2), on(60))).toBe(2);
    expect(heard(n, { t: "panic" }, on(64))).toBe(0);
    // A bend that comes before the next note is a new one.
    expect(heard(n, { t: "panic" }, wheel(1), on(65))).toBe(1);
  }
  test("begin without the old bend after all have stopped", forgetTheBendWhenAllStop);
  // TRLC-LINKS: REQ-SND-709
  async function allStopAtOnce(): Promise<void> {
    expect(heard(await gates(2), on(60), on(64), { t: "panic" })).toBe(0);
  }
  test("all stop at once when asked", allStopAtOnce);
});
