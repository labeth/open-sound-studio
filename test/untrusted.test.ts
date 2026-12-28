// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Preset files that somebody made to do harm, or that are broken: a field of the wrong type anywhere.
import { describe, expect, test } from "vitest";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import {
  emptyPreset,
  inSnapshot,
  MAX_BLOCKS,
  type Preset,
  type PresetBlock,
  SNAPSHOTS,
  SWITCHES,
  withBlock,
} from "../src/lib/preset.ts";
import { controlsOf, fromFile, hasNumbers, homeless, type Meant, toFile, withNames } from "../src/lib/presetfile.ts";
import { parts } from "./helpers.ts";

const info = { params: parts.params, ui: parts.ui } as ModuleInfo;
const [time] = parts.params;
const here = ({ module }: Meant) => (module === "org.echo" ? info : undefined);
const nowhere = () => undefined;
const ECHO = { module: "org.echo", version: "1.2.0", on: true, values: [380] };

/** Everything that the studio and the unit later compute with. */
// TRLC-LINKS: REQ-SND-690
function numbersIn(v: unknown): number[] {
  if (typeof v === "number") return [v];
  return typeof v === "object" && v !== null ? Object.values(v).flatMap(numbersIn) : [];
}
/** A file with every field, all of them right. */
const RIGHT = {
  v: 1,
  name: "Right",
  tempo: 97,
  snapshot: 1,
  midi_source: { plays: "keys", channel: 5 },
  parts: {
    guitar: { level: -3, pan: 0.5, mute: false, blocks: [ECHO] },
    keys: { octave: 1, bend: 7, velocity: "soft", blocks: [] },
    drums: { swing: 10, chain: [0], notes: [36], patterns: [{ steps: 4, lanes: [[100, 0, 0, 0]] }], blocks: [] },
  },
  snapshots: [{ name: "One", on: [["guitar", 0]], values: [["guitar", 0, 0, 200]] }],
  footswitches: [{ do: "hold", at: ["guitar", 0], param: 0 }],
  pedals: [{ do: "param", at: ["guitar", 0], param: 0, heel: 0, toe: 1 }],
};
type Path = string[];
// TRLC-LINKS: REQ-SND-690
function pathsOf(v: unknown, at: Path = []): Path[] {
  const inside = typeof v === "object" && v !== null ? Object.entries(v) : [];
  return [...(at.length ? [at] : []), ...inside.flatMap(([k, x]) => pathsOf(x, [...at, k]))];
}
// TRLC-LINKS: REQ-SND-690
function withAt(v: unknown, [k, ...rest]: Path, bad: unknown): unknown {
  if (k === undefined) return bad;
  const copy = structuredClone(v) as Record<string, unknown>;
  copy[k] = withAt(copy[k], rest, bad);
  return copy;
}
const BAD = [null, "x", -1, 1e300, 0.5, true, [], {}, [[]], ["guitar"], [null], { length: 9 }];
/** Without the two that make it a preset file at all. */
const FIELDS = pathsOf(RIGHT).filter((path) => !["v", "parts"].includes(path.join(".")));

describe("a preset file with a wrong value", () => {
  // TRLC-LINKS: REQ-SND-690
  function givesAPresetThatWorks(bad: unknown): void {
    expect(FIELDS.length).toBeGreaterThan(50);
    for (const path of FIELDS) {
      const p = fromFile(JSON.stringify(withAt(RIGHT, path, bad)), here);
      const where = `${path.join(".")} = ${JSON.stringify(bad)}`;
      expect(numbersIn(p).every(Number.isFinite), where).toBe(true);
      expect([p.snapshots.length, p.switches.length], where).toEqual([SNAPSHOTS, SWITCHES]);
      const played = p.drums.chain.map((n) => p.drums.patterns[n]);
      expect(played.every(Boolean), where).toBe(true);
      // What was read can be written for the unit, and read again as the same.
      const file = JSON.stringify(toFile(p, here));
      expect(JSON.stringify(toFile(fromFile(file, here), here)), where).toBe(file);
    }
  }
  test.each(BAD.map((bad) => ({ bad })))("$bad in any field gives a preset that works", ({ bad }) =>
    givesAPresetThatWorks(bad),
  );
  // TRLC-LINKS: REQ-SND-690
  function keepsAValueInTheRangeOfItsControl(): void {
    const blocks = [{ ...ECHO, values: [1e6, 5, 5] }];
    const snapshots = [{ on: [], values: [["guitar", 0, 0, -1e6]] }];
    const p = fromFile(JSON.stringify({ v: 1, parts: { guitar: { blocks } }, snapshots }), here);
    expect(p.blocks[0].params).toEqual({ Time: time.max }); // the file has two values more than there are controls
    expect(p.snapshots[0].params).toEqual({ [p.blocks[0].key]: { Time: time.min } });
  }
  test("keeps a value in the range of its control", keepsAValueInTheRangeOfItsControl);
  // TRLC-LINKS: REQ-SND-690
  function isCutToWhatAPresetHolds(): void {
    const lanes = Array(5000).fill([100, 100, 100]);
    const parts = {
      guitar: { blocks: Array(500).fill({ ...ECHO, module: "m".repeat(500), values: Array(500).fill(1) }) },
      drums: { chain: Array(5000).fill(7), patterns: Array(20).fill({ steps: 3, lanes }) },
    };
    const p = fromFile(JSON.stringify({ v: 1, name: "n".repeat(5000), parts, pedals: Array(5000).fill({}) }), nowhere);
    expect([p.name.length, p.blocks.length, p.blocks[0].module.length]).toEqual([24, MAX_BLOCKS.guitar, 128]);
    expect(Object.keys(p.blocks[0].params)).toHaveLength(40);
    expect([p.drums.chain.length, p.drums.patterns.length, p.drums.patterns[0].lanes.length]).toEqual([32, 8, 8]);
  }
  test("is cut to what a preset holds", isCutToWhatAPresetHolds);
});

