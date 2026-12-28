// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { beforeEach, describe, expect, test } from "vitest";
import { KIND_MODEL } from "../src/lib/dataitem.ts";
import { blocksOf, isOn, MAX_BLOCKS, type PresetBlock, paramsOf } from "../src/lib/preset.ts";
import { notices } from "../src/state/app.ts";
import { dataItems } from "../src/state/data.ts";
import { type Sound, sounds } from "../src/state/library.ts";
import { takeNote } from "../src/state/notes.ts";
import {
  addBlock,
  block,
  blocked,
  bring,
  chooseData,
  createPreset,
  fitWith,
  hasInputChoice,
  helpfulMono,
  helpfulMove,
  mixedDown,
  moveBlock,
  part,
  preset,
  presetFit,
  runsTwice,
  setParams,
  setStereo,
  sizeHere,
  toggleBlock,
  toSnapshot,
  useInAll,
} from "../src/state/presets.ts";
import { noteStored, slotOf } from "../src/state/stored.ts";
import { redo, undo } from "../src/state/undo.ts";
import { items, unitPresets } from "../src/state/unit.ts";
import { good } from "./helpers.ts";

/** A sound of the player's library. */
// TRLC-LINKS: REQ-SND-742
async function sound(name: string, size = ""): Promise<Sound> {
  const source = `declare name "${name}"; declare helix_module "org.test.${name}"; ${size}
process = _*hslider("Gain", 1, 0, 10, 0.1);`;
  const { info } = await good(source);
  return {
    id: name,
    origin: "mine",
    lang: "faust",
    info,
    print: null,
    presets: [],
    modified: 0,
    measured: { cycles: 20_000, code: 0, state: 0, data: 0 },
  };
}
/** A sound with these inputs and outputs. */
// TRLC-LINKS: REQ-SND-742
async function shaped(name: string, cls: "drive" | "cab" | "modulation", outs: 1 | 2): Promise<Sound> {
  const s = await sound(name);
  return { ...s, info: { ...s.info, cls, nIn: outs, nOut: outs } };
}
const [a, b, c] = await Promise.all(["a", "b", "c"].map((n) => sound(n)));
// TRLC-LINKS: REQ-SND-742
function names(): string {
  return blocksOf(preset.value!, "guitar")
    .map((x) => x.module.slice(-1))
    .join("");
}
// TRLC-LINKS: REQ-SND-744
function gain(x: PresetBlock): number | undefined {
  const p = preset.value!;
  return paramsOf(p, p.blocks.find((y) => y.key === x.key)!).Gain;
}
// TRLC-LINKS: REQ-SND-742
function anEmptyPreset(): void {
  sounds.value = [a, b, c];
  notices.value = [];
  part.value = "guitar";
  createPreset();
}
beforeEach(anEmptyPreset);
describe("the chain of a preset", () => {
  // TRLC-LINKS: REQ-SND-742
  function takesASoundAtItsPlace(): void {
    addBlock(a, 0);
    addBlock(b, 1);
    addBlock(c, 1);
    expect(names()).toBe("acb");
  }
  test("takes a sound at the place that was asked for", takesASoundAtItsPlace);
  // TRLC-LINKS: REQ-SND-722, REQ-SND-742
  function movesASound(): void {
    for (const [at, s] of [a, b, c].entries()) addBlock(s, at);
    moveBlock(preset.value!.blocks[0].key, 2);
    expect(names()).toBe("bac");
    undo();
    expect(names()).toBe("abc");
    redo();
    expect(names()).toBe("bac");
  }
  test("moves a sound, and back", movesASound);
  // TRLC-LINKS: REQ-SND-682
  async function givesAPlaceToAnotherSound(): Promise<void> {
    for (let i = 0; i < MAX_BLOCKS.guitar; i++) addBlock(a, i);
    const { key } = preset.value!.blocks[1];
    expect(addBlock(c, 1, { instead: key })).toBe(true);
    expect(names()).toBe("ac".padEnd(MAX_BLOCKS.guitar, "a"));
    undo();
    expect(names()).toBe("a".repeat(MAX_BLOCKS.guitar));
    const piano = await sound("piano", 'declare helix_size "unit";');
    createPreset();
    addBlock(a, 0);
    expect(blocked(piano)).toMatch(/uses the whole unit/);
    expect(blocked(piano, block.value!.key)).toBeNull();
  }
  test("gives the place of a sound to another one, also when it is full", givesAPlaceToAnotherSound);
  // TRLC-LINKS: REQ-SND-742, REQ-SND-755
  function isFullAtTheCountOfTheUnit(): void {
    for (let i = 0; i <= MAX_BLOCKS.guitar; i++) addBlock(a, i);
    expect(preset.value!.blocks).toHaveLength(MAX_BLOCKS.guitar);
    expect(notices.value.at(-1)?.text).toMatch(/holds \d+ sounds/);
  }
  test("is full at the count of the unit, and says so", isFullAtTheCountOfTheUnit);
  // TRLC-LINKS: REQ-SND-742, REQ-SND-755
  async function refusesASoundBesideOneThatNeedsTheWholeUnit(): Promise<void> {
    const piano = await sound("piano", 'declare helix_size "unit";');
    sounds.value = [a, piano];
    addBlock(piano, 0);
    addBlock(a, 1);
    expect(preset.value!.blocks).toHaveLength(1);
    expect(notices.value.at(-1)?.text).toMatch(/uses the whole unit/);
  }
  test("refuses a sound beside one that needs the whole unit", refusesASoundBesideOneThatNeedsTheWholeUnit);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-742
  function foreseesWhetherASoundFits(): void {
    addBlock(a, 0);
    expect(fitWith(b, 1).ok).toBe(true);
    expect(fitWith({ ...b, measured: { ...b.measured!, cycles: 260_000 } }, 1).ok).toBe(false);
  }
  test("foresees whether a sound still fits", foreseesWhetherASoundFits);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-768
  function countsWhatItsSoundsPlay(): void {
    const nano = { id: "ab", kind: KIND_MODEL, name: "Nano", size: 1, redistributable: false, uses: 0, cycles: 30_000 };
    addBlock(a, 0);
    chooseData(block.value!, "Model", { item: "ab", name: "Nano" });
    expect(presetFit.value).toMatchObject({ unknown: 1, plays: { models: 0 } });
    items.value = [nano]; // (on the unit, and not in the studio)
    expect(presetFit.value).toMatchObject({ unknown: 0, plays: { models: 1 } });
    expect(sizeHere(block.value!)).toEqual({ size: "normal", cycles: 50_000 });
    items.value = [];
    dataItems.value = [{ ...nano, author: "", bytes: new Uint8Array(), kind: KIND_MODEL, words: 26_001 }];
    expect(presetFit.value).toMatchObject({ ok: false, over: "memory" });
    dataItems.value = [];
  }
  test("counts what its sounds play, here or on the unit", countsWhatItsSoundsPlay);
});
describe("a snapshot", () => {
  // TRLC-LINKS: REQ-SND-744
  function beginsAsACopy(): void {
    addBlock(a, 0);
    const x = block.value!;
    setParams(x, { Gain: 3 });
    toggleBlock(x);
    toSnapshot(1);
    expect([gain(x), isOn(preset.value!, x)]).toEqual([3, false]);
  }
  test("begins as a copy of the one before", beginsAsACopy);
  // TRLC-LINKS: REQ-SND-744
  function keepsItsOwnValues(): void {
    addBlock(a, 0);
    const x = block.value!;
    toSnapshot(1);
    setParams(x, { Gain: 7 });
    toggleBlock(x);
    toSnapshot(0);
    expect([gain(x), isOn(preset.value!, x)]).toEqual([undefined, true]);
    toSnapshot(1);
    expect([gain(x), isOn(preset.value!, x)]).toEqual([7, false]);
  }
  test("keeps its own values and switches", keepsItsOwnValues);
  // TRLC-LINKS: REQ-SND-744
  function givesItsValuesToAll(): void {
    addBlock(a, 0);
    const x = block.value!;
    toSnapshot(1);
    setParams(x, { Gain: 7 });
    useInAll(x);
    toSnapshot(0);
    expect(gain(x)).toBe(7);
  }
  test("gives its values to all when asked", givesItsValuesToAll);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-773
  async function aDriveRunsForEachSideWhenThePlayerSaysSo(): Promise<void> {
    const [wide, drive, cab] = await Promise.all([
      shaped("w", "modulation", 2),
      shaped("d", "drive", 1),
      shaped("k", "cab", 1),
    ]);
    sounds.value = [wide, drive, cab];
    addBlock(drive, 0);
    const placed = () => preset.value!.blocks.find((x) => x.module === "org.test.d")!;
    expect(hasInputChoice(placed())).toBe(false); // the signal is mono
    addBlock(wide, 0);
    addBlock(cab, 2);
    expect(hasInputChoice(placed())).toBe(true);
    expect(mixedDown.value.has(placed().key)).toBe(true);
    expect(sizeHere(placed()).cycles).toBe(20_000);
    setStereo(placed(), true);
    expect([placed().stereo, runsTwice(placed()), sizeHere(placed()).cycles]).toEqual([true, true, 40_000]);
    expect(mixedDown.value.size).toBe(0);
    const behind = preset.value!.blocks[2];
    expect([behind.module, runsTwice(behind), hasInputChoice(behind)]).toEqual(["org.test.k", true, false]);
    undo();
    expect(placed().stereo).toBe(false);
    sounds.value = [wide, { ...drive, measured: { ...drive.measured!, cycles: 200_000 } }, cab];
    setStereo(placed(), true);
    expect(placed().stereo).toBe(false);
    expect(notices.value.at(-1)?.text).toMatch(/no room to run it twice/);
  }
  test(
    "a drive runs for each side when the player says so and there is room",
    aDriveRunsForEachSideWhenThePlayerSaysSo,
  );
  // TRLC-LINKS: REQ-SND-773, REQ-SND-774
  async function theWayOutIsMonoFirstThenAMove(): Promise<void> {
    const [wide, drive, cab] = await Promise.all([
      shaped("w", "modulation", 2),
      shaped("d", "drive", 1),
      shaped("k", "cab", 1),
    ]);
    const all = (cycles: number) =>
      [wide, drive, cab].map((s) => ({ ...s, measured: { ...s.measured!, cycles: s === wide ? 1000 : cycles } }));
    sounds.value = all(50_000);
    for (const s of [cab, drive, wide]) addBlock(s, 0);
    const [w, d, k] = preset.value!.blocks;
    setStereo(d, true);
    expect([presetFit.value!.ok, helpfulMono.value, helpfulMove.value]).toEqual([true, undefined, null]);
    sounds.value = all(130_000);
    expect(presetFit.value!.ok).toBe(false);
    expect([helpfulMono.value?.key, helpfulMove.value]).toEqual([d.key, null]);
    setStereo(preset.value!.blocks[1], false);
    expect(presetFit.value!.ok).toBe(true);
    moveBlock(d.key, 0); // now the cabinet runs twice, and nobody chose that
    sounds.value = all(150_000);
    expect([helpfulMono.value, helpfulMove.value]).toEqual([undefined, [w.key, k.key]]);
  }
  test("the way out is a mono input first, then a move", theWayOutIsMonoFirstThenAMove);
});
describe("a sound of the library", () => {
  // TRLC-LINKS: REQ-SND-778
  async function goesWithItsValuesToTheEndOfThePreset(): Promise<void> {
    addBlock(a, 0);
    const to = preset.value!;
    createPreset();
    bring(b, { Gain: 4 }, to);
    expect(preset.value!.id).toBe(to.id);
    expect(blocksOf(preset.value!, "guitar").map((x) => [x.module, x.params])).toEqual([
      ["org.test.a", {}],
      ["org.test.b", { Gain: 4 }],
    ]);
    expect(notices.value.at(-1)?.text).toBe(`Added b to ${to.name}`);
  }
  test("goes with its values to the end of the preset", goesWithItsValuesToTheEndOfThePreset);
  // TRLC-LINKS: REQ-SND-778
  async function thatIsAnInstrumentTakesThePlaceOfTheOther(): Promise<void> {
    const of = async (name: string, cls: "synth" | "keys"): Promise<Sound> => {
      const s = await sound(name);
      return { ...s, info: { ...s.info, cls, nIn: 0 } };
    };
    bring(await of("one", "synth"), {}, null);
    addBlock(a, 1);
    bring(await of("two", "keys"), {}, preset.value);
    expect(blocksOf(preset.value!, "keys").map((x) => x.module)).toEqual(["org.test.two", "org.test.a"]);
  }
  test("that is an instrument takes the place of the other one", thatIsAnInstrumentTakesThePlaceOfTheOther);
});
// TRLC-LINKS: REQ-SND-686
function aLaterChangeIsKnown(): void {
  addBlock(a, 0);
  const p = preset.value!;
  noteStored(p, 2);
  expect(slotOf(p)).toBeNull(); // the connected unit does not have it
  unitPresets.value = { ...unitPresets.value, list: [{ slot: 2, name: p.name }] };
  expect(slotOf(p)).toEqual({ slot: 2, older: false });
  expect(slotOf({ ...p, modified: p.modified + 1 })).toEqual({ slot: 2, older: true });
  noteStored({ ...p, id: "other" }, 2);
  expect(slotOf(p)).toBeNull();
  takeNote("stored", { [p.id]: { slot: 2, name: p.name, modified: 0 } });
  expect(slotOf(p)?.older).toBe(true);
}
test("a preset that was changed after it went to the unit is known", aLaterChangeIsKnown);
