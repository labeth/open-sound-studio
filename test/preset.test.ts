// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import {
  atSnapshot,
  blocksOf,
  emptyPreset,
  inSnapshot,
  isOn,
  type Preset,
  type PresetBlock,
  paramsOf,
  withBlock,
  withoutBlock,
} from "../src/lib/preset.ts";
import { fromFile, type Meant, toFile } from "../src/lib/presetfile.ts";
import { decodeJob, encodeJob } from "../src/pages/presets/jobs.ts";
import { nextStep, resized } from "../src/pages/presets/pattern.tsx";
import { parts } from "./helpers.ts";

const info = { title: "Echo", params: parts.params, ui: parts.ui } as ModuleInfo;
const infoOf = ({ module }: Meant) => (module === "org.echo" ? info : undefined);
const block = (key: string, part: PresetBlock["part"] = "guitar"): PresetBlock => ({
  key,
  part,
  module: "org.echo",
  version: "1.0.0",
  item: "",
  on: true,
  stereo: false,
  params: {},
  data: {},
});
const two = (): Preset => withBlock(withBlock(emptyPreset("P"), block("a"), 0), block("b"), 1);
const keysOf = (p: Preset) => blocksOf(p, "guitar").map((b) => b.key);
describe("a chain", () => {
  // TRLC-LINKS: REQ-SND-742
  function blocksAreAddedMovedAndKeptApartByPart(): void {
    const p = withBlock(two(), block("k", "keys"), 0);
    expect(keysOf(withBlock(p, p.blocks[0], 1))).toEqual(["b", "a"]);
    expect(blocksOf(p, "keys")).toHaveLength(1);
  }
  test("blocks are added, moved and kept apart by part", blocksAreAddedMovedAndKeptApartByPart);
  // TRLC-LINKS: REQ-SND-745
  function aNewBlockGetsTheFirstFreeFootswitchAndLeavesItWhenItGoes(): void {
    expect(two().switches.slice(0, 2)).toEqual([
      { do: "block", block: "a" },
      { do: "block", block: "b" },
    ]);
    expect(withoutBlock(two(), "a").switches[0]).toEqual({ do: "none" });
  }
  test(
    "a new block gets the first free footswitch, and leaves it when it goes",
    aNewBlockGetsTheFirstFreeFootswitchAndLeavesItWhenItGoes,
  );
  // TRLC-LINKS: REQ-SND-746
  function aPedalGoesWithItsBlock(): void {
    const p: Preset = { ...two(), pedals: [{ pedal: 1, block: "a", param: "Time", heel: 0, toe: 1 }] };
    expect(withoutBlock(p, "a").pedals).toEqual([]);
    expect(withoutBlock(p, "b").pedals).toHaveLength(1);
  }
  test("a pedal goes with its block", aPedalGoesWithItsBlock);
});
// TRLC-LINKS: REQ-SND-744
function aNewSnapshotBeginsAsACopyAndChangesAlone(): void {
  const p = atSnapshot(
    inSnapshot(two(), (s) => ({ ...s, params: { a: { Time: 50 } } })),
    1,
  );
  const q = inSnapshot(p, (s) => ({ ...s, on: { a: false }, params: { a: { Time: 70 } } }));
  const a = q.blocks[0];
  expect([paramsOf(q, a), isOn(q, a)]).toEqual([{ Time: 70 }, false]);
  const back = atSnapshot(q, 0);
  expect([paramsOf(back, a), isOn(back, a)]).toEqual([{ Time: 50 }, true]);
}
test("a new snapshot begins as a copy and changes alone", aNewSnapshotBeginsAsACopyAndChangesAlone);
/** Without what is not in the file: keys are made anew. */
const plain = (p: Preset) => ({ ...toFile(p, infoOf) });
describe("the file of a preset", () => {
  // TRLC-LINKS: REQ-SND-743
  function survivesTheRoundTrip(): void {
    const p: Preset = {
      ...inSnapshot(two(), (s) => ({ ...s, params: { a: { Time: 90 } } })),
      midi: { plays: "keys", channel: 3 },
      keys: { octave: -1, bend: 7, velocity: 100 },
      pedals: [
        { pedal: 1, block: "a", param: "Time", heel: 20, toe: 1000 },
        { pedal: 2, block: "b", param: "Time", heel: 1000, toe: 20 },
      ],
    };
    const back = fromFile(JSON.stringify(toFile(p, infoOf)), infoOf);
    expect(plain(back)).toEqual(plain(p));
    expect(back).toMatchObject({ name: "P", midi: p.midi, keys: p.keys });
    // The keys of the blocks are new.
    const [a, b] = back.blocks.map((x) => x.key);
    expect(back.pedals).toEqual([
      { ...p.pedals[0], block: a },
      { ...p.pedals[1], block: b },
    ]);
  }
  test("survives the round trip", survivesTheRoundTrip);
  // TRLC-LINKS: REQ-SND-743
  function keepsTheBlocksAndValuesOfASoundThatIsNotHere(): void {
    const text = JSON.stringify(
      toFile(
        inSnapshot(two(), (s) => ({ ...s, params: { a: { Time: 90 } } })),
        infoOf,
      ),
    );
    const lost = fromFile(text, () => undefined);
    expect(lost.blocks.map((b) => b.module)).toEqual(["org.echo", "org.echo"]);
    expect(toFile(lost, () => undefined).parts).toEqual((JSON.parse(text) as ReturnType<typeof toFile>).parts);
  }
  test("keeps the blocks and values of a sound that is not here", keepsTheBlocksAndValuesOfASoundThatIsNotHere);
  // TRLC-LINKS: REQ-SND-743
  function isRefused(text: string): void {
    expect(() => fromFile(text, infoOf)).toThrow();
  }
  test.each(["", "[]", "{}", '{"format":"x"}'])("'%s' is refused", isRefused);
});
// TRLC-LINKS: REQ-SND-745
function theJobOIsAChoiceOfTheList(
  w:
    | { readonly do: "none"; readonly block?: undefined; readonly param?: undefined; readonly n?: undefined }
    | { readonly do: "tap"; readonly block?: undefined; readonly param?: undefined; readonly n?: undefined }
    | { readonly do: "block"; readonly block: "a"; readonly param?: undefined; readonly n?: undefined }
    | { readonly do: "hold"; readonly block: "a"; readonly param: "x|y"; readonly n?: undefined }
    | { readonly do: "snapshot"; readonly n: 3; readonly block?: undefined; readonly param?: undefined },
): void {
  expect(decodeJob(encodeJob(w))).toEqual(w);
}
test.each([
  { do: "none" },
  { do: "tap" },
  { do: "block", block: "a" },
  { do: "hold", block: "a", param: "x|y" },
  { do: "snapshot", n: 3 },
] as const)("the job %o is a choice of the list", theJobOIsAChoiceOfTheList);
describe("a drum pattern", () => {
  // TRLC-LINKS: REQ-SND-747
  function aStepGoesFromOffToOnToAccent(): void {
    expect([0, 100, 127, 60].map(nextStep)).toEqual([100, 127, 0, 127]);
  }
  test("a step goes from off to on to accent", aStepGoesFromOffToOnToAccent);
  // TRLC-LINKS: REQ-SND-747
  function aLongerPatternKeepsItsHits(): void {
    expect(resized({ steps: 2, lanes: [[1, 2]] }, 3).lanes).toEqual([[1, 2, 0]]);
  }
  test("a longer pattern keeps its hits", aLongerPatternKeepsItsHits);
});
