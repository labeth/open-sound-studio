// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A new version of a sound takes the place of the old one in the presets of the unit. The unit keeps both files, and
// each preset names the one that it plays: so the presets are written again, one by one, each read back before the
// next. As long as one is left, both files stay on the unit, and it can go on another time.
import { effect, signal, untracked } from "@preact/signals";
import { DeviceError } from "../lib/client.ts";
import { Change, says } from "../lib/newversion.ts";
import { KIND_MODULE, type ModuleFile, readModule } from "../lib/ohx.ts";
import type { PresetFile } from "../lib/presetfile.ts";
import type { Load, RemoteItem } from "../lib/records.ts";
import { versionOf } from "../lib/version.ts";
import { allowSent } from "./allow.ts";
import { fail, notify } from "./app.ts";
import { db } from "./db.ts";
import { fileName } from "./files.ts";
import { runJob } from "./jobs.ts";
import type { Sound } from "./library.ts";
import { isForeign } from "./makers.ts";
import { placed } from "./placed.ts";
import { items, online, refresh, unit, unitPresets } from "./unit.ts";

/** A sound on the unit of which the file to be added can be a new version. */
export interface Older {
  item: RemoteItem;
  file: ModuleFile;
  /** Both are surely by the same maker. */
  sure: boolean;
  /** The presets of the unit that play it. */
  presets: string[];
}
/** What was on the unit before, kept on this computer until it is no longer needed. */
export interface Before {
  /** The ids of both files. */
  old: string;
  now: string;
  name: string;
  data: Uint8Array;
  /** The text of each preset, by its place. */
  presets: Record<number, string>;
  /** What was put in its place. */
  written: Record<number, string>;
  /** The place that is being written: whether the unit plays the new one there is not known yet. */
  open?: number;
}
const STORE = "new-version";
/** A change that ended in the middle, because the link was lost. */
export const unfinished = signal<Before | null>(null);

// TRLC-LINKS: REQ-SND-941
function majorOf(version: string | undefined): number | undefined {
  return versionOf(version)?.[0];
}
/** The studio sent it to the unit as this very sound, which is the player's own and was built here now. */
// TRLC-LINKS: REQ-SND-941
function isOwn(s: Sound, item: RemoteItem): boolean {
  if (placed.value[item.id] !== s.id) return false;
  return s.origin === "mine" && !s.file && !isForeign(s);
}
/** Is it the same maker? Null when nobody can tell, as one of the files is not signed. */
// TRLC-LINKS: REQ-SND-941
function sameMaker(a: ModuleFile, b: ModuleFile): boolean | null {
  return a.signer && b.signer ? a.signer === b.signer : null;
}
// TRLC-LINKS: REQ-SND-941
async function presetsWith(id: string): Promise<{ slot: number; name: string; json: string }[]> {
  const all = [];
  for (const { slot, name } of (await unit().presets()).list) {
    const json = await unit().getPreset(slot);
    if (json.includes(id)) all.push({ slot, name, json });
  }
  return all;
}
/** The file on the unit that this one is a new version of: of the same name, the same first number, and not by
 * somebody else. The name alone says nothing, for a stranger's file can have it. */
// TRLC-LINKS: REQ-SND-941
export async function olderOf(s: Sound, file: ModuleFile): Promise<Older | undefined> {
  const { module, version } = file.meta;
  if (!module) return undefined;
  const others = items.value.filter((i) => i.id !== file.id && i.sound?.module === module);
  const alike = others.filter((i) => majorOf(i.sound?.version) === majorOf(version));
  for (const item of alike) {
    const old = await readModule(await unit().readFile(item.id));
    const same = isOwn(s, item) || sameMaker(old, file);
    if (same === false) continue;
    return { item, file: old, sure: same === true, presets: (await presetsWith(item.id)).map((p) => p.name) };
  }
  return undefined;
}

