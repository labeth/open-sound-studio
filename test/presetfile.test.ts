// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The preset file field by field, as docs/preset-format.md of the firmware writes it.
import { describe, expect, test } from "vitest";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import { emptyPattern, emptyPreset, type Preset, type PresetBlock } from "../src/lib/preset.ts";
import { controlsOf, fromFile, type Meant, toFile } from "../src/lib/presetfile.ts";
import { parts } from "./helpers.ts";

const [TIME] = parts.params;
const echo = { params: parts.params, ui: parts.ui } as ModuleInfo;
const amp = {
  params: [
    { ...TIME, label: "Drive", min: 0, max: 10, def: 5 },
    { ...TIME, label: "tempo", tempo: true },
    { ...TIME, label: "Model", resource: "model" },
  ],
  ui: { ...parts.ui, pages: [] },
} as unknown as ModuleInfo;
const infoOf = ({ module }: Meant) =>
  new Map([
    ["org.echo", echo],
    ["org.amp", amp],
  ]).get(module);
const block = (key: string, b: Partial<PresetBlock>): PresetBlock => ({
  key,
  part: "guitar",
  module: "org.echo",
  version: "1.2.0",
  item: "",
  on: true,
  stereo: false,
  params: {},
  data: {},
  ...b,
});
const NANO = { item: "ab12", name: "Nano" };
const kick = emptyPattern(4);
kick.lanes[0] = [127, 0, 100, 0];
const NOTES = [35, 40, 44, 26, 41, 48, 54, 56];

// TRLC-LINKS: REQ-SND-743
function everyField(): Preset {
  const p = emptyPreset("Every field");
  p.snapshots[1] = {
    name: "Solo",
    used: true,
    on: { a: false, e: true, k: true },
    params: { a: { Drive: 9 }, e: { Time: 380 } },
  };
  p.switches.splice(
    0,
    4,
    { do: "block", block: "a" },
    { do: "hold", block: "e", param: "Time" },
    { do: "snapshot", n: 2 },
    { do: "tap" },
  );
  return {
    ...p,
    tempo: 97,
    snapshot: 1,
    blocks: [
      block("a", { module: "org.amp", item: "cd34", params: { Drive: 7, Model: 3, tempo: 99 }, data: { Model: NANO } }),
      block("e", { on: false, stereo: true }),
      block("k", { part: "keys", params: { Time: 60 } }),
    ],
    mix: {
      guitar: { level: -3, pan: 0.5, mute: false },
      keys: { level: -6, pan: -1, mute: true },
      drums: { level: 2, pan: 0, mute: false },
    },
    keys: { octave: -1, bend: 7, velocity: "soft" },
    drums: { swing: 30, chain: [1, 0], notes: NOTES, patterns: [kick, emptyPattern(8)] },
    midi: { plays: "drums", channel: 5 },
    pedals: [{ pedal: 2, block: "e", param: "Time", heel: 1000, toe: 20 }],
  };
}
const NO_HITS = Array.from({ length: 8 }, () => []);
const ECHO = { module: "org.echo", version: "1.2.0" };
const FIRST = {
  tempo: 0,
  on: [
    ["guitar", 0],
    ["keys", 0],
  ],
  values: [],
};
const NONE = { do: "none" };
const AMP = { module: "org.amp", version: "1.2.0", item: "cd34", on: true, data: [{ param: 2, ...NANO }] };
const FILE = {
  v: 1,
  name: "Every field",
  tempo: 97,
  snapshot: 1,
  midi_source: { plays: "drums", channel: 5 },
  parts: {
    // The unit writes the tempo and the number of the item itself: null.
    guitar: {
      ...everyField().mix.guitar,
      blocks: [
        { ...AMP, values: [7, null, null] },
        { ...ECHO, on: false, stereo: true, values: [380] },
      ],
    },
    keys: { ...everyField().mix.keys, ...everyField().keys, blocks: [{ ...ECHO, on: true, values: [60] }] },
    drums: {
      ...everyField().mix.drums,
      ...everyField().drums,
      patterns: [
        { steps: 4, lanes: [[127, 0, 100, 0], ...NO_HITS.slice(1)] },
        { steps: 8, lanes: NO_HITS },
      ],
      blocks: [],
    },
  },
  snapshots: [
    { name: "Snapshot 1", ...FIRST },
    {
      name: "Solo",
      tempo: 0,
      on: [
        ["guitar", 1],
        ["keys", 0],
      ],
      values: [["guitar", 0, 0, 9]],
    },
    ...[3, 4, 5, 6, 7, 8].map((n) => ({ name: `Snapshot ${n}`, ...FIRST })),
  ],
  footswitches: [
    { do: "block", at: ["guitar", 0] },
    { do: "hold", at: ["guitar", 1], param: 0 },
    { do: "snapshot", n: 2 },
    { do: "tap" },
    ...Array.from({ length: 8 }, () => NONE),
  ],
  pedals: [NONE, { do: "param", at: ["guitar", 1], param: 0, heel: 1, toe: 0 }],
};
const read = (f: unknown) => fromFile(JSON.stringify(f), infoOf);

