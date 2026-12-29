// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a preset of the unit has and the studio does not know comes back as it was.
import { describe, expect, test } from "vitest";
import cases from "../../open-sharc-sounds/protocol/every-function.json" with { type: "json" };
import type { ModuleInfo } from "../src/lib/faustui.ts";
import { Keeper } from "../src/lib/kept.ts";
import { type Preset, withBlock, withoutBlock } from "../src/lib/preset.ts";
import { fromFile, toFile } from "../src/lib/presetfile.ts";
import { shownJob } from "../src/pages/presets/jobs.ts";
import { parts } from "./helpers.ts";

const [TIME] = parts.params;
const labels = ["Drive", "Tone", "Level"];
const info = {
  params: labels.map((label) => ({ ...TIME, label, min: -100, max: 100, def: 0 })),
  ui: { ...parts.ui, pages: [] },
} as unknown as ModuleInfo;
const through = (f: unknown, known: boolean) => {
  const infoOf = () => (known ? info : undefined);
  return JSON.parse(JSON.stringify(toFile(fromFile(JSON.stringify(f), infoOf), infoOf)));
};
const read = (f: unknown) => fromFile(JSON.stringify(f), () => info);

describe("a preset of the unit with every function", () => {
  // TRLC-LINKS: REQ-SND-936
  function comesBackFieldByField(): void {
    expect(cases.length).toBeGreaterThan(0);
    for (const { f, known } of cases.flatMap((c) => [true, false].map((k) => ({ f: c, known: k })))) {
      const back = through(f, known);
      const idle = back.pedals.filter((m: { do: string }) => m.do === "none");
      for (const m of idle) Object.assign(m, { heel: 0, toe: 1 }); // as when left out
      expect(back, `${f.name}, sounds known: ${known}`).toEqual(f);
    }
  }
  test("comes back field by field", comesBackFieldByField);
  // TRLC-LINKS: REQ-SND-691, REQ-SND-934
  function isTheSameOnTheSecondWay(): void {
    for (const f of cases) expect(through(through(f, true), true)).toEqual(through(f, true));
  }
  test("is the same on the second way", isTheSameOnTheSecondWay);
});

const BLOCK = { module: "org.a", version: "1.0.0", on: true, values: [1, 2, 3] };
/** Fields and jobs that no unit of today has. */
const NEWER = {
  v: 1,
  name: "Newer",
  colour: { hue: 7, marks: ["a", null, true] },
  parts: {
    guitar: { level: 0, pan: 0, mute: false, width: 0.5, blocks: [{ ...BLOCK, link: 3 }, BLOCK] },
    keys: { glide: 4 },
  },
  snapshots: [{ name: "One", on: [], tempo: 93.5, values: [], light: "red" }],
  footswitches: [
    { do: "freeze", at: ["guitar", 1], ms: 40 },
    { do: "sing", loud: true },
  ],
  pedals: [{ do: "blend", at: ["guitar", 1], heel: 0.2, toe: 0.7 }],
};
describe("what a newer unit wrote", () => {
  // TRLC-LINKS: REQ-SND-936
  function comesBack(): void {
    const back = through(NEWER, true);
    expect(back.colour).toEqual(NEWER.colour);
    expect(back.parts.guitar).toMatchObject({ width: 0.5, blocks: [{ link: 3 }, {}] });
    expect(back.parts.keys.glide).toBe(4);
    expect(back.snapshots[0]).toMatchObject({ tempo: 93.5, light: "red" });
    expect(back.footswitches.slice(0, 2)).toEqual(NEWER.footswitches);
    expect(back.pedals[0]).toEqual(NEWER.pedals[0]);
  }
  test("comes back", comesBack);
  // TRLC-LINKS: REQ-SND-936, REQ-SND-745
  function goesWithItsBlock(): void {
    const p = read(NEWER);
    const [, b] = p.blocks;
    const at = (q: Preset) => {
      const f = toFile(q, () => info);
      return [f.footswitches![0].at, f.pedals![0].at];
    };
    expect(at(withBlock(p, b, 0))).toEqual([
      ["guitar", 0],
      ["guitar", 0],
    ]);
    const without = toFile(withoutBlock(p, b.key), () => info);
    expect([without.footswitches![0], without.pedals![0]]).toEqual([{ do: "none" }, { do: "none" }]);
    expect(without.footswitches![1]).toEqual(NEWER.footswitches[1]);
  }
  test("goes with its block", goesWithItsBlock);
  // TRLC-LINKS: REQ-SND-936
  function isShownAsSetOnTheUnit(): void {
    const p = read(NEWER);
    expect(shownJob(p, p.switches[0])).toEqual({ text: "Set on the unit", lit: false });
  }
  test("is shown as set on the unit", isShownAsSetOnTheUnit);
});

describe("what a stranger's file brings", () => {
  // TRLC-LINKS: REQ-SND-690, REQ-SND-936
  function isBounded(): void {
    const rest = (v: object) => new Keeper().rest(v as Record<string, unknown>, []);
    const many = rest({ list: Array.from({ length: 100_000 }, (_, i) => i), text: "x".repeat(9999) })!;
    expect(JSON.stringify(many).length).toBeLessThan(20_000);
    let deep: unknown = 1;
    for (let i = 0; i < 5000; i++) deep = [deep];
    expect(JSON.stringify(rest({ deep })).length).toBeLessThan(50);
    const bad = rest(JSON.parse('{"__proto__":{"evil":1},"constructor":2,"good":3}'));
    expect(bad).toEqual({ good: 3 });
    expect((bad as { evil?: number }).evil).toBeUndefined();
  }
  test("is bounded", isBounded);
  // TRLC-LINKS: REQ-SND-936
  function isNothingWhenAllIsKnown(): void {
    expect(new Keeper().rest({ a: 1 }, ["a"])).toBeUndefined();
  }
  test("is nothing when all is known", isNothingWhenAllIsKnown);
});
