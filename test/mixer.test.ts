// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { Chain } from "../src/audio/dsp.ts";
import { BLOCK } from "../src/audio/instance.ts";
import { Mixer } from "../src/audio/mixer.ts";
import { type Stereo, stereo } from "../src/audio/voices.ts";
import { node } from "./helpers.ts";

/** A chain of one effect that multiplies by a number. */
// TRLC-LINKS: REQ-SND-715
async function times(k: number): Promise<Chain> {
  return new Chain([await node(`process = _*(${k});`)]);
}
const BLOCKS = 6000; // 4 s: the measure of loudness and the gain have settled
/** The largest sample of the last blocks when 0.1 goes in. */
// TRLC-LINKS: REQ-SND-715, REQ-SND-716
function level(m: Mixer, blocks = BLOCKS): number {
  const input: Stereo = stereo();
  input.l.fill(0.1);
  input.r.fill(0.1);
  const out = stereo();
  for (let i = 0; i < blocks; i++) m.block(input, out);
  return Math.max(...out.l, ...out.r);
}
describe("what is heard", () => {
  // TRLC-LINKS: REQ-SND-715
  async function isTheChosenVersion(): Promise<void> {
    const m = new Mixer([await times(2), await times(4)]);
    expect(level(m)).toBeCloseTo(0.2, 3);
    m.side = 1;
    expect(level(m)).toBeCloseTo(0.4, 3);
    m.dry = true;
    expect(level(m)).toBeCloseTo(0.1, 3);
  }
  test("is the chosen version, or the input", isTheChosenVersion);
  // TRLC-LINKS: REQ-SND-715
  async function isEquallyLoud(): Promise<void> {
    const m = new Mixer([await times(2), await times(4)]);
    m.match = true;
    const a = level(m);
    m.side = 1;
    expect(level(m)).toBeCloseTo(a, 2);
  }
  test("is equally loud in both versions when levels are matched", isEquallyLoud);
  // TRLC-LINKS: REQ-SND-719, REQ-SND-788
  async function hasNothingOfBefore(): Promise<void> {
    const silent = await times(0);
    const m = new Mixer([new Chain([]), new Chain([])]);
    m.replace(0, silent);
    m.begin();
    expect(level(m, 20)).toBe(0);
    const muted = new Mixer([await times(2), new Chain([])]);
    muted.setStrip({ level: 0, pan: 0, mute: true });
    muted.begin();
    expect(level(muted, 20)).toBe(0);
  }
  test("has nothing of the chain or the level before playing began", hasNothingOfBefore);
  // TRLC-LINKS: REQ-SND-701
  async function comesWithoutAJump(): Promise<void> {
    const echo = new Chain([await node('import("stdfaust.lib"); process = @(6000);')]);
    const m = new Mixer([await times(1), new Chain([])]);
    const [input, out] = [stereo(), stereo()];
    for (const side of [input.l, input.r]) side.fill(0.5);
    const heard: number[] = [];
    for (let i = 0; i < 400; i++) {
      if (i === 100) m.replace(0, echo);
      m.block(input, out);
      heard.push(...out.l);
    }
    const steps = heard.slice(BLOCK).map((x, i) => Math.abs(x - heard[BLOCK + i - 1]));
    expect(heard.at(-1)).toBeCloseTo(0.5, 3);
    expect(Math.max(...steps.slice(1)), "the largest step").toBeLessThan(0.01);
  }
  test("does not jump when an echo comes while something sounds", comesWithoutAJump);
  // TRLC-LINKS: REQ-SND-749
  async function hasItsLevelAndPlace(): Promise<void> {
    const m = new Mixer([await times(2), new Chain([])]);
    const sides = (level: number, pan: number, mute = false) => {
      m.setStrip({ level, pan, mute });
      const [input, out] = [stereo(), stereo()];
      input.l.fill(0.1);
      input.r.fill(0.1);
      for (let i = 0; i < 200; i++) m.block(input, out);
      return [out.l[0], out.r[0]].map((x) => Math.round(1000 * x) / 1000);
    };
    expect(sides(0, 0)).toEqual([0.2, 0.2]);
    expect(sides(-20, 0)).toEqual([0.02, 0.02]);
    expect([sides(0, -0.5), sides(0, 1)]).toEqual([
      [0.2, 0.1],
      [0, 0.2],
    ]);
    expect(sides(0, 0, true)).toEqual([0, 0]);
  }
  test("has the level and the place of the part", hasItsLevelAndPlace);
  // TRLC-LINKS: REQ-SND-701
  async function fadesToANewChain(): Promise<void> {
    const m = new Mixer([await times(2), new Chain([])]);
    level(m);
    m.replace(0, await times(4));
    expect(level(m, 1)).toBeLessThan(0.25);
    expect(level(m)).toBeCloseTo(0.4, 3);
  }
  test("fades to a new chain without a jump", fadesToANewChain);
});
