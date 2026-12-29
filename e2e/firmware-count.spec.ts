// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the studio counts for a chain against the placement of the unit's own application.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Client } from "../src/lib/client.ts";
import { type DataItem, importData, KIND_IR, KIND_MODEL } from "../src/lib/dataitem.ts";
import { fit, ioOf, itemsNeed, memoryOf, type Need, permille, takesMean } from "../src/lib/fit.ts";
import { KIND_MODULE, readModule, writeModule } from "../src/lib/ohx.ts";
import { emptyPreset, type PresetBlock } from "../src/lib/preset.ts";
import { toFile } from "../src/lib/presetfile.ts";
import type { RemoteItem } from "../src/lib/records.ts";
import { writeWav } from "../test/wav.ts";
import { buildUnit, FirmwareUnit } from "./firmware.ts";
import { BOOST } from "./helpers.ts";
import { test } from "./trace.ts";

/** Class and cycles of the sounds of a chain, and what they play. All but the first have one input and
 * one output. */
const KINDS = {
  wide: { cls: "modulation", cycles: 21_000 },
  drive: { cls: "drive", cycles: 33_000 },
  amp: { cls: "amp", cycles: 47_000 },
  cab: { cls: "cab", cycles: 29_000 },
  eq: { cls: "eq", cycles: 11_000 },
  capture: { cls: "amp", cycles: 3_000, plays: "model" },
  response: { cls: "cab", cycles: 7_000, plays: "ir" },
} as const;
type Shape = [name: keyof typeof KINDS, stereo?: boolean];
const CHAINS: Shape[][] = [
  [["drive"], ["amp"], ["cab"]],
  [["wide"], ["cab"], ["eq"]],
  [["wide"], ["drive"], ["cab"]], // the drive is mono, and so is what follows
  [["wide"], ["drive", true], ["cab"]],
  [["wide"], ["drive", true], ["amp"], ["cab"]],
  [["drive", true], ["wide"], ["amp", true], ["cab"], ["eq"]],
  [["drive"], ["response"]],
  [["wide"], ["response"], ["eq"]], // the response runs for each side
  [["drive"], ["capture"], ["response"]],
  [["wide"], ["capture", true], ["response"], ["wide"]], // a model stays mono
];
/** The sounds on the unit, and the items that they play as the studio has converted them. */
interface There {
  sounds: Map<string, RemoteItem>;
  items: { model: DataItem; ir: DataItem };
}
// TRLC-LINKS: REQ-SND-728
async function converted(): Promise<There["items"]> {
  const wasm = readFileSync("public/tools/convert.wasm");
  globalThis.fetch = async () => new Response(wasm);
  const model = readFileSync("../open-sharc-sounds/crates/sound-bench/models/clean-amp-nano.nam");
  const room = Float32Array.from({ length: 1500 }, (_, i) => Math.cos(i * i) * 0.995 ** i);
  return {
    model: await importData("Nano.nam", new Uint8Array(model)),
    ir: await importData("Room.wav", writeWav(room)),
  };
}
/** The small sound with the name, the cycles and the item of one of them. */
// TRLC-LINKS: REQ-SND-724
async function fileOf(name: keyof typeof KINDS): Promise<Uint8Array> {
  const { cls, cycles, ...more } = KINDS[name];
  const m = await readModule(new Uint8Array(readFileSync(name === "wide" ? "test/files/wide.ohx" : BOOST)));
  const header = { ...m.header, cls, cycles, cyclesBound: cycles };
  const takes = "plays" in more ? { integer: true, smooth: false, resource: more.plays } : {};
  const params = m.params.map((q, i) => (i ? q : { ...q, ...takes }));
  return writeModule({ ...m, header, params, meta: { ...m.meta, module: name } }, null);
}
/** Puts everything on the unit; what it says of each sound, by name. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
async function onTheUnit(client: Client): Promise<There> {
  const items = await converted();
  await client.upload({ kind: KIND_MODEL, data: items.model.bytes, filename: "Nano.ohm" });
  await client.upload({ kind: KIND_IR, data: items.ir.bytes, filename: "Room.ohi" });
  for (const name of Object.keys(KINDS) as (keyof typeof KINDS)[])
    await client.allowItem(
      await client.upload({ kind: KIND_MODULE, data: await fileOf(name), filename: `${name}.ohx` }),
    );
  const sounds = (await client.library()).flatMap((i) => (i.sound ? [[i.sound.module, i] as const] : []));
  return { sounds: new Map(sounds), items };
}
// TRLC-LINKS: REQ-SND-768
function playedBy(name: keyof typeof KINDS, { items }: There): DataItem | undefined {
  const kind = KINDS[name];
  return "plays" in kind ? items[kind.plays] : undefined;
}
/** The chain as the preset has it. */
// TRLC-LINKS: REQ-SND-743, REQ-SND-773
function asPreset(chain: Shape[], there: There): string {
  const blocks = chain.map(([module, stereo = false], i): PresetBlock => {
    const plays = playedBy(module, there);
    const data: PresetBlock["data"] = plays ? { "#0": { item: plays.id, name: plays.name } } : {};
    const place = { key: `${i}`, part: "guitar" as const, item: there.sounds.get(module)!.id };
    return { ...place, module, stereo, data, version: "", on: true, params: {} };
  });
  return JSON.stringify(toFile({ ...emptyPreset(), blocks }, () => undefined));
}
/** The chain as the studio counts it. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768, REQ-SND-773
function asNeeds(chain: Shape[], there: There): Need[] {
  return chain.map(([module, stereo = false], i) => {
    const s = there.sounds.get(module)!.sound!;
    const plays = playedBy(module, there);
    const items = itemsNeed(plays ? [plays] : []);
    const single = takesMean(s.cls, { model: items.models > 0, stereo });
    const size = { cycles: s.cycles, memory: memoryOf(s), size: "normal" as const, items };
    return { ...size, key: `${i}`, module, io: ioOf(s), single };
  });
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-768, REQ-SND-773
async function countsLikeTheUnit(): Promise<void> {
  const unit = new FirmwareUnit();
  try {
    const client = await unit.client();
    const there = await onTheUnit(client);
    for (const chain of CHAINS) {
      const { dsp, problems } = await client.livePreset(asPreset(chain, there));
      const here = permille(fit([asNeeds(chain, there), [], []]).used);
      const apart = dsp.map((d, k) => Math.abs(d - here[k]));
      expect(problems).toEqual([]);
      expect(Math.max(...apart), `${JSON.stringify(chain)}: ${dsp} and ${here}`).toBeLessThanOrEqual(1);
    }
  } finally {
    unit.close();
  }
}
const BUILD_MS = 600_000;
// TRLC-LINKS: REQ-SND-766
function unitIsBuilt(): void {
  test.setTimeout(BUILD_MS);
  buildUnit();
}
test.beforeAll(unitIsBuilt);
test("the studio counts a chain as the unit does, with its models and impulse responses", countsLikeTheUnit);
