// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// How a strum is found and marked. The network's own answers are measured by listen-proof/ on recordings; here is what
// is made of them, and that the figures show in which order the strings sound.
import { describe, expect, test } from "vitest";
import { hertz } from "../src/lib/practice/evidence.ts";
import { network, type Weights } from "../src/lib/practice/net.ts";
import { FRAMES, figuresAt, HOP, LEAD, PARTIALS, risesOf, SIZES, type Struck } from "../src/lib/practice/rises.ts";
import { RATE } from "../src/lib/practice/spectrum.ts";
import { type Ear, earOf, type Strum } from "../src/lib/practice/strum.ts";
import { dampedOf, markStrum, patienceOf, type StrumQuestion, spanOf, wayOf } from "../src/lib/practice/strummark.ts";

const EM: Struck[] = [
  ...([
    [40, 0],
    [47, 1],
    [52, 2],
  ] as Struck[]),
  ...([
    [55, 3],
    [59, 4],
    [64, 5],
  ] as Struck[]),
];
/** One partial of a string. */
// TRLC-LINKS: REQ-SND-917
function add(x: Float32Array, at: number, { f, k }: { f: number; k: number }): void {
  const size = (0.05 * Math.abs(Math.sin(k * 0.63))) / k;
  for (let i = Math.round(at * RATE); i < x.length; i++) {
    const t = i / RATE - at;
    x[i] += size * Math.exp(-t * (1.5 + 0.5 * k)) * Math.sin(2 * Math.PI * f * k * t);
  }
}
/** E minor with a time in seconds for each string, at 12 kHz. */
// TRLC-LINKS: REQ-SND-917
function strum(times: number[], seconds: number, partials = 8): Float32Array {
  const x = new Float32Array(seconds * RATE).map((_, i) => 1e-5 * Math.sin(i * i));
  for (const [s, at] of times.entries()) for (let k = 1; k <= partials; k++) add(x, at, { f: hertz(EM[s][0]), k });
  return x;
}
const PAIR = [EM[2], EM[5]];
/** The frame at which the first partial of each of two strings has come up to half of its size. */
// TRLC-LINKS: REQ-SND-917
function halfway(low: number, high: number): number[] {
  const at = 0.5 - (LEAD * HOP) / RATE;
  const f = figuresAt(risesOf(strum([9, 9, low, 9, 9, high], 1, 1), { at, frames: FRAMES }, PAIR), 0);
  return PAIR.map(([, s]) => {
    const row = (s * 2 * PARTIALS + PARTIALS) * FRAMES; // in the short window
    return f.rises.subarray(row, row + FRAMES).findIndex((v) => v >= 0.5);
  });
}

describe("the figures of a strum", () => {
  // TRLC-LINKS: REQ-SND-917
  function theOrderOfTheStrings(): void {
    const [down, up] = [halfway(0.5, 0.56), halfway(0.56, 0.5)];
    expect(down[1] - down[0]).toBeGreaterThan(10); // 60 ms are 15 frames
    expect(up[0] - up[1]).toBeGreaterThan(10);
  }
  test("show which string comes first", theOrderOfTheStrings);
  // TRLC-LINKS: REQ-SND-917
  function onlyTheStringsOfTheChord(): void {
    const two = EM.slice(2, 4);
    const f = figuresAt(risesOf(strum([9, 9, 0.5, 0.5, 9, 9], 1), { at: 0.44, frames: FRAMES }, two), 0);
    const size = SIZES.rises / 6;
    const used = [0, 1, 2, 3, 4, 5].map((s) => f.rises.subarray(s * size, (s + 1) * size).some((v) => v > 0));
    expect(used).toEqual([false, false, true, true, false, false]);
    expect([...f.rises, ...f.bands, ...f.levels].every((v) => v >= 0 && v <= 1.001)).toBe(true);
  }
  test("leave the strings empty that the chord does not have", onlyTheStringsOfTheChord);
});

