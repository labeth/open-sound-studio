// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every way behind "What should change?" is taken in both beginnings, and what comes out is measured: it has to
// do what its word says.
import { describe, expect, test } from "vitest";
import { LIMITS } from "../../src/lib/limits.ts";
import { spectrumAt } from "../../src/workshop/change.ts";
import { costText, sizeCost } from "../../src/workshop/costs.ts";
import type { Measured } from "../../src/workshop/measure.ts";
import { WISHES } from "../../src/workshop/pieces.ts";
import { landing, type Way, type Wish, waysTo } from "../../src/workshop/ways.ts";
import { good } from "../helpers.ts";
import { type Beginning, beginning, heard, PLAYED, placesIn, short, withWay } from "./helpers.ts";

const RATE = 48000;
const SIZE = 4096;
/** Energy between two pitches, over the whole phrase. */
// TRLC-LINKS: REQ-SND-953
function energy(m: Measured, lo: number, hi: number): number {
  let sum = 0;
  for (let at = 0; at + SIZE <= m.wave.length; at += SIZE) {
    const s = spectrumAt(m.wave, at, SIZE);
    const bin = RATE / 2 / s.length;
    for (let k = Math.ceil(lo / bin); k < Math.min(s.length, hi / bin); k++) sum += 10 ** (s[k] / 10);
  }
  return sum;
}
const share = (m: Measured, lo: number, hi: number) => energy(m, lo, hi) / energy(m, 20, 20000);
/** Loudness in steps of 10 ms. */
// TRLC-LINKS: REQ-SND-953
function levels({ wave }: Measured, step = 480): number[] {
  return Array.from({ length: Math.floor(wave.length / step) }, (_, i) =>
    Math.sqrt(wave.subarray(i * step, (i + 1) * step).reduce((s, x) => s + x * x, 0) / step),
  );
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** How quiet the quiet moments are against the usual ones. */
/** How much still sounds when the playing has stopped, against its loudest moment. */
const tail = (m: Measured) => 1e-4 + mean(levels(m).slice(55, 250)) / Math.max(...levels(m));
const valleys = (m: Measured) =>
  levels(m).toSorted((a, b) => a - b)[Math.floor(levels(m).length / 5)] / mean(levels(m));
/** How different the sound is from the one beside it, whatever its loudness. */
// TRLC-LINKS: REQ-SND-953
function apart(a: Measured, b: Measured): number {
  const [x, y] = [a.wave, b.wave];
  const dot = (p: Float32Array, q: Float32Array) => p.reduce((s, v, i) => s + v * (q[i] ?? 0), 0);
  return 1 - dot(x, y) / Math.sqrt(dot(x, x) * dot(y, y));
}
/** The top of each short piece against its mean: a pressed wave has less of it. */
// TRLC-LINKS: REQ-SND-953
function crest({ wave }: Measured): number {
  const step = 960;
  const all = Array.from({ length: Math.floor(wave.length / step) }, (_, i) => wave.subarray(i * step, (i + 1) * step));
  const loud = all.map((p) => [p.reduce((m, x) => Math.max(m, Math.abs(x)), 0), Math.hypot(...p) / Math.sqrt(step)]);
  return mean(loud.filter(([, r]) => r > 1e-3).map(([top, r]) => top / r));
}
/** The rise at the beginning of notes: the steepest steps of the loudness. */
// TRLC-LINKS: REQ-SND-953
function attack(m: Measured): number {
  const l = levels(m);
  const rises = l
    .slice(1)
    .map((x, i) => x - l[i])
    .toSorted((a, b) => b - a);
  return mean(rises.slice(0, 20)) / Math.max(...l);
}
/** For each word: a number that has to go up when one of its ways is taken. */
const PROOF: Record<string, (now: Measured, was: Measured) => number> = {
  Darker: (now, was) => share(was, 1200, 20000) / share(now, 1200, 20000),
  Brighter: (now, was) => share(now, 1200, 20000) / share(was, 1200, 20000),
  Rougher: (now, was) => crest(was) / crest(now),
  Fuller: (now, was) => energy(now, 20, 400) / energy(was, 20, 400),
  "An echo": (now, was) => tail(now) / tail(was),
  "In a room": (now, was) => tail(now) / tail(was),
  Moving: (now, was) => 1 + apart(now, was),
  "Softer start": (now, was) => attack(was) / attack(now),
  Longer: (now, was) => valleys(now) / valleys(was),
  "A second voice": (now, was) => 1 + apart(now, was),
  Quieter: (now, was) => 10 ** ((was.loud - now.loud) / 20),
  Louder: (now, was) => 10 ** ((now.loud - was.loud) / 20),
};
/** These are heard when the playing stops. */
const STOPS = ["An echo", "In a room"];
/** A single echo is over too soon for that: what it adds has to be the sound itself, a tenth of a second later. */
// TRLC-LINKS: REQ-SND-953
function comesAgain(now: Measured, was: Measured): number {
  const LATER = 5300;
  const added = now.wave.map((x, i) => x - was.wave[i]);
  return 1 + added.reduce((s, x, i) => s + x * (was.wave[i - LATER] ?? 0), 0) / was.wave.reduce((s, x) => s + x * x, 0);
}
const BEGINNINGS: Beginning[] = ["guitar", "keys"];
const wishesOf = (which: Beginning): Wish[] =>
  WISHES.filter((w) => !w.for || (w.for === "instrument") === (which === "keys"));

describe.each(BEGINNINGS)("in the first sound for the %s", (which) => {
  const text = beginning(which);
  // TRLC-LINKS: REQ-SND-953
  async function doesWhatItSays(w: Wish): Promise<void> {
    const end = (await placesIn(text)).at(-1)!;
    const played = STOPS.includes(w.word) ? short(PLAYED[which]) : PLAYED[which];
    const was = await heard(text, played);
    const ways = waysTo(w, end);
    expect(ways.length).toBeGreaterThan(0);
    for (const way of ways) {
      const now = await heard(withWay(text, way), played, way.turns);
      const proof = way.name === "One short echo" ? comesAgain : PROOF[w.word];
      expect.soft(proof(now, was), way.name).toBeGreaterThan(1.05);
      expect.soft(now.peak, `${way.name}: the highest sample`).toBeLessThan(0);
      expect.soft(Math.abs(now.loud - was.loud), `${way.name}: the change of loudness`).toBeLessThan(9);
    }
  }
  test.each(wishesOf(which).map((w) => [w.word, w] as const))("“%s” is heard", (_, w) => doesWhatItSays(w));
  // TRLC-LINKS: REQ-SND-953
  async function fitsEverywhere(): Promise<void> {
    const ways: Way[] = (await placesIn(text)).flatMap((at) => wishesOf(which).flatMap((w) => waysTo(w, at)));
    expect(ways.length).toBeGreaterThan(70);
    for (const way of ways) await good(withWay(text, way));
  }
  test("every way can be taken at every place", fitsEverywhere);
  // TRLC-LINKS: REQ-SND-953
  async function canFollowAnother(): Promise<void> {
    let now = text;
    for (const w of wishesOf(which)) {
      const [way] = waysTo(w, (await placesIn(now)).at(-1)!);
      now = withWay(now, way);
      await good(now);
    }
    expect(now.split("\n").length).toBeGreaterThan(text.split("\n").length + 10);
  }
  test("one way after another can be taken", canFollowAnother);
});

describe("what a change costs", () => {
  // TRLC-LINKS: REQ-SND-960
  function inWords(): void {
    expect(costText({ percent: 8.3, each: false }, 6)).toBe("Takes about 8% of one of the unit's two processors.");
    expect(costText({ percent: 2.4, each: true }, 6)).toBe(
      "Takes up to 14% of one of the unit's two processors: 2.4% for each of 6 keys at once.",
    );
    const size = { cycles: LIMITS.most / 10, code: 100, state: 100, data: 0 };
    expect(sizeCost(size)).toBe("Takes about 10% of one of the unit's two processors.");
    expect(sizeCost({ ...size, code: 10 * LIMITS.code })).toContain("too much for the unit");
    expect(sizeCost(null)).toContain("not measured yet");
    expect(costText({ percent: 0.02, each: true }, 6)).toBe("Costs the unit almost nothing.");
    expect(costText(undefined, 6)).toBe("Costs the unit nothing more.");
  }
  test("is said for one sound and for several keys", inWords);
  // TRLC-LINKS: REQ-SND-960
  async function onTheWays(): Promise<void> {
    const end = (await placesIn(beginning("keys"))).at(-1)!;
    const cost = (word: string) => waysTo(WISHES.find((w) => w.word === word && w.for !== "effect")!, end)[0].cost;
    expect(cost("An echo")).toEqual({ percent: 0.77, each: false });
    expect(cost("Rougher")).toEqual({ percent: 2.3, each: true });
    expect(cost("Softer start")).toBeUndefined();
  }
  test("counts once behind all keys, and for each key before that", onTheWays);
});

describe("the mark where a change goes", () => {
  const wishFor = (word: string) => WISHES.find((w) => w.word === word && w.for !== "effect")!;
  // TRLC-LINKS: REQ-SND-953
  async function isWhereItLands(): Promise<void> {
    const end = (await placesIn(beginning("keys"))).at(-1)!;
    const at = landing(wishFor("A second voice"), end);
    if (!at || at === "keys") throw new Error("a second tone goes on a wire");
    expect(end.program.text.slice(at.behind!.from, at.behind!.to)).toContain("make_the_tone");
    expect(landing(wishFor("In a room"), end)).toBe("keys");
    expect(landing(wishFor("Darker"), end)).toBe(end);
    expect(landing(wishFor("Softer start"), end)).toBeNull();
  }
  test("is beside the first tone, after all keys, where the player points, or nowhere", isWhereItLands);
  // TRLC-LINKS: REQ-SND-953
  async function secondToneIsDarkenedToo(): Promise<void> {
    const text = beginning("keys");
    const [first] = await placesIn(text);
    const dark = withWay(text, waysTo(wishFor("Darker"), first).find((w) => w.name === "Close a door")!);
    const [beside] = waysTo(wishFor("A second voice"), (await placesIn(dark)).at(-1)!);
    const now = withWay(dark, beside);
    const process = now.slice(now.indexOf("\nprocess"));
    expect(process.indexOf(beside.mark)).toBeGreaterThan(0);
    expect(process.indexOf(beside.mark)).toBeLessThan(process.indexOf("close_a_door"));
  }
  test("a second tone goes through the door that the first one goes through", secondToneIsDarkenedToo);
});
