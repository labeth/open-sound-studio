// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A new version of a sound and the presets of the unit that play the old one. The browser's store is a map here.
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Param } from "../src/lib/faustui.ts";
import { type ModuleParts, newSeed, readModule, writeModule } from "../src/lib/ohx.ts";
import type { PresetFile } from "../src/lib/presetfile.ts";
import type { UnitBuilder } from "../src/lib/unitbuild.ts";
import { good, parts, partsWith } from "./helpers.ts";

const stored = vi.hoisted(() => new Map<string, unknown>());
const put = vi.hoisted(() => vi.fn());
vi.mock("../src/state/db.ts", () => ({
  db: {
    get: async (s: string, k: string) => structuredClone(stored.get(`${s}/${k}`)),
    all: async () => [],
    put,
    del: async (s: string, k: string) => void stored.delete(`${s}/${k}`),
  },
}));
vi.mock("../src/lib/unitbuild.ts", () => ({ builder: async () => ({ build: vi.fn<UnitBuilder["build"]>() }) }));
const { Change, says } = await import("../src/lib/newversion.ts");
const { MockUnit } = await import("../src/lib/mockunit.ts");
const { notices } = await import("../src/state/app.ts");
const { addToUnit, answerInstall, question } = await import("../src/state/install.ts");
const { makers, origins } = await import("../src/state/makers.ts");
const { findUnfinished, goOn, unfinished } = await import("../src/state/newversion.ts");
const { connect, items, unit } = await import("../src/state/unit.ts");
type Sound = import("../src/state/library.ts").Sound;
type MockState = import("../src/lib/mockunit.ts").MockState;

const knob = (label: string, [min, max]: [number, number], def: number): Param => ({
  ...{ label, min, max, def, step: 0, smooth: true, integer: false, tempo: false },
});
const uiOf = (l: Param[], choices: Record<string, [string, number][]> = {}): ModuleParts["ui"] => ({
  ...parts.ui,
  pages: [
    { title: "Main", items: l.map((q, p) => ({ p, label: q.label, widget: "knob", choices: choices[q.label] })) },
  ],
});
const OLD = [knob("Time", [0, 1000], 380), knob("Mode", [0, 2], 0), knob("Tone", [0, 1], 0.5)];
const NOW = [knob("Mode", [0, 2], 0), knob("Mix", [0, 1], 0.3), knob("Time", [0, 500], 380)];
const MODES: [string, number][] = [
  ["Tape", 0],
  ["Digital", 1],
  ["Reverse", 2],
];
/** The version 1.2.0 of a sound, and 1.3.0 with a control less, one more, a shorter one and other numbers. */
const V1 = { params: OLD, ui: uiOf(OLD, { Mode: MODES }) };
const V2: Partial<ModuleParts> = {
  params: NOW,
  ui: uiOf(NOW, { Mode: [MODES[2], ["Digital", 1], ["Tape", 2]].map(([t], i) => [t as string, i]) }),
  meta: { ...parts.meta, version: "1.3.0" },
};
// TRLC-LINKS: REQ-SND-941
async function sound(p: Partial<ModuleParts>, seed: Uint8Array | null): Promise<Sound> {
  const { info } = await good("process = _;");
  const file = await writeModule(partsWith(p), seed);
  return { id: "r", origin: "mine", lang: "faust", info, print: null, presets: [], modified: 0, file };
}
const seed = newSeed();
const presetWith = (item: string): PresetFile => ({
  ...{ v: 1, name: "Verse", tempo: 120, snapshot: 0 },
  parts: {
    guitar: { blocks: [{ module: parts.meta.module!, version: "1.2.0", item, on: true, values: [800, 1, 0.9] }] },
  },
  snapshots: [
    { name: "S1", on: [["guitar", 0]], values: [] },
    { name: "S2", on: [["guitar", 0]], values: [["guitar", 0, 0, 100], ["guitar", 0, 1, 0], ["guitar", 0, 2, 0]] }, // biome-ignore format: a line
  ],
  footswitches: [{ do: "hold", at: ["guitar", 0], param: 1 }, { do: "hold", at: ["guitar", 0], param: 2 }, { do: "tap" }], // biome-ignore format: a line
  pedals: [{ do: "param", at: ["guitar", 0], param: 0, heel: 0.25, toe: 1 }],
});
describe("the settings of a sound", () => {
  // TRLC-LINKS: REQ-SND-941
  async function goOverByName(): Promise<void> {
    const [a, b] = await Promise.all([V1, V2].map(async (v) => readModule((await sound(v, null)).file!)));
    const change = new Change(a, b);
    const p = change.preset(presetWith(a.id));
    expect(p.parts.guitar!.blocks![0]).toMatchObject({ item: b.id, version: "1.3.0", values: [1, null, 500] });
    expect(p.snapshots![1].values).toEqual([["guitar", 0, 2, 100], ["guitar", 0, 0, 2]]); // biome-ignore format: a line
    expect(p.footswitches!.map((s) => [s.do, s.param])).toEqual([["hold", 0], ["none", undefined], ["tap", undefined]]); // biome-ignore format: a line
    expect(p.pedals![0]).toMatchObject({ param: 2, heel: 0.5, toe: 1 });
    expect(change.lost).toEqual({ gone: 3, limited: 1 }); // Tone: its value, in a snapshot, on a footswitch
  }
  test("go over by the name of the control, and a choice by its text", goOverByName);
  // TRLC-LINKS: REQ-SND-941
  function whatWasSentIsCompared(): void {
    expect(says({ a: [1, 0.30000001], more: 1 }, { a: [null, 0.3] })).toBe(true);
    for (const there of [{ a: [1] }, { a: [1, 0.31] }, { a: null }, {}, null])
      expect(says(there, { a: [null, 0.3] })).toBe(false);
  }
  test("are compared with what the unit has, but for what it fills in", whatWasSentIsCompared);
});

