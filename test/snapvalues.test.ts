// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// How many values the snapshots of a preset file cost, and that every snapshot still sounds as it was made.
import { describe, expect, test } from "vitest";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import { emptyPreset, type Preset, type PresetBlock, type Snapshot } from "../src/lib/preset.ts";
import { fromFile, type PresetFile, toFile } from "../src/lib/presetfile.ts";
import { commonest, MOST_VALUES, tooManyValues } from "../src/lib/snapvalues.ts";
import { parts } from "./helpers.ts";

const [TIME] = parts.params;
const COUNT = 13;
const KNOBS = Array.from({ length: COUNT }, (_, i) => `Knob ${i}`);
const params = KNOBS.map((label) => ({ ...TIME, label, min: 0, max: 1000, def: 5 }));
const info = { params, ui: { ...parts.ui, pages: [] } } as unknown as ModuleInfo;
const infoOf = () => info;
const block: PresetBlock = {
  ...{ key: "a", part: "guitar", module: "org.knobs", version: "1.0.0", item: "" },
  ...{ on: true, stereo: false, params: {}, data: {} },
};
/** Every knob of the used snapshots at the value that `value` gives; null for a snapshot that is not used. */
// TRLC-LINKS: REQ-SND-934
function preset(value: (snapshot: number, knob: number) => number | null): Preset {
  const p = emptyPreset("Turned");
  return {
    ...p,
    blocks: [block],
    snapshots: p.snapshots.map((s, n) => {
      const all = KNOBS.map((label, k) => [label, value(n, k)] as const);
      const used = all.every(([, v]) => v !== null);
      const params: Snapshot["params"] = used ? { a: Object.fromEntries(all) as Record<string, number> } : {};
      return { ...s, used, params };
    }),
  };
}
const written = (p: Preset): PresetFile => toFile(p, infoOf);
const costs = (f: PresetFile) => f.snapshots!.map((s) => s.values!.length);
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** The values of a snapshot as the unit plays them. */
// TRLC-LINKS: REQ-SND-934
function played(f: PresetFile, n: number): (number | null)[] {
  const values = [...f.parts.guitar!.blocks![0].values!];
  for (const [, , k, v] of f.snapshots![n].values!) values[k] = v;
  return values;
}

describe("the snapshots of a preset file", () => {
  // TRLC-LINKS: REQ-SND-934
  function costNothingBeforeTheyAreUsed(): void {
    const f = written(preset((n, k) => (n === 0 ? 100 + k : null)));
    expect(sum(costs(f))).toBe(0);
    for (let n = 0; n < 8; n++) expect(played(f, n)).toEqual(KNOBS.map((_, k) => 100 + k));
  }
  test("cost nothing before they are used", costNothingBeforeTheyAreUsed);
  // TRLC-LINKS: REQ-SND-934
  function costLeastWhenMostOfThemAreAlike(): void {
    // The first is one way, the next five another, and two are not used: as the first. Three differ from five.
    const p = preset((n, k) => (n === 0 ? k : n < 6 ? 500 + k : null));
    const f = written(p);
    expect(costs(f)).toEqual([COUNT, 0, 0, 0, 0, 0, COUNT, COUNT]);
    expect(played(f, 0)).toEqual(KNOBS.map((_, k) => k));
    expect(played(f, 3)).toEqual(KNOBS.map((_, k) => 500 + k));
    expect(played(f, 7)).toEqual(played(f, 0));
  }
  test("cost least when most of them are alike", costLeastWhenMostOfThemAreAlike);
  // TRLC-LINKS: REQ-SND-934
  function keepTheirValuesWhenAllDiffer(): void {
    const f = written(preset((n, k) => n * 20 + k + 1));
    expect(sum(costs(f))).toBe(7 * COUNT);
    for (let n = 0; n < 8; n++) expect(played(f, n)).toEqual(KNOBS.map((_, k) => n * 20 + k + 1));
  }
  test("keep their values when all differ", keepTheirValuesWhenAllDiffer);
  // TRLC-LINKS: REQ-SND-934
  function takeTheBlocksValueForAControlTheyDoNotSet(): void {
    const p = preset((n) => (n < 2 ? 5 : null));
    p.blocks = [{ ...block, params: { "Knob 0": 7 } }];
    p.snapshots[1].params = { a: { "Knob 1": 9 } };
    const f = written(p);
    expect([played(f, 0).slice(0, 2), played(f, 1).slice(0, 2)]).toEqual([
      [5, 5],
      [7, 9],
    ]);
  }
  test("take the block's value for a control that they do not set", takeTheBlocksValueForAControlTheyDoNotSet);
  // TRLC-LINKS: REQ-SND-744, REQ-SND-934
  function areFreeAgainAfterTheWayThroughTheUnit(): void {
    const p = preset((n) => (n === 0 || n === 4 ? 300 + n : null));
    p.snapshots[5].name = "Mine";
    const back = fromFile(JSON.stringify(written(p)), infoOf);
    expect(back.snapshots.map((s) => s.used)).toEqual([true, false, false, false, true, true, false, false]);
    expect(costs(written(back))).toEqual(costs(written(p)));
  }
  test("are free again after the way through the unit", areFreeAgainAfterTheWayThroughTheUnit);
});

/** A file whose snapshots set this many values. */
const file = (...n: number[]) => ({ snapshots: n.map((k, i) => ({ name: `S${i}`, values: Array(k).fill(0) })) });
describe("the limit of the unit", () => {
  // TRLC-LINKS: REQ-SND-935
  function isKeptAtItsValueAndToldAboveIt(): void {
    expect(MOST_VALUES).toBe(96);
    expect(tooManyValues(file(0, 90, 6))).toBeNull();
    expect(tooManyValues({})).toBeNull();
    const why = tooManyValues(file(0, 90, 7));
    expect(why).toContain("change 97 settings, and the unit keeps 96. S1 changes 90 of them.");
  }
  test("is kept at its value and told above it", isKeptAtItsValueAndToldAboveIt);
  // TRLC-LINKS: REQ-SND-935
  function countsEightThatAllDiffer(): void {
    const differs = (knobs: number) => written(preset((n, k) => (k < knobs ? n * 20 + k : 1)));
    expect(tooManyValues(differs(13))).toBeNull(); // 7 x 13 = 91
    const two = preset((n, k) => n * 20 + k);
    two.blocks = [block, { ...block, key: "b", part: "keys" }];
    two.snapshots = two.snapshots.map((s) => ({ ...s, params: { a: s.params.a, b: s.params.a } }));
    expect(tooManyValues(written(two))).toContain("change 182 settings");
  }
  test("counts eight that all differ", countsEightThatAllDiffer);
  // TRLC-LINKS: REQ-SND-934
  function theCommonestValueIsTheBlocksOwnWhenNoneIsMoreFrequent(): void {
    expect(commonest(1, [1, 2, 1, 2])).toBe(1);
    expect(commonest(1, [1, 2, 2])).toBe(2);
    expect(commonest(1, [3, 2])).toBe(3);
    expect(commonest(1, [2, 2, null])).toBeNull();
  }
  test("starts from the commonest value", theCommonestValueIsTheBlocksOwnWhenNoneIsMoreFrequent);
});