/** Settings in the block, in a snapshot, on a footswitch and on a pedal. */
// TRLC-LINKS: REQ-SND-691
function set(): Preset {
  const block: PresetBlock = {
    ...{ key: "a", part: "guitar", module: "org.echo", version: "1.2.0", item: "", on: true, stereo: false },
    ...{ params: { Time: 380 }, data: {}, controls: controlsOf(info) },
  };
  const p = inSnapshot(withBlock(emptyPreset("Set"), block, 0), (s) => ({ ...s, params: { a: { Time: 90 } } }));
  const switches = p.switches.with(0, { do: "hold", block: "a", param: "Time" });
  return { ...p, switches, pedals: [{ pedal: 1, block: "a", param: "Time", heel: 90, toe: 1000 }] };
}
// TRLC-LINKS: REQ-SND-691
function written(p: Preset, infoOf: (b: Meant) => ModuleInfo | undefined = here): string {
  return JSON.stringify(toFile(p, infoOf));
}

describe("a preset whose sound is missing", () => {
  // TRLC-LINKS: REQ-SND-691
  function isWrittenAsWithTheSound(): void {
    expect(written(set(), nowhere)).toBe(written(set()));
    expect(homeless(set(), nowhere)).toEqual([]);
  }
  test("is written as with the sound, also after the sound was deleted here", isWrittenAsWithTheSound);
  // TRLC-LINKS: REQ-SND-691
  function hasItsSettingsByLabelInAnotherStudio(): void {
    const p = fromFile(JSON.stringify(toFile(set(), here, true)), nowhere);
    const [{ key, params }] = p.blocks;
    expect({ ...params, ...p.snapshots[0].params[key] }).toEqual({ Time: 90 }); // no snapshot plays the block's own
    expect([p.switches[0], p.pedals[0]]).toMatchObject([{ param: "Time" }, { param: "Time", toe: 1000 }]);
    expect(written(p, nowhere)).toBe(written(set()));
  }
  test("has its settings by label in a studio that never had the sound", hasItsSettingsByLabelInAnotherStudio);
  // TRLC-LINKS: REQ-SND-691
  function keepsThemByNumberUntilTheSoundComes(): void {
    const p = fromFile(written(set()), nowhere); // as the unit gives it, without the names
    expect(p.blocks[0].params).toEqual({ "#0": 90 });
    expect(p.pedals[0]).toMatchObject({ param: "#0", toe: 1 });
    expect(written(p, nowhere)).toBe(written(set()));
    expect([hasNumbers(p, nowhere), hasNumbers(p, here)]).toEqual([false, true]);
    const named = withNames(p, here);
    expect(named.blocks[0]).toMatchObject({ params: { Time: 90 }, controls: [{ label: "Time" }] });
    expect([named.switches[0], named.pedals[0]]).toMatchObject([{ param: "Time" }, { param: "Time", toe: 1000 }]);
    expect([hasNumbers(named, here), written(named)]).toEqual([false, written(set())]);
  }
  test("keeps them by number until the sound comes, then by label", keepsThemByNumberUntilTheSoundComes);
  // TRLC-LINKS: REQ-SND-691
  function namesWhatHasNoControl(): void {
    const p = set();
    const { controls: _, ...bare } = { ...p.blocks[0], data: { Room: { item: "ab", name: "Hall" } } };
    const lost = { ...p, blocks: [bare] };
    expect(homeless(lost, nowhere)).toEqual(["Time", "Room"]);
    expect(homeless(lost, here)).toEqual(["Room"]);
    expect(toFile(lost, here).parts.guitar!.blocks![0].data).toBeUndefined();
  }
  test("names the settings that belong to no control", namesWhatHasNoControl);
});