/** A network whose layers are all zero but for the last one's constants. */
// TRLC-LINKS: REQ-SND-917
function constant(out: number[]): Weights {
  const sizes = { rise: [2, 32, 5], shape: [2, 2, 5], string: [3, 24 + 26], band: [2, 10, 5], all: [4, 18 + 46 + 5] };
  const zero = Object.entries(sizes).flatMap(([name, size]) => [
    [`${name}.weight`, { size, values: Array(size.reduce((a, b) => a * b, 1)).fill(0) }],
    [`${name}.bias`, { size: [size[0]], values: Array(size[0]).fill(0) }],
  ]);
  const last = {
    ...{ "out.weight": { size: [5, 4], values: Array(20).fill(0) } },
    ...{ "out.bias": { size: [5], values: out } },
  };
  return { ...Object.fromEntries(zero), ...last } as Weights;
}
// TRLC-LINKS: REQ-SND-917
function whatItSaysAndInWhichUnit(): void {
  const f = figuresAt(risesOf(strum([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], 1), { at: 0.44, frames: FRAMES }, EM), 0);
  expect(network(constant([1, -2, 3, 0.5, 1]))(f)).toEqual({ there: 1, way: -2, damped: 3, first: 15, middle: 30 });
}
/** The network of the test hears a strum everywhere, also where nothing sounds. */
// TRLC-LINKS: REQ-SND-917
function silenceIsNoStrum(): void {
  const ear = earOf(constant([1, 3, -3, 0, 0.5]));
  const x = strum([0.5, 0.51, 0.52, 0.53, 0.54, 0.55], 1);
  const heard = ear(x, { from: 0.45, to: 0.55 }, EM);
  expect(heard.length).toBeGreaterThan(0);
  expect(heard[0]).toMatchObject({ way: 3, damped: -3 });
  expect(heard[0].at - heard[0].first).toBeCloseTo(0.015);
  expect(ear(new Float32Array(RATE), { from: 0.45, to: 0.55 }, EM)).toEqual([]);
}
test("silence is no strum, whatever the network says", silenceIsNoStrum);
test("the network's times are in milliseconds, the rest as it says", whatItSaysAndInWhichUnit);

const HEARD: Strum = { first: 0.98, at: 1, way: 0, damped: -9, there: 5, level: -20 };
const Q: StrumQuestion = { index: 3, chord: EM, due: 1, before: 0, after: 2 };
const STROKE = { way: "down", muted: false, accent: false } as const;
describe("a strum", () => {
  // TRLC-LINKS: REQ-SND-917, REQ-SND-921
  function sureOrNot(): void {
    const limits = { down: 2, up: -1, damped: 1, rings: -1 };
    const way = (v: number, lean = 0) => wayOf({ way: v }, lean, limits);
    expect([way(2.1), way(1.9), way(-0.9), way(-1.1)]).toEqual(["down", null, null, "up"]);
    expect([way(2.1, 0.5), way(-0.6, 0.5)]).toEqual([null, "up"]);
    expect([1.1, 0, -1.1].map((damped) => dampedOf({ damped }, limits))).toEqual([true, null, false]);
  }
  test("goes down, up, or is not sure; the guitar's own lean is taken off", sureOrNot);
  // TRLC-LINKS: REQ-SND-917
  function howFarItIsLookedFor(): void {
    expect(spanOf(Q)).toEqual({ from: 0.75, to: 1.25 });
    expect(spanOf({ ...Q, before: 0.8, after: 1.2 })).toEqual({ from: 0.9, to: 1.1 });
    // In a pattern no stretch is left out: a stroke that nobody asked for is found too.
    expect(spanOf({ ...Q, stroke: STROKE })).toEqual({ from: 0.5, to: 1.5 });
    expect(patienceOf({ ...Q, stroke: STROKE })).toBeCloseTo(0.85);
  }
  test("is looked for half way to its neighbours", howFarItIsLookedFor);
  // TRLC-LINKS: REQ-SND-917
  function theNearestIsTheOneThatWasMeant(): void {
    const x = strum([0.98, 0.988, 0.996, 1.004, 1.012, 1.02], 2.4);
    const other = { ...HEARD, first: 1.38, at: 1.4 };
    const ear: Ear = () => [other, HEARD];
    const { mark, strum: taken, others } = markStrum(x, { ...Q, stroke: STROKE }, { ear, strictness: "normal" });
    expect([taken, others]).toEqual([HEARD, [other]]);
    expect(mark).toMatchObject({ index: 3, off: 0, timing: "on time" });
    expect(mark.wrong).toEqual([]);
    const late: Ear = () => [{ ...HEARD, first: 1.07, at: 1.09 }];
    expect(markStrum(x, Q, { ear: late, strictness: "normal" }).mark).toMatchObject({ off: 90, timing: "late" });
  }
  test("the nearest to the beat is the one that was meant; its middle is its time", theNearestIsTheOneThatWasMeant);
  // TRLC-LINKS: REQ-SND-917
  function nothingAndADampedOne(): void {
    const quiet = new Float32Array(2.4 * RATE);
    const none = markStrum(quiet, Q, { ear: () => [], strictness: "normal" });
    expect([none.strum, none.mark.verdict]).toEqual([null, "missed"]);
    const far = markStrum(
      quiet,
      { ...Q, stroke: STROKE },
      { ear: () => [{ ...HEARD, at: 1.4 }], strictness: "normal" },
    );
    expect([far.strum, far.others.length]).toEqual([null, 1]);
    const click = markStrum(
      quiet,
      { ...Q, stroke: { ...STROKE, muted: true } },
      { ear: () => [HEARD], strictness: "normal" },
    );
    expect(click.mark.verdict).toBe("right"); // a click has no notes to look at
  }
  test("none is missed, one far away belongs to nobody, and a damped one needs no notes", nothingAndADampedOne);
});
