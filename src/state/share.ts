// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Sounds as files: saving one to share it, and taking in what others share.
import { signal } from "@preact/signals";
import { DATA_FILE } from "../lib/dataitem.ts";
import { compileFaust } from "../lib/faust.ts";
import { declares, type ModuleInfo } from "../lib/faustui.ts";
import { type ModuleFile, measuredOf, readModule, writeModule } from "../lib/ohx.ts";
import { infoFromC } from "../lib/source.ts";
import { fail, go } from "./app.ts";
import { unitFile, wholeSource } from "./build.ts";
import { importDataFile } from "./data.ts";
import { fileName, giveFile } from "./files.ts";
import { runJob } from "./jobs.ts";
import { inspector, putSound, type Sound, selectedId, sounds } from "./library.ts";
import { seedFor, setOrigin } from "./makers.ts";
import { importPreset } from "./presets.ts";

/** The sound that the player is about to share. */
export const sharing = signal<Sound | null>(null);

const NOT_SAVED = "The sound was not saved.";
/** A unit file, for others to play and, with its source, to change. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-726, REQ-SND-756
export async function exportSound(s: Sound, withSource: boolean): Promise<void> {
  await runJob(s.id, NOT_SAVED, async (w) => {
    const f = await unitFile(s, w);
    const drop = !withSource && f.source !== null;
    await save(s, "ohx", drop ? await writeModule({ ...f, source: null }, seedFor(s)) : f.bytes);
  });
}
/** The source alone, which any studio can open and build. */
// TRLC-LINKS: REQ-SND-726
export async function exportSource(s: Sound): Promise<void> {
  await runJob(s.id, NOT_SAVED, async () => save(s, s.lang === "c" ? "c" : "dsp", await wholeSource(s)));
}
// TRLC-LINKS: REQ-SND-726
function save(s: Sound, ext: string, data: Uint8Array | string): Promise<void> {
  return giveFile(data, fileName(s.info.title, ext));
}

// --- taking in ---
// TRLC-LINKS: REQ-SND-726
export async function importFiles(files: Iterable<File>): Promise<void> {
  for (const f of files) {
    try {
      await importFile(f);
    } catch (e) {
      fail(e, `${f.name} was not imported.`);
    }
  }
}
// TRLC-LINKS: REQ-SND-726, REQ-SND-728
async function importFile(f: File): Promise<void> {
  if (DATA_FILE.test(f.name)) return importDataFile(f);
  if (/\.json$/i.test(f.name)) {
    importPreset(await f.text());
    return go("presets"); // it is open there
  }
  const s = await (/\.(dsp|c)$/i.test(f.name) ? fromSource(f) : fromContainer(f));
  if (!sounds.value.some((x) => x.id === s.id)) await putSound(s);
  selectedId.value = s.id;
  inspector.value = true;
}
/** A text can be edited like an own sound, but nobody knows whose it is: it is not signed until the player takes it
 * over. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-726
async function fromSource(f: File): Promise<Sound> {
  const source = await f.text();
  const c = /\.c$/i.test(f.name);
  const info = c ? infoFromC(source, null) : (await compileFaust(source, `import:${f.name}`)).info;
  const id = `my:${crypto.randomUUID()}`;
  await setOrigin(id, { title: info.title, author: info.author, signer: null });
  return {
    id,
    origin: "mine",
    lang: c ? "c" : "faust",
    info,
    print: null,
    presets: [],
    modified: Date.now(),
    source,
  };
}
// TRLC-LINKS: REQ-SND-726
async function fromContainer(f: File): Promise<Sound> {
  return soundOf(await readModule(new Uint8Array(await f.arrayBuffer())));
}
/** C sources have the module's class as a symbol; Faust programs do not. */
// TRLC-LINKS: REQ-SND-727
function isC(source: string | null): boolean {
  return source !== null && /\bmodule_class\b/.test(source);
}
// TRLC-LINKS: REQ-SND-726
export function soundOf(m: ModuleFile): Sound {
  return {
    id: `file:${m.id}`,
    origin: "shared",
    lang: isC(m.source) ? "c" : "faust",
    info: infoOf(m),
    print: null,
    presets: m.presets,
    modified: Date.now(),
    file: m.bytes,
    signer: m.signer,
    experimental: m.header.experimental,
    measured: measuredOf(m),
    source: m.source ?? undefined,
  };
}
// TRLC-LINKS: REQ-SND-726
function infoOf({ meta, ui, header, licence, params, source }: ModuleFile): ModuleInfo {
  const m = {
    name: ui.name,
    module: "",
    version: "1.0.0",
    description: "",
    tags: declares(source ?? "").tags ?? "",
    ...meta,
  };
  return {
    title: m.name,
    module: m.module,
    version: m.version,
    description: m.description,
    tags: m.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    cls: header.cls,
    author: licence.author,
    license: licence.spdx,
    nIn: header.nIn,
    nOut: header.nOut,
    params,
    ui,
    voices: 0,
    size: header.size,
    unfinished: header.unfinished,
    irSamples: header.irSamples,
    slots: [],
    meters: [],
    drumKeys: [],
    voice: {},
    problems: [],
  };
}