/** What became of the presets. */
interface Done {
  changed: string[];
  left: string[];
  gone: number;
  limited: number;
}
/** The unit says no to it, or takes it and does not play it. */
// TRLC-LINKS: REQ-SND-941
async function isPlayed(slot: number, json: string, before: Load | null): Promise<boolean> {
  try {
    const { problems } = await unit().putPreset(slot, json);
    const known = before?.problems ?? [];
    if (problems.some((p) => !known.includes(p))) return false;
    return says(JSON.parse(await unit().getPreset(slot)), JSON.parse(json));
  } catch (e) {
    if (e instanceof DeviceError) return false;
    throw e;
  }
}
/** One preset: the new version, or everything as it was. */
// TRLC-LINKS: REQ-SND-941, REQ-SND-948
async function writeOne(
  b: Before,
  { slot, json: old }: { slot: number; json: string },
  change: Change,
): Promise<boolean> {
  b.presets[slot] = old; // as it is now: the player can have changed it since the link was lost
  const json = JSON.stringify(change.preset(JSON.parse(old) as PresetFile));
  b.written[slot] = json;
  b.open = slot;
  await keep(b);
  const known = await unit().putPreset(slot, old); // what is wrong with it already
  const ok = await isPlayed(slot, json, known);
  if (!ok) await unit().putPreset(slot, old);
  b.open = undefined;
  await keep(b);
  return ok;
}
/** Kept on this computer before anything is changed; when that fails, nothing is. */
// TRLC-LINKS: REQ-SND-948
async function keep(b: Before): Promise<void> {
  await db.put("kv", STORE, b);
}
// TRLC-LINKS: REQ-SND-948
async function forget(): Promise<void> {
  unfinished.value = null;
  await db.del("kv", STORE).catch(fail);
}
/** Writes each preset that still names the old file. One that the player is changing on the unit is left alone. */
// TRLC-LINKS: REQ-SND-941, REQ-SND-948
async function writeAll(b: Before, old: ModuleFile, now: ModuleFile): Promise<Done> {
  const done: Done = { changed: [], left: [], gone: 0, limited: 0 };
  const { current, edited } = await unit().presets();
  for (const p of await presetsWith(b.old)) {
    const { slot, name } = p;
    const change = new Change(old, now);
    if ((edited && slot === current) || !(await writeOne(b, p, change))) {
      done.left.push(name);
      continue;
    }
    done.changed.push(name);
    done.gone += change.lost.gone;
    done.limited += change.lost.limited;
    if (slot === current) await unit().selectPreset(slot);
  }
  return done;
}
/** "A, B and 3 more" */
// TRLC-LINKS: REQ-SND-941
export function named(l: string[]): string {
  if (l.length < 2) return l.join();
  const more = l.length - 3;
  return more > 0 ? `${l.slice(0, 3).join(", ")} and ${more} more` : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`;
}
const settings = (n: number) => (n === 1 ? "1 setting" : `${n} settings`);
// TRLC-LINKS: REQ-SND-941
function whereNew(changed: string[]): string {
  if (!changed.length) return "on the unit";
  return changed.length === 1 ? `in ${changed[0]} now` : `in ${changed.length} presets now`;
}
/** What is left of the old one; nothing when it is gone. */
// TRLC-LINKS: REQ-SND-941
function whereOld(left: string[], isGone: boolean): string {
  if (left.length) return `${named(left)} still ${left.length === 1 ? "plays" : "play"} the old one`;
  return isGone ? "" : "The old one is still on the unit, as a preset that is not stored uses it";
}
// TRLC-LINKS: REQ-SND-941
function told(title: string, d: Done, isOldGone: boolean): string {
  const said = [
    `The new ${title} is ${whereNew(d.changed)}`,
    d.gone && `${settings(d.gone)} of a control that it does not have any more left out`,
    d.limited && `${settings(d.limited)} brought into its new range`,
    whereOld(d.left, isOldGone),
  ];
  return said.filter(Boolean).join(". ");
}
/** Puts the new version into the presets and takes the old one away, when nothing names it any more. */
// TRLC-LINKS: REQ-SND-941, REQ-SND-948
async function change(b: Before, now: ModuleFile): Promise<void> {
  const d = await writeAll(b, await readModule(b.data), now);
  const isOldGone = !d.left.length && (await unit().deleteItem(b.old)).deleted;
  await refresh();
  await forget();
  const run = () => void undo(b);
  notify(told(b.name, d, isOldGone), { ...(d.left.length ? { tone: "bad" } : {}), action: { label: "Undo", run } });
}
/** The file has arrived and may play. */
// TRLC-LINKS: REQ-SND-941, REQ-SND-948
export async function useInstead({ item, file }: Older, now: ModuleFile): Promise<void> {
  if (items.value.find((i) => i.id === now.id)?.sound?.waiting !== false)
    return void notify(
      `The new ${item.name} waits on the unit for your yes, so the presets still play the old one. Allow it there, and add it again.`,
    );
  const presets = Object.fromEntries((await presetsWith(item.id)).map((p) => [p.slot, p.json]));
  const b: Before = { old: item.id, now: now.id, name: item.name, data: file.bytes, presets, written: {} };
  await keep(b);
  unfinished.value = b;
  await change(b, now);
}
/** The old file and the old presets again. A preset that was changed since then keeps its change. */
// TRLC-LINKS: REQ-SND-948
export async function undo(b: Before): Promise<void> {
  await runJob(b.old, `${b.name} was not put back.`, async (w) => {
    w.on("Sending", 0);
    await unit().upload({ kind: KIND_MODULE, data: b.data, filename: fileName(b.name, "ohx") });
    await refresh();
    await allowSent(b.data);
    const { current, edited } = unitPresets.value;
    for (const [slot, json] of Object.entries(b.written)) {
      const n = Number(slot);
      if (!says(JSON.parse(await unit().getPreset(n)), JSON.parse(json))) continue;
      await unit().putPreset(n, b.presets[n]);
      if (n === current && !edited) await unit().selectPreset(n);
    }
    await unit().deleteItem(b.now); // stays when a preset uses it
    await refresh();
    notify(`The old ${b.name} is back in its presets`);
  });
}
/** Is there a change on this unit that ended in the middle? */
// TRLC-LINKS: REQ-SND-941, REQ-SND-948
export async function findUnfinished(): Promise<void> {
  const b = await db.get<Before>("kv", STORE).catch(() => undefined);
  const has = (id: string) => items.value.some((i) => i.id === id);
  unfinished.value = null;
  if (!b || !has(b.now)) return;
  if (!has(b.old)) return forget(); // only the last answer was lost
  unfinished.value = b;
  notify(`The link was lost while presets went over to the new ${b.name}.`, {
    action: { label: "Go on", run: () => void goOn() },
  });
}
/** The place that was being written when the link was lost is as it was before, unless somebody changed it. */
// TRLC-LINKS: REQ-SND-948
async function closeOpen(b: Before): Promise<void> {
  if (b.open === undefined) return;
  const there = JSON.parse(await unit().getPreset(b.open));
  if (says(there, JSON.parse(b.written[b.open]))) await unit().putPreset(b.open, b.presets[b.open]);
}
// TRLC-LINKS: REQ-SND-941
export async function goOn(): Promise<void> {
  const b = unfinished.value;
  if (!b) return;
  await runJob(b.old, "The presets were not all changed.", async (w) => {
    w.on("Changing presets", null);
    await closeOpen(b);
    await change(b, await readModule(await unit().readFile(b.now)));
  });
}
effect(() => {
  if (online.value) untracked(() => void findUnfinished());
});