let state: MockState;
/** A trial unit with the old version, which three presets play; the last one plays. */
// TRLC-LINKS: REQ-SND-941
async function oldOnUnit(by: Uint8Array | null): Promise<string> {
  await addToUnit(await sound(V1, by));
  const [{ id }] = items.value;
  for (const slot of [0, 3, 5]) await unit().putPreset(slot, JSON.stringify({ ...presetWith(id), name: `P${slot}` }));
  await unit().putPreset(7, JSON.stringify({ v: 1, name: "Other", parts: {} }));
  await unit().selectPreset(5);
  now();
  return id;
}
/** The file that each preset plays. */
const played = () =>
  Object.fromEntries(
    Object.entries(state.presets).map(([n, j]) => [n, (JSON.parse(j) as PresetFile).parts.guitar?.blocks?.[0]?.item]),
  );
const idOf = async (s: Sound) => (await readModule(s.file!)).id;
const said = () => notices.value.at(-1)!.text;
beforeEach(async () => {
  vi.restoreAllMocks();
  put.mockImplementation(async (s: string, k: string, v: unknown) => void stored.set(`${s}/${k}`, structuredClone(v)));
  stored.clear();
  [notices.value, origins.value, makers.value] = [[], {}, {}];
  unfinished.value = null;
  await connect("practice");
  state = stored.get("kv/trial-unit") as MockState;
});
/** What the trial unit has stored last. */
const now = () => (state = stored.get("kv/trial-unit") as MockState);
describe("a new version", () => {
  // TRLC-LINKS: REQ-SND-941, REQ-SND-948
  async function takesThePlaceOfTheOldOne(): Promise<void> {
    const old = await oldOnUnit(seed);
    const newer = await sound(V2, seed);
    const id = await idOf(newer);
    await addToUnit(newer);
    expect(question.value).toBeNull();
    now();
    expect(played()).toEqual({ 0: id, 3: id, 5: id, 7: undefined });
    expect(items.value.map((i) => i.id)).toEqual([id]);
    expect(JSON.parse(await unit().getPreset(0xffff)).parts.guitar.blocks[0].item).toBe(id);
    expect(said()).toMatch(/^The new .* is in 3 presets now\. 9 settings of a control .*\. 3 settings brought into/);
    notices.value.at(-1)!.action!.run();
    await vi.waitFor(() => expect(said()).toMatch(/^The old .* is back in its presets$/));
    now();
    expect(played()).toEqual({ 0: old, 3: old, 5: old, 7: undefined });
    expect(items.value.map((i) => i.id)).toEqual([old]);
  }
  test("by the same maker takes the place of the old one, and undo brings that back", takesThePlaceOfTheOldOne);
  // TRLC-LINKS: REQ-SND-676, REQ-SND-941
  async function thatIsNotSignedIsAskedAbout(): Promise<void> {
    const old = await oldOnUnit(null);
    const newer = await sound(V2, seed);
    await addToUnit(newer);
    expect(question.value?.replaces).toMatchObject({ item: { id: old }, sure: false, presets: ["P0", "P3", "P5"] });
    await answerInstall(false);
    expect(items.value).toHaveLength(1);
    await addToUnit(newer);
    await answerInstall(true, { keepBoth: true });
    now();
    expect([items.value.length, new Set(Object.values(played()))]).toEqual([2, new Set([old, undefined])]);
  }
  test("is asked about when one of them is not signed, and both can stay", thatIsNotSignedIsAskedAbout);
  // TRLC-LINKS: REQ-SND-941
  async function ofSomebodyElseIsAnotherSound(): Promise<void> {
    const old = await oldOnUnit(seed);
    await addToUnit(await sound(V2, newSeed()));
    expect(question.value).toBeNull();
    expect([items.value.length, now().presets[0].includes(old)]).toEqual([2, true]);
  }
  test("with the key of somebody else is another sound", ofSomebodyElseIsAnotherSound);
  // TRLC-LINKS: REQ-SND-941
  async function thatWaitsChangesNothing(): Promise<void> {
    const old = await oldOnUnit(seed);
    vi.spyOn(unit(), "allowItem").mockResolvedValue({ waits: true, held: false, namesake: true });
    await addToUnit(await sound(V2, seed));
    expect(said()).toContain(
      "waits on the unit for your yes, so the presets still play the old one. Allow it there, and add it again.",
    );
    now();
    expect(played()).toEqual({ 0: old, 3: old, 5: old, 7: undefined });
  }
  test("that the unit holds back changes no preset", thatWaitsChangesNothing);
  // TRLC-LINKS: REQ-SND-948
  async function changesNothingThatIsNotKept(): Promise<void> {
    const old = await oldOnUnit(seed);
    const normal = put.getMockImplementation()!;
    put.mockImplementation(async (s: string, k: string, v: unknown) => {
      if (k === "new-version") throw new Error("full");
      return normal(s, k, v);
    });
    await addToUnit(await sound(V2, seed));
    now();
    expect(played()).toEqual({ 0: old, 3: old, 5: old, 7: undefined });
  }
  test("changes no preset that cannot be kept here before", changesNothingThatIsNotKept);
  // TRLC-LINKS: REQ-SND-941
  async function thatDoesNotFitLeavesThePreset(): Promise<void> {
    const old = await oldOnUnit(seed);
    const newer = await sound({ ...V2, header: { ...parts.header, cyclesBound: 150_000 } }, seed);
    const twice = presetWith(old);
    twice.parts.guitar!.blocks = Array.from({ length: 4 }, () => twice.parts.guitar!.blocks![0]);
    await unit().putPreset(3, JSON.stringify({ ...twice, name: "Full" }));
    await addToUnit(newer);
    now();
    const id = await idOf(newer);
    expect(played()).toEqual({ 0: id, 3: old, 5: id, 7: undefined });
    expect(items.value).toHaveLength(2);
    expect(said()).toContain("Full still plays the old one");
  }
  test("that does not fit leaves the preset as it is, and names it", thatDoesNotFitLeavesThePreset);
  // TRLC-LINKS: REQ-SND-941
  async function doesNotTouchUnstoredEdits(): Promise<void> {
    const old = await oldOnUnit(seed);
    await unit().livePreset(JSON.stringify({ ...presetWith(old), name: "Edited" }));
    await addToUnit(await sound(V2, seed));
    now();
    expect(played()[5]).toBe(old);
    expect(JSON.parse(await unit().getPreset(0xffff)).name).toBe("Edited");
    expect(said()).toContain("P5 still plays the old one");
  }
  test("leaves a preset with edits that are not stored alone", doesNotTouchUnstoredEdits);
  // TRLC-LINKS: REQ-SND-941, REQ-SND-948
  async function goesOnAfterACut(): Promise<void> {
    const send = MockUnit.prototype.send;
    let cuts = 0;
    for (let after = 0, isDone = false; !isDone; after++) {
      stored.clear();
      [notices.value, unfinished.value] = [[], null];
      await connect("practice");
      now();
      const old = await oldOnUnit(seed);
      const newer = await sound(V2, seed);
      const id = await idOf(newer);
      let left = after;
      const cut = vi.spyOn(MockUnit.prototype, "send").mockImplementation(function (
        this: InstanceType<typeof MockUnit>,
        f,
      ) {
        if (left-- > 0) return send.call(this, f);
        return this.close();
      });
      await addToUnit(newer);
      isDone = left >= 0;
      cut.mockRestore();
      now();
      const both = [old, id].filter((x) => Object.values(played()).includes(x));
      for (const x of both) expect(Object.keys(now().files), `cut after ${after}`).toContain(x); // no preset is silent
      if (isDone) break;
      cuts++;
      await connect("practice");
      await vi.waitFor(() => expect(notices.value.length).toBeGreaterThan(0));
      await findUnfinished();
      if (unfinished.value) expect(said()).toContain("The link was lost while presets went over to the new");
      if (unfinished.value) await goOn();
      else await addToUnit(newer);
      now();
      expect(Object.values(played()).filter(Boolean), `cut after ${after}`).toEqual([id, id, id]);
    }
    expect(cuts).toBeGreaterThan(20);
  }
  test("goes on after the link was lost at any moment", goesOnAfterACut, 180_000);
});
