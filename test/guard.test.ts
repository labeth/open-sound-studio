// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The last stage before the ears: what a sound out of control can do there, and what it cannot.
import { describe, expect, test } from "vitest";
import { Chain } from "../src/audio/dsp.ts";
import { CEILING, FADE, type Fault, HELD, PATIENCE } from "../src/audio/guard.ts";
import { BLOCK } from "../src/audio/instance.ts";
import { Mixer } from "../src/audio/mixer.ts";
import { type Stereo, stereo } from "../src/audio/voices.ts";
import { node } from "./helpers.ts";

const SECOND = 48000 / BLOCK;
/** What comes out of the left, sample by sample, and each fault with its block. */
interface Heard {
  l: number[];
  faults: { at: number; fault: Fault }[];
}
/** A tone of 200 Hz with this peak goes in, for this many blocks. */
// TRLC-LINKS: REQ-SND-716, REQ-SND-789
function run(m: Mixer, peak: number, blocks: number): Heard {
  const heard: Heard = { l: [], faults: [] };
  const [input, out]: Stereo[] = [stereo(), stereo()];
  for (let at = 0; at < blocks; at++) {
    for (let i = 0; i < BLOCK; i++) input.l[i] = peak * Math.sin((2 * Math.PI * 200 * (at * BLOCK + i)) / 48000);
    input.r.set(input.l);
    const fault = m.block(input, out);
    if (fault) heard.faults.push({ at, fault });
    heard.l.push(...out.l);
    expect(Math.max(...out.r.map(Math.abs)), "the right side").toBeLessThanOrEqual(CEILING + 1e-6);
  }
  return heard;
}
// TRLC-LINKS: REQ-SND-789
async function mixer(source: string): Promise<Mixer> {
  return new Mixer([new Chain([await node(source)]), new Chain([])]);
}
/** The largest step from one sample to the next. */
// TRLC-LINKS: REQ-SND-789
function step(l: number[]): number {
  return l.reduce((top, x, i) => (i ? Math.max(top, Math.abs(x - l[i - 1])) : 0), 0);
}
const RUNAWAYS: [string, string, Fault][] = [
  ["grows without end", "process = + ~ *(1.001);", "loud"],
  ["jumps to a million", "process = _ <: select2(ba.time > 24000, _, 1e6);", "loud"],
  ["is no number", "process = _ <: select2(ba.time > 24000, _, sqrt(-1 - abs(_)));", "numbers"],
  ["is endless", "process = _ <: select2(ba.time > 24000, _, 1e38 * (10 + abs(_)));", "numbers"],
];
describe("a sound that", () => {
  // TRLC-LINKS: REQ-SND-716, REQ-SND-789
  async function isStopped(_: string, source: string, fault: Fault): Promise<void> {
    const m = await mixer(`import("stdfaust.lib"); ${source}`);
    const { l, faults } = run(m, 0.3, 4 * SECOND);
    expect(faults).toEqual([{ at: expect.any(Number), fault }]);
    expect(l.every((x) => Math.abs(x) <= CEILING + 1e-6)).toBe(true); // (and none is NaN)
    const silent = (faults[0].at + 1) * BLOCK + FADE;
    expect(l.slice(0, faults[0].at * BLOCK).some((x) => Math.abs(x) > 0.2)).toBe(true);
    expect(l.slice(silent).every((x) => x === 0)).toBe(true);
    // From the first sample of the fault on it only goes down, in 5 ms.
    const last = l.findLastIndex((x) => x !== 0);
    expect(step(l.slice(last - FADE + 2))).toBeLessThanOrEqual(CEILING / FADE + 1e-6);
  }
  test.each(RUNAWAYS)("%s fades out in 5 ms and stays silent", isStopped);

  // TRLC-LINKS: REQ-SND-789
  async function growsIsStoppedSoon(): Promise<void> {
    const m = await mixer("process = _*1e6;");
    expect(run(m, 0.3, SECOND).faults[0].at).toBe(0);
    const tenth = await mixer("process = _*100;");
    expect(run(tenth, 0.3, SECOND).faults[0].at).toBeLessThan(SECOND / 20);
  }
  test("is far too loud is stopped within 50 ms", growsIsStoppedSoon);

  // TRLC-LINKS: REQ-SND-716, REQ-SND-789
  async function onlyLoudIsHeld(): Promise<void> {
    const m = await mixer("process = _*6;");
    const { l, faults } = run(m, 0.3, 1.5 * SECOND); // 1.8, or 5 dB over full scale
    expect(faults).toEqual([]);
    expect(l.reduce((a, b) => Math.max(a, b))).toBeCloseTo(CEILING, 3);
    expect(m.guard.takePeak()).toMatchObject({ l: expect.closeTo(1.8, 1), over: true });
  }
  test("is only too loud is held below the ceiling and goes on", onlyLoudIsHeld);

  // TRLC-LINKS: REQ-SND-789
  async function staysTooLoud(): Promise<void> {
    const { l, faults } = run(await mixer("process = _*10;"), 0.3, SECOND); // 3 times full scale
    expect(faults).toEqual([{ at: expect.closeTo(HELD / BLOCK, -1), fault: "held" }]);
    expect(l.slice((faults[0].at + 1) * BLOCK + FADE).every((x) => x === 0)).toBe(true);
  }
  test("stays at three times full scale is stopped after half a second", staysTooLoud);

  // TRLC-LINKS: REQ-SND-789
  async function growsSlowly(): Promise<void> {
    const m = await mixer('import("stdfaust.lib"); process = _*ba.db2linear(6 * ba.time / ma.SR);');
    const { faults } = run(m, 0.3, 8 * SECOND);
    // Twice the ceiling is reached after 2.7 s; half a second later it is over.
    expect(faults).toEqual([{ at: expect.any(Number), fault: "held" }]);
    expect(faults[0].at / SECOND).toBeCloseTo(3.2, 0);
  }
  test("grows by 6 dB a second is stopped before it is ten times too loud", growsSlowly);

  /** Holds itself below full scale, at a level that no music has for long. */
  const STUCK = "process = _*2.3 : max(-0.8) : min(0.8);";
  // TRLC-LINKS: REQ-SND-789
  async function isStuck(): Promise<void> {
    const { faults } = run(await mixer(STUCK), 0.4, 4 * SECOND);
    expect(faults).toEqual([{ at: expect.any(Number), fault: "held" }]);
    expect(faults[0].at * BLOCK).toBeGreaterThan(PATIENCE);
    expect(faults[0].at * BLOCK).toBeLessThan(PATIENCE + 24000);
  }
  test("is stuck at full level is stopped, although it never passes it", isStuck);

  // TRLC-LINKS: REQ-SND-789
  async function chordIsHeld(): Promise<void> {
    const m = await mixer(STUCK);
    m.event({ t: "on", note: 40, vel: 1 });
    m.event({ t: "on", note: 45, vel: 1 });
    m.event({ t: "off", note: 40 });
    expect(run(m, 0.4, 4 * SECOND).faults).toEqual([]);
    m.event({ t: "off", note: 45 });
    expect(run(m, 0.4, 4 * SECOND).faults).toMatchObject([{ fault: "held" }]);
  }
  test("is as loud goes on while a key is held, and is stopped when it stays", chordIsHeld);

  // TRLC-LINKS: REQ-SND-789
  async function loudWithPauses(): Promise<void> {
    const m = await mixer("process = _*10;");
    for (let i = 0; i < 6; i++) {
      expect(run(m, 0.3, SECOND * 0.4).faults).toEqual([]);
      expect(run(m, 0, SECOND * 0.4).faults).toEqual([]);
    }
  }
  test("has accents that are too loud goes on", loudWithPauses);

  // TRLC-LINKS: REQ-SND-716
  async function belowTheCeilingIsUntouched(): Promise<void> {
    const { l } = run(await mixer("process = _;"), 0.9, SECOND);
    const sent = l.map((_, i) => Math.fround(0.9 * Math.sin((2 * Math.PI * 200 * i) / 48000)));
    expect(l).toEqual(sent);
  }
  test("stays below the ceiling is not changed", belowTheCeilingIsUntouched);
});
describe("after a stop", () => {
  // TRLC-LINKS: REQ-SND-789
  async function startsAgain(): Promise<void> {
    const m = await mixer("process = log(_ - 10);");
    expect(run(m, 0.3, SECOND).l.at(-1)).toBe(0);
    m.replace(0, new Chain([await node("process = _*0.5;")]));
    expect(run(m, 0.3, SECOND).l.every((x) => x === 0)).toBe(true); // until it is told to
    m.guard.open();
    const { l, faults } = run(m, 0.3, SECOND);
    expect(faults).toEqual([]);
    expect(Math.max(...l.slice(-240))).toBeCloseTo(0.15, 2);
  }
  test("another sound is heard when the guard is opened, and nothing before", startsAgain);

  // TRLC-LINKS: REQ-SND-715, REQ-SND-789
  async function theOtherVersionPlays(): Promise<void> {
    const wild = new Chain([await node("process = log(_ - 10);")]);
    const m = new Mixer([new Chain([await node("process = _*0.5;")]), wild]);
    expect(run(m, 0.3, SECOND).faults).toEqual([]);
    m.side = 1;
    expect(run(m, 0.3, SECOND).faults).toEqual([{ at: 0, fault: "numbers" }]);
  }
  test("a version that is not heard stops nothing until it is chosen", theOtherVersionPlays);
});
