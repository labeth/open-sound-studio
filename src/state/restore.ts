// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Takes back what "Save everything" wrote. It only adds: what is here stays as it is, and what differs from it
// is put beside it.
import { signal } from "@preact/signals";
import { type Archive, type KeptSound, type KeptText, readArchive } from "../lib/archive.ts";
import { hex } from "../lib/bytes.ts";
import { checkedItem } from "../lib/dataitem.ts";
import { compileFaust } from "../lib/faust.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import { readModule } from "../lib/ohx.ts";
import type { Preset } from "../lib/preset.ts";
import { infoFromC } from "../lib/source.ts";
import { type Fields, fieldsOf } from "../lib/untrusted.ts";
import { notify } from "./app.ts";
import { addFavourites } from "./browse.ts";
import { addData, dataItems } from "./data.ts";
import { drafts, dropDraft, hasRoom, isKept, leaveDraft } from "./draft.ts";
import { identity, offerKey, saveIdentity } from "./identity.ts";
import { putSound, type Sound, sounds } from "./library.ts";
import { areWhole, origins as here, isKnown, type Origin, originIn, originNotes, setOrigin, trust } from "./makers.ts";
import { takeParts } from "./ownparts.ts";
import { takeSongs } from "./ownsongs.ts";
import { addPreset, presets } from "./presets.ts";
import { takeProgress } from "./progress.ts";
import { addSettings } from "./selection.ts";
import { soundOf } from "./share.ts";

