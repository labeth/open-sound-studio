// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Everything that can move a number is put on the numbers of the pieces and of the two beginnings: the number has to
// stay between its two ends, to go the whole way, and never to jump.
import { describe, expect, test } from "vitest";
import { measure } from "../../src/workshop/measure.ts";
import { endsOf, MOVERS, type Movable, type Mover, moversFor, moves, ofNumber } from "../../src/workshop/movers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { PIECES } from "../../src/workshop/pieces.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { putIn } from "../../src/workshop/ways.ts";
import { good } from "../helpers.ts";
import { type Beginning, beginning, PLAYED, placesIn, withWay } from "./helpers.ts";
import { numbersOf } from "./movable.ts";

const BEGINNINGS: Beginning[] = ["guitar", "keys"];
// TRLC-LINKS: REQ-SND-984
async function wave(text: string, which: Beginning): Promise<Float32Array> {
  const { info, spec } = await good(text);
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: PLAYED[which] })[0].wave;
}
describe.each(BEGINNINGS)("in the first sound for the %s", (which) => {
  // TRLC-LINKS: REQ-SND-984
  async function canAllMove(text: string, named: (part: string) => boolean): Promise<number> {
    const own = (await numbersOf(text, which)).filter((m) => named(m.part.name));
    for (const m of own)
      for (const k of moversFor(m)) {
        const now = withWay(text, moves(k, m, m.part));
        const what = `“${m.target.name}” of ${m.part.name} moved by ${k}`;
        const out = await wave(now, which).catch((e) => {
          throw new Error(`${what}: ${e.message}\n${now}`);
        });
        const top = out.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
        expect.soft(top, what).toBeGreaterThan(0.001);
        expect.soft(top, what).toBeLessThan(2);
      }
    return own.length;
  }
  // TRLC-LINKS: REQ-SND-984
  async function fits(name: keyof typeof PIECES): Promise<void> {
    const [end] = (await placesIn(beginning(which))).slice(-1);
    const [way] = putIn(PIECES[name], end);
    if (way) await canAllMove(withWay(beginning(which), way), (part) => part === way.mark);
  }
  test.each(Object.keys(PIECES) as (keyof typeof PIECES)[])("the numbers of “%s” can be moved", fits, 120_000);
  // TRLC-LINKS: REQ-SND-984
  async function ownOnes(): Promise<void> {
    expect(await canAllMove(beginning(which), () => true)).toBeGreaterThan(2);
  }
  test("its own numbers and knobs can be moved", ownOnes, 120_000);
});

describe("what makes the sound louder", () => {
  const STRENGTH = { lo: 0.01, hi: 100, log: true } as const;
  // TRLC-LINKS: REQ-SND-964
  function goesOnlyDown(target: Parameters<typeof endsOf>[0], ends: number[]): void {
    expect(endsOf(target)).toEqual(ends);
  }
  test.each<[Parameters<typeof endsOf>[0], number[]]>([
    [{ name: "Strength", v: 0.3, range: STRENGTH }, [0.075, 0.3]],
    [{ name: "Lift", v: 9, range: { lo: -18, hi: 18, unit: "dB" } }, [-3, 9]],
    [{ name: "Volume", v: 6, range: { lo: 0, hi: 10 } }, [3, 6]],
    [{ name: "Volume", v: 0, range: { lo: 0, hi: 10 } }, [0, 3]],
    [{ name: "Limit", v: 900, range: { lo: 100, hi: 12000, log: true, unit: "Hz" } }, [300, 2700]],
  ])("goes no higher than it stood, unless it stood at the lowest: $name at $v", goesOnlyDown);
  // TRLC-LINKS: REQ-SND-964
  async function staysBelow(): Promise<void> {
    const text = beginning("guitar");
    const m = (await numbersOf(text, "guitar")).find((x) => x.part.name === "loudness")!;
    const top = (w: Float32Array) => w.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
    const now = top(await wave(withWay(text, moves("wave", m, m.part)), "guitar"));
    expect(now).toBeLessThanOrEqual(top(await wave(text, "guitar")) * 1.01);
  }
  test("a slow wave on the loudness makes no moment louder than before", staysBelow);
});

describe("a number that is moved", () => {
  const TAKE = {
    name: "Brightness",
    knob: "Brightness",
    unit: "Hz",
    lo: 50,
    hi: 9000,
    log: true,
    low: "",
    high: "",
  } as const;
  /** The number itself in place of a sound, as a share of the way between its two ends. */
  // TRLC-LINKS: REQ-SND-984
  async function wayOf(k: Mover, which: Beginning): Promise<Float32Array> {
    const gifts = `freq = hslider("freq", 220, 20, 8000, 1);\ngain = hslider("gain", 0.5, 0, 1, 0.01);\ngate = button("gate");\n`;
    const text = `import("stdfaust.lib");\n${which === "keys" ? gifts : ""}part = ${which === "keys" ? "" : "!, "}(1000 / 10000);\nprocess = part;`;
    const program = parse(text);
    const all = allDefinitions(program);
    const part = all.find((d) => d.name === "part")!;
    const [x] = [...text.matchAll(/1000 /g)].map((m) => ({
      t: "number" as const,
      text: "1000",
      from: m.index,
      to: m.index + 4,
    }));
    const m: Movable = {
      program,
      all,
      part,
      hears: true,
      labels: [],
      target: ofNumber({ t: "number", x, take: TAKE, of: "", outer: part })!,
    };
    expect(moversFor(m)).toContain(k);
    return (await wave(withWay(text, moves(k, m, part)), which)).map((v) => v * 10000);
  }
  // TRLC-LINKS: REQ-SND-984
  async function staysBetween(k: Mover, which: Beginning): Promise<void> {
    const way = await wayOf(k, which);
    const [lo, hi] = [way.reduce((a, b) => Math.min(a, b)), way.reduce((a, b) => Math.max(a, b))];
    expect(lo).toBeGreaterThanOrEqual(329);
    expect(hi).toBeLessThanOrEqual(3001);
    if (k !== "pedal") expect(hi / lo, "how far it goes").toBeGreaterThan(k === "strength" ? 1.05 : 1.5);
    // a hundredth of an octave from one sample to the next would be heard as a click
    const step = way.reduce((most, v, i) => (i ? Math.max(most, Math.abs(Math.log2(v / way[i - 1]))) : 0), 0);
    expect(step, "the largest step in octaves").toBeLessThan(0.02);
  }
  const PLAYED_BY: [Mover, Beginning][] = [
    ["wave", "guitar"],
    ["hard", "guitar"],
    ["pedal", "guitar"],
    ["strength", "keys"],
    ["pitch", "keys"],
    ["time", "keys"],
  ];
  test.each(PLAYED_BY)("by “%s” stays between its ends and does not jump (%s)", staysBetween, 60_000);
  // TRLC-LINKS: REQ-SND-984
  function hasAll(): void {
    expect(PLAYED_BY.map(([k]) => k).toSorted()).toEqual(Object.keys(MOVERS).toSorted());
  }
  test("has all kinds tried here", hasAll);
});
