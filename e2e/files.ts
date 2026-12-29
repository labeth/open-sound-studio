// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Files that a player could have, by name, for the table of promises.
import { readFileSync } from "node:fs";
import { type KeptSound, type KeptText, writeArchive } from "../src/lib/archive.ts";
import type { SoundSize } from "../src/lib/faustui.ts";
import { type ModuleFile, readModule, writeModule } from "../src/lib/ohx.ts";
import { writeWav } from "../test/wav.ts";
import { BOOST, type Upload } from "./helpers.ts";

/** The small sound with something changed. */
// TRLC-LINKS: REQ-SND-724
async function boost(change: (m: ModuleFile) => Partial<ModuleFile>, seed: number | null = null): Promise<Buffer> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  return Buffer.from(await writeModule({ ...m, ...change(m) }, seed === null ? null : new Uint8Array(32).fill(seed)));
}
/** The small sound under another name, for one input or for both, that takes so many cycles. */
// TRLC-LINKS: REQ-SND-776
async function weighs(
  name: string,
  more: Pick<ModuleFile["header"], "cls" | "nIn" | "nOut" | "cycles"> & { size?: SoundSize },
) {
  const module = `test.${name}`;
  return boost((m) => ({
    header: { ...m.header, ...more, cyclesBound: more.cycles },
    meta: { ...m.meta, module, name },
    ui: { ...m.ui, name },
    licence: { ...m.licence, title: name },
  }));
}
/** A guitar part with these sounds. */
// TRLC-LINKS: REQ-SND-743
function chain(name: string, blocks: { module: string; stereo?: boolean }[]): Buffer {
  const all = blocks.map((b) => ({ version: "1.0.0", on: true, values: [], ...b }));
  return Buffer.from(JSON.stringify({ v: 1, name, parts: { guitar: { blocks: all } } }));
}
const version = (v: string) => (m: ModuleFile) => ({ meta: { ...m.meta, version: v } });
const decay = () => writeWav(Float32Array.from({ length: 480 }, (_, i) => 0.6 * Math.exp(-i / 200)));
const FILES: Record<string, () => Buffer | Promise<Buffer>> = {
  "all.studio": async () => {
    const text: KeptText = {
      id: "my:b",
      lang: "faust",
      source: "process = ",
      ui: null,
      presets: [],
      title: "",
      values: {},
    };
    const file = new Uint8Array(readFileSync(BOOST));
    const more = await boost(version("1.2.0"));
    const sound: KeptSound = { id: "file:a", origin: "shared", lang: "faust", modified: 1, presets: [] };
    const sounds = [file, new Uint8Array(more)].map((f) => ({ ...sound, file: f }));
    const none = { presets: [], data: [], notes: {}, favourites: [], author: "", seed: null };
    return Buffer.from(writeArchive({ at: 1, sounds, texts: [text], ...none }));
  },
  "boost.ohx": () => readFileSync(BOOST),
  "boost-older.ohx": () => boost(version("0.9.0")),
  "boost-newer.ohx": () => boost(version("1.1.0")),
  "boost-unfinished.ohx": () => boost((m) => ({ header: { ...m.header, unfinished: true } })),
  "boost-experimental.ohx": () => boost((m) => ({ header: { ...m.header, experimental: true } })),
  "boost-signed.ohx": () => boost(() => ({}), 9),
  "boost-closed.ohx": () => boost(() => ({ source: null })),
  // A DSP has 238000 cycles for sounds: the drive and the cabinet fit once and not twice.
  "Wide.ohx": () => weighs("Wide", { cls: "modulation", nIn: 2, nOut: 2, cycles: 10_000 }),
  "Hot.ohx": () => weighs("Hot", { cls: "drive", nIn: 1, nOut: 1, cycles: 130_000 }),
  "Box.ohx": () => weighs("Box", { cls: "cab", nIn: 1, nOut: 1, cycles: 130_000 }),
  "Whale.ohx": () => weighs("Whale", { cls: "pitch", nIn: 2, nOut: 2, cycles: 200_000, size: "large" }),
  "twice.json": () => chain("Twice", [{ module: "test.Wide" }, { module: "test.Hot", stereo: true }]),
  "behind.json": () => chain("Behind", [{ module: "test.Wide" }, { module: "test.Box" }]),
  "crowd.json": () => chain("Crowd", Array(4).fill({ module: "test.Box" })),
  "tight.json": () => chain("Tight", [{ module: "test.Whale" }]),
  "gone.json": () => chain("Gone", [{ module: "org.gone" }]),
  "two_bars.json": () => readFileSync("test/files/two_bars.json"),
  "Room.wav": () => Buffer.from(decay()),
  "Nano.nam": () => readFileSync("../open-sharc-sounds/crates/sound-bench/models/clean-amp-nano.nam"),
  "damaged.ohx": () => Buffer.from("not a sound"),
  "other.hxf": () => Buffer.from("not a package"),
  "saved.key": () => Buffer.from("07".repeat(32)),
  "wrong.key": () => Buffer.from("nothing"),
};
// TRLC-LINKS: REQ-SND-776
export async function fileOf(name: string): Promise<Upload> {
  return {
    name,
    mimeType: name.endsWith(".wav") ? "audio/wav" : "application/octet-stream",
    buffer: await FILES[name](),
  };
}