/** The file that waits for the answer whose it is. */
export const opened = signal<ReturnType<typeof readArchive> | null>(null);
/** What became of the entries of the file, and whose it is. */
interface Tally {
  own: boolean;
  /** What has no note on its maker is the player's: the notes of the own file are whole, or the player says so. */
  mine: boolean;
  /** Who made the sounds of the file first, by their names in it. */
  origins: Fields;
  added: number;
  here: number;
  texts: number;
  damaged: number;
  /** Good, and not stored: the browser has no room, or takes nothing. */
  unstored: number;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// TRLC-LINKS: REQ-SND-670
function whatIsOwn({ source, ui = null, values = {}, presets: own }: Sound | KeptSound): unknown[] {
  return [source, ui, Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)), own];
}
// TRLC-LINKS: REQ-SND-670
function isSame(a: Sound, b: KeptSound): boolean {
  if (b.file) return !!a.file && hex(a.file) === hex(b.file);
  return same(whatIsOwn(a), whatIsOwn(b));
}
// TRLC-LINKS: REQ-SND-670
async function infoOf({ id, lang, source, ui }: KeptText): Promise<ModuleInfo | null> {
  try {
    return lang === "c" ? infoFromC(source, ui) : (await compileFaust(source, `restore:${id}`)).info;
  } catch {
    return null;
  }
}
/** Made again from its source or its unit file; null when its source does not compile. */
// TRLC-LINKS: REQ-SND-670
async function soundFrom(k: KeptSound): Promise<Sound | null> {
  const { id, modified, presets: own, values, lang, source = "", ui = null } = k;
  if (k.file) return { ...soundOf(await readModule(k.file)), modified };
  const info = await infoOf(textFrom(k));
  return info && { id, origin: "mine", lang, info, print: null, presets: own, modified, source, ui, values };
}
// TRLC-LINKS: REQ-SND-670
function textFrom({ id, lang, source = "", ui = null, presets: own, values = {} }: KeptSound): KeptText {
  return { id, lang, source, ui, presets: own, values, title: /declare\s+name\s+"([^"]*)"/.exec(source)?.[1] ?? "" };
}
const OWN = "my:";
const freshId = () => `${OWN}${crypto.randomUUID()}`;
/** Its name in the file, if that is free. A name that somebody else chose could be the one of a library sound or of a
 * text of the player, and presets would then play the wrong sound. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670
function freeId({ id, origin }: Sound, own: boolean): string {
  if (origin === "mine" && !(own && id.startsWith(OWN))) return freshId();
  return sounds.value.some((s) => s.id === id) ? freshId() : id;
}
/** The first maker stays with it: the one of the file, or else what the thing says itself. What is noted here for
 * the same name stays. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670
async function keepOrigin(ids: { id: string; name: string }, itself: Origin | null, n: Tally): Promise<void> {
  const o = originIn(Object.hasOwn(n.origins, ids.name) && n.origins[ids.name], n.own) ?? itself;
  if (o && !Object.hasOwn(here.value, ids.id)) await setOrigin(ids.id, o);
}
/** What somebody else's file calls its own is not the player's, nor is what nobody knows the maker of. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
function makerOf({ origin, info: { title, author } }: Sound, own: boolean): Origin | null {
  return own || origin === "shared" ? null : { title, author, signer: null };
}
// TRLC-LINKS: REQ-SND-670
function count(stored: boolean, n: Tally): void {
  if (stored) n.added++;
  else n.unstored++;
}
/** Gives back the name in the store that it has here. */
// TRLC-LINKS: REQ-SND-670
async function takeSound(k: KeptSound, n: Tally): Promise<string> {
  const there = sounds.value.find((s) => s.origin !== "library" && isSame(s, k));
  if (there) {
    n.here++;
    return there.id;
  }
  const s = await soundFrom(k);
  if (!s) {
    await takeText(textFrom(k), n);
    return k.id;
  }
  const id = freeId(s, n.own);
  await keepOrigin({ id, name: k.id }, makerOf(s, n.mine), n);
  count(await putSound({ ...s, id }), n);
  return id;
}
// TRLC-LINKS: REQ-SND-670
async function takeText(t: KeptText, n: Tally): Promise<void> {
  const known = [...drafts.value, ...sounds.value].some((d) => d.source === t.source && same(d.values, t.values));
  if (known) n.here++;
  else {
    const id = n.own ? t.id : freshId();
    await keepOrigin({ id, name: t.id }, n.mine ? null : { title: t.title, author: "", signer: null }, n);
    const left = leaveDraft({ ...t, id, saved: false, edited: true });
    if (isKept(left) && hasRoom()) n.texts++;
    else {
      dropDraft(left);
      n.unstored++;
    }
  }
}
/** A sound that got another name here is meant by the new one. */
// TRLC-LINKS: REQ-SND-658, REQ-SND-670
function renamed(p: Preset, ids: ReadonlyMap<string, string>): Preset {
  const blocks = p.blocks.map((b) => (b.sound ? { ...b, sound: ids.get(b.sound) ?? b.sound } : b));
  return { ...p, blocks };
}
/** Also under another name: a file that is restored twice brings its presets once. */
// TRLC-LINKS: REQ-SND-670
async function takePreset(p: Preset, n: Tally): Promise<void> {
  const itself = (x: Preset) => ({ ...x, id: "", modified: 0 });
  if (presets.value.some((x) => same(itself(x), itself(p)))) n.here++;
  else {
    const taken = presets.value.some((x) => x.id === p.id);
    count(await addPreset(taken ? { ...p, id: crypto.randomUUID() } : p), n);
  }
}
// TRLC-LINKS: REQ-SND-670
async function takeData(bytes: Uint8Array, n: Tally): Promise<void> {
  const d = await checkedItem(bytes);
  if (dataItems.value.some((x) => x.id === d.id)) n.here++;
  else count(await addData(d), n);
}
/** The makers that the player trusts are only added to, and come only from the player's own file. */
// TRLC-LINKS: REQ-SND-659, REQ-SND-670
async function takeMakersOf({ notes }: Archive): Promise<void> {
  const theirs = Object.entries(fieldsOf(notes.makers)).filter((e): e is [string, string] => typeof e[1] === "string");
  for (const [key, name] of theirs) if (!isKnown(key)) trust(key, name);
}
/** How the store says that it is full, and that it takes nothing. */
const NOT_STORED = ["QuotaExceededError", "AbortError"];
/** Without the notes on makers here, no maker can be noted, and what has one is not taken in. */
// TRLC-LINKS: REQ-SND-670
function countLost(e: unknown, n: Tally): void {
  if (originNotes.unread || (e instanceof DOMException && NOT_STORED.includes(e.name))) n.unstored++;
  else n.damaged++;
}
/** An entry that cannot be taken in does not keep the others out. */
// TRLC-LINKS: REQ-SND-670
async function each<T>(l: T[], n: Tally, take: (x: T) => unknown): Promise<void> {
  for (const x of l) {
    try {
      await take(x);
    } catch (e) {
      countLost(e, n);
    }
  }
}
/** What the player's own file has besides. */
// TRLC-LINKS: REQ-SND-670
async function takeNotes(all: Archive, n: Tally): Promise<void> {
  const { notes } = all;
  await each([notes["practice songs"]], n, async (v) => {
    n.added += await takeSongs(v);
  });
  await each([notes["own parts"]], n, async (v) => {
    n.added += await takeParts(v);
  });
  await each([notes["practice progress"]], n, takeProgress);
  await each([notes.settings], n, addSettings);
  await takeMakersOf(all);
}
// TRLC-LINKS: REQ-SND-670
async function takeAll(all: Archive, n: Tally): Promise<void> {
  const ids = new Map<string, string>();
  await each(all.sounds, n, async (k) => ids.set(k.id, await takeSound(k, n)));
  await each(all.data, n, (d) => takeData(d.bytes, n));
  await each(all.presets, n, (p) => takePreset(renamed(p, ids), n));
  await each(all.texts, n, (t) => takeText(t, n));
  if (!n.own) return;
  await takeNotes(all, n);
  addFavourites(all.favourites.map((id) => ids.get(id) ?? id));
  if (all.author && !identity.value.author) saveIdentity({ author: all.author });
  if (all.seed) await offerKey(all.seed);
}
// TRLC-LINKS: REQ-SND-670
function wordsFor({ added, here: known, texts, damaged, unstored }: Tally): string {
  const say = (n: number, one: string, many: string) => (n ? [n === 1 ? one : `${n} ${many}`] : []);
  return [
    `Restored ${added}`,
    ...say(known, "One was here already", "were here already"),
    ...say(texts, "One text is in the list in Create", "texts are in the list in Create"),
    ...say(damaged, "One is damaged and was left out", "are damaged and were left out"),
    ...say(unstored, "One could not be stored in this browser", "could not be stored in this browser"),
  ].join(". ");
}
// TRLC-LINKS: REQ-SND-670
export async function openArchive(f: File): Promise<void> {
  opened.value = readArchive(await f.text());
}
/** The file that waits does not say, or not for all, who made what is in it. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
export function lacksMakers(): boolean {
  return !areWhole(opened.value!.all.notes.origins);
}
/** `own`: the user has saved the file. From another's file neither the key, the name nor whom he trusts is taken.
 * `allMine`: the user has also made what the file names no maker for. */
// TRLC-LINKS: REQ-SND-670
export async function restore(own: boolean, allMine = false): Promise<void> {
  const { all, damaged } = opened.value!;
  const mine = own && (allMine || !lacksMakers());
  opened.value = null;
  const origins = fieldsOf(all.notes.origins);
  const n: Tally = { own, mine, origins, added: 0, here: 0, texts: 0, damaged, unstored: 0 };
  await takeAll(all, n);
  notify(wordsFor(n), n.damaged + n.unstored ? { tone: "bad" } : {});
}
