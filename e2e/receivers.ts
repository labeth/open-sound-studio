// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The places where a value of the studio arrives: the audio engine, the stored preset, the practice
// unit, and what the page keeps.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Phrase, ToEngine } from "../src/audio/messages.ts";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import type { MockState } from "../src/lib/mockunit.ts";
import { readModule } from "../src/lib/ohx.ts";
import { PARTS, type Part, type Preset } from "../src/lib/preset.ts";
import { type PresetFile, toFile } from "../src/lib/presetfile.ts";

type Message = { m: string } & Record<string, unknown>;
type Heard = typeof globalThis & { heard: Message[] };

/** Keeps every message that goes to the audio engine. To be called before the page is opened. */
// TRLC-LINKS: REQ-SND-776
export async function withEars(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heard: Message[] = [];
    Object.assign(globalThis, { heard });
    // Of a phrase, its kind and its length, which no two have in common; of a tone also its pitch.
    const phraseOf = (p: Phrase | null) => {
      if (!p) return { t: "none" };
      if (p.t === "notes") return { t: p.t, seconds: Number((p.length / 48000).toFixed(2)) };
      const ups = p.left.filter((x, i) => x > 0 && p.left[i - 1] <= 0).length;
      const seconds = p.left.length / 48000;
      return { t: p.t, seconds: Number(seconds.toFixed(2)), hz: Math.round(ups / seconds) };
    };
    const brief = (m: ToEngine): Message => {
      if (m.m === "phrase") return { m: m.m, ...phraseOf(m.phrase) };
      if (m.m !== "chain") return m;
      return { ...m, mods: m.mods.map(({ on, values, twice = false }) => ({ on, values, twice })) };
    };
    const port = MessagePort.prototype as { postMessage: (this: MessagePort, ...a: unknown[]) => void };
    const post = port.postMessage;
    port.postMessage = function (...a) {
      const [m] = a as [ToEngine | undefined];
      if (m?.m) heard.push(brief(m));
      post.apply(this, a);
    };
    const turn = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (v, at, slow) {
      heard.push({ m: "gain", v: Number(v.toFixed(4)) });
      return turn.call(this, v, at, slow);
    };
  });
}
/** The last messages of the kinds that are asked for, in their order. */
// TRLC-LINKS: REQ-SND-776
async function sound(page: Page, want: unknown): Promise<unknown> {
  const list = [want].flat() as Message[];
  const kinds = list.map((x) => x.m);
  const all = await page.evaluate((k) => (globalThis as Heard).heard.filter((x) => k.includes(x.m)), kinds);
  return Array.isArray(want) ? all.slice(-list.length) : all.at(-1);
}
/** One value, or all of a store, of the page's database. */
// TRLC-LINKS: REQ-SND-776
function stored<T>(page: Page, store: string, key?: string): Promise<T | undefined> {
  return page.evaluate(
    ([s, k]) =>
      new Promise<T>((ok, no) => {
        const open = indexedDB.open("sound-studio", 1);
        open.onerror = () => no(open.error);
        open.onsuccess = () => {
          const box = open.result.transaction(s).objectStore(s);
          const get = (k === undefined ? box.getAll() : box.get(k)) as IDBRequest<T>;
          get.onsuccess = () => ok(get.result);
          get.onerror = () => no(get.error);
          open.result.close();
        };
      }),
    [store, key] as const,
  );
}
interface Index {
  libs: string[];
  sounds: { slug: string; info: ModuleInfo }[];
}
export const SHIPPED = JSON.parse(readFileSync("public/library/index.json", "utf8")) as Index;
const known = new Map(SHIPPED.sounds.map((s) => [s.info.module, s.info]));
type Change = [Part, number, number, number];
/** What a snapshot plays: each value of a block that is not the default of its sound. */
// TRLC-LINKS: REQ-SND-776
function turned({ parts }: PresetFile, own: Change[] = []): Change[] {
  return PARTS.flatMap((part) =>
    (parts[part]?.blocks ?? []).flatMap(({ module, values = [] }, at) => {
      const params = known.get(module)?.params ?? [];
      const plays = (n: number) => own.find((c) => c[0] === part && c[1] === at && c[2] === n)?.[3] ?? values[n];
      const all = params.map((q, n): Change => [part, at, n, plays(n) ?? q.def]);
      return all.filter(([, , n, v]) => v !== params[n].def);
    }),
  );
}
/** The preset that was changed last, as its file has it, but with all that a snapshot plays: which values the
 * file writes to the block and which to the snapshots is up to the file. */
// TRLC-LINKS: REQ-SND-776
async function preset(page: Page): Promise<unknown> {
  const l = (await stored<Preset[]>(page, "presets")) ?? [];
  const [last] = l.sort((a, b) => b.modified - a.modified);
  if (!last) return undefined;
  const file = toFile(last, (b) => known.get(b.module));
  return { ...file, snapshots: file.snapshots?.map((s) => ({ ...s, values: turned(file, s.values) })) };
}
/** Without the part of the module name that is another one in every browser. */
// TRLC-LINKS: REQ-SND-677, REQ-SND-776
async function nameOfFile(b: Uint8Array): Promise<string> {
  const f = await readModule(b).catch(() => null);
  return f ? `${f.meta.module} ${f.meta.version}`.replace(/player-[0-9a-f]{8}/, "player") : "data";
}
/** What the trial unit holds: its sounds with their versions, and its presets by slot from 1. */
// TRLC-LINKS: REQ-SND-776
async function unit(page: Page): Promise<unknown> {
  const s = await stored<MockState>(page, "kv", "trial-unit");
  const names = Object.entries(s?.presets ?? {}).map(([n, json]) => [Number(n) + 1, JSON.parse(json).name]);
  return {
    sounds: await Promise.all(Object.values(s?.files ?? {}).map(nameOfFile)),
    presets: Object.fromEntries(names),
  };
}
// TRLC-LINKS: REQ-SND-776
function keeps(page: Page): Promise<unknown> {
  return page.evaluate(() => ({ ...localStorage }));
}
/** The sounds of the player. */
// TRLC-LINKS: REQ-SND-776
async function sounds(page: Page): Promise<unknown> {
  const l = (await stored<{ info: ModuleInfo }[]>(page, "sounds")) ?? [];
  return l.map(({ info: { title, cls } }) => ({ title, cls }));
}
// TRLC-LINKS: REQ-SND-776
function identity(page: Page): Promise<unknown> {
  return stored(page, "kv", "identity");
}
// TRLC-LINKS: REQ-SND-776
async function at(page: Page): Promise<unknown> {
  return new URL(page.url()).hash;
}
/** Does anything leave the engine? */
// TRLC-LINKS: REQ-SND-714, REQ-SND-776
async function output(page: Page): Promise<string> {
  return /\d dB/.test((await page.locator(".outmeter .peak").textContent()) ?? "") ? "a sound" : "silence";
}
/** Each reads what is there now, for the values that a promise names. */
export const RECEIVERS = { sound, preset, unit, keeps, sounds, identity, at, output };
export type Receiver = keyof typeof RECEIVERS;