describe("a preset with something in every field", () => {
  // TRLC-LINKS: REQ-SND-743
  function isWrittenAsTheUnitReadsIt(): void {
    expect(toFile(everyField(), infoOf)).toEqual(FILE);
  }
  test("is written as the unit reads it", isWrittenAsTheUnitReadsIt);
  // TRLC-LINKS: REQ-SND-743
  function isReadBackWhole(): void {
    const p = everyField();
    const back = read(FILE);
    const { name, tempo, snapshot, mix, keys, drums, midi } = p;
    expect(back).toMatchObject({ name, tempo, snapshot, mix, keys, drums, midi });
    const [a, e, k] = back.blocks.map((b) => b.key);
    expect(back.blocks).toEqual([
      { ...p.blocks[0], key: a, params: { Drive: 7 }, controls: controlsOf(amp) },
      { ...p.blocks[1], key: e, params: { Time: 380 }, controls: controlsOf(echo) },
      { ...p.blocks[2], key: k, controls: controlsOf(echo) },
    ]);
    const on = { [a]: false, [e]: true, [k]: true };
    expect(back.snapshots[1]).toEqual({ name: "Solo", used: true, on, params: { [a]: { Drive: 9 } } });
    const [, , snap, tap] = p.switches;
    expect(back.switches.slice(0, 4)).toEqual([
      { do: "block", block: a },
      { do: "hold", block: e, param: "Time" },
      snap,
      tap,
    ]);
    expect(back.pedals).toEqual([{ ...p.pedals[0], block: e }]);
  }
  test("is read back whole", isReadBackWhole);
});

describe("a preset file from somewhere else", () => {
  // TRLC-LINKS: REQ-SND-743
  function withNothingInItIsAnEmptyPreset(): void {
    const back = read({ v: 1, parts: {} });
    const { id, modified } = back;
    expect(back).toEqual({ ...emptyPreset("Preset"), id, modified });
  }
  test("with nothing in it is an empty preset", withNothingInItIsAnEmptyPreset);
  // TRLC-LINKS: REQ-SND-743
  function hasItsNumbersPutIntoTheirRanges(): void {
    const drums = { swing: 101, notes: [200, "x"], patterns: [{ steps: 99, lanes: [[300, -1]] }] };
    const parts = { guitar: { level: 99, pan: -9 }, keys: { level: -99, octave: 9, bend: 99 }, drums };
    const p = read({ v: 1, parts, tempo: 9999, snapshot: 12, midi_source: { channel: 99 } });
    expect(p).toMatchObject({
      tempo: 300,
      snapshot: 7,
      midi: { plays: null, channel: 16 },
      keys: { octave: 3, bend: 24 },
    });
    expect(p.mix).toMatchObject({ guitar: { level: 12, pan: -1 }, keys: { level: -60 } });
    expect(p.drums).toMatchObject({ swing: 75, notes: [127, 38, 42, 46, 45, 50, 39, 37], patterns: [{ steps: 32 }] });
    expect(p.drums.patterns[0].lanes[0].slice(0, 3)).toEqual([127, 0, 0]);
  }
  test("has its numbers put into their ranges", hasItsNumbersPutIntoTheirRanges);
  // TRLC-LINKS: REQ-SND-743
  function pointsOnlyAtBlocksThatAreThere(): void {
    const at = ["guitar", 5];
    const p = read({
      v: 1,
      parts: { guitar: { blocks: [ECHO] } },
      snapshots: [{ on: [at], values: [[...at, 0, 1]] }],
      footswitches: [{ do: "block", at }, { do: "dance" }],
      pedals: [
        { do: "param", at, param: 0 },
        { do: "param", at: ["guitar", 0], param: 7 },
      ],
    });
    expect(p.snapshots[0]).toMatchObject({ on: { [p.blocks[0].key]: false }, params: {} });
    expect(p.switches.slice(0, 2)).toEqual([NONE, { do: "kept", as: { do: "dance" } }]);
    expect(p.pedals).toEqual([]);
  }
  test("points only at blocks that are there", pointsOnlyAtBlocksThatAreThere);
  // TRLC-LINKS: REQ-SND-742, REQ-SND-743
  function hasNoMoreSoundsThanAPartHolds(): void {
    const blocks = Array.from({ length: 13 }, () => ECHO);
    const p = read({ v: 1, parts: { guitar: { blocks }, keys: { blocks }, drums: { blocks } } });
    expect(["guitar", "keys", "drums"].map((k) => p.blocks.filter((b) => b.part === k).length)).toEqual([12, 5, 5]);
  }
  test("has no more sounds than a part holds", hasNoMoreSoundsThanAPartHolds);
});
