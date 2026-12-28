// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The presets of the player, and every change to the open one.
import { computed, effect, signal } from "@preact/signals";
import { type Beside, beside, isFull } from "../lib/beside.ts";
import { messageOf } from "../lib/diagnostics.ts";
import {
  type Fit,
  fit,
  type Items,
  ioOf,
  itemsNeed,
  memoryOf,
  mixes,
  moveToFit,
  type Need,
  NO_ITEMS,
  passed,
  takesMean,
  withItems,
} from "../lib/fit.ts";
import type { Measured, SoundClass } from "../lib/ohx.ts";
import {
  atSnapshot,
  blocksOf,
  type DataChoice,
  emptyPreset,
  inSnapshot,
  isOn,
  MAX_BLOCKS,
  newKey,
  PART_NAME,
  PARTS,
  type Part,
  type Preset,
  type PresetBlock,
  paramsOf,
  withBlock,
  withoutBlock,
} from "../lib/preset.ts";
import { controlsOf, fromFile, hasNumbers, homeless, type Meant, toFile, withNames } from "../lib/presetfile.ts";
import { presetOf, type Ready } from "../lib/ready.ts";
import { type RemoteItem, type RemoteSound, remoteSize } from "../lib/records.ts";
import { tooManyValues } from "../lib/snapvalues.ts";
import { fail, go, notify, recall, remember } from "./app.ts";
import { dataItems } from "./data.ts";
import { db } from "./db.ts";
import { byModule, type Sound, sounds } from "./library.ts";
import { fileOf, namesake, placed, thereOf } from "./placed.ts";
import { noteStored } from "./stored.ts";
import { apply, didAdd, didDelete } from "./undo.ts";
import { items, refresh, unit } from "./unit.ts";

type Cost = Omit<Need, "key">;
/** Cycles per block, and whether it needs a DSP for itself. */
export type Size = Pick<Cost, "cycles" | "size">;
export const presets = signal<Preset[]>([]);
const openId = signal<string | null>(null);
export const preset = computed(() => presets.value.find((p) => p.id === openId.value) ?? null);
export const part = signal<Part>("guitar");
export const blockKey = signal<string | null>(null);
export const block = computed(() => preset.value?.blocks.find((b) => b.key === blockKey.value) ?? null);

// TRLC-LINKS: REQ-SND-742
export function soundOf(b: Meant): Sound | undefined {
  const ids = [b.sound, placed.value[b.item ?? ""], `file:${b.item}`];
  return ids.map((id) => sounds.value.find((s) => s.id === id)).find(Boolean) ?? byModule.value.get(b.module);
}
const infoOf = (b: Meant) => soundOf(b)?.info;
/** The file on the unit that is surely the sound of a block. */
// TRLC-LINKS: REQ-SND-658
export function onUnit(b: PresetBlock): RemoteItem | undefined {
  return fileOf(b, soundOf(b));
}
/** A file on the unit that has the name of the block's sound, and of which nobody knows whether it is that sound. */
// TRLC-LINKS: REQ-SND-658
export function namedAlike(b: PresetBlock): RemoteItem | undefined {
  return onUnit(b) ? undefined : namesake(b.module);
}
/** The player says that the file on the unit is the sound that the preset means. */
// TRLC-LINKS: REQ-SND-658
export function takeNamed(b: PresetBlock): void {
  const { id, name } = namedAlike(b)!;
  const same = (x: PresetBlock) => x.module === b.module && !onUnit(x);
  const all = new Set(preset.value!.blocks.filter(same).map((x) => x.key));
  change(`Use ${name} of the unit`, (q) => ({
    ...q,
    blocks: q.blocks.map((x) => (all.has(x.key) ? { ...x, item: id } : x)),
  }));
}
/** What a sound takes of a DSP. The unit does not say how much data it has. */
// TRLC-LINKS: REQ-SND-733
function takes(there: RemoteSound | undefined, here?: Measured): Pick<Need, "cycles" | "memory"> {
  return { cycles: there?.cycles || here?.cycles || 0, memory: here ?? memoryOf(there) };
}
/** What a sound of the library needs, as measured on the unit or when it was built. */
// TRLC-LINKS: REQ-SND-733
export function needOf(s: Sound): Cost {
  return {
    ...takes(thereOf(s.id)?.sound, s.measured),
    module: s.info.module,
    size: s.info.size,
    io: [s.info.nIn, s.info.nOut],
    items: NO_ITEMS,
    single: takesMean(s.info.cls, { model: takesModel(s), stereo: false }),
  };
}
// TRLC-LINKS: REQ-SND-771
function takesModel(s: Sound): boolean {
  return s.info.params.some((p) => p.resource === "model");
}
// TRLC-LINKS: REQ-SND-768
function itemsOf(b: PresetBlock): Items {
  const known = [...dataItems.value, ...items.value];
  return itemsNeed(Object.values(b.data).map((c) => known.find((d) => d.id === c.item)));
}
// TRLC-LINKS: REQ-SND-733
export function sizeOf(b: PresetBlock): Cost {
  const s = soundOf(b);
  const there = onUnit(b)?.sound;
  const played = itemsOf(b);
  const single = (cls: string | undefined, model: boolean) => takesMean(cls, { model, stereo: b.stereo });
  if (s) return { ...needOf(s), items: played, single: single(s.info.cls, takesModel(s)) };
  return {
    ...takes(there),
    absent: !there,
    module: b.module,
    size: remoteSize(there),
    io: ioOf(there),
    items: played,
    single: single(there?.cls, played.models > 0),
  };
}
/** Its size in this preset: with its amp model and impulse responses, twice when it runs twice. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
export function sizeHere(b: PresetBlock): Size {
  const n = sizeOf(b);
  return { size: n.size, cycles: n.cycles && withItems(n) * (runsTwice(b) ? 2 : 1) };
}
// TRLC-LINKS: REQ-SND-733
function chains(p: Preset): Need[][] {
  return PARTS.map((x) => blocksOf(p, x).map((b) => ({ key: b.key, ...sizeOf(b) })));
}
/** The sounds of the shown part that mix stereo to mono: by key, the stereo sound in front of each. */
// TRLC-LINKS: REQ-SND-771
export const mixedDown = computed(() => {
  const p = preset.value;
  return new Map(p ? mixes(chains(p)[PARTS.indexOf(part.value)]) : []);
});
/** The signal at each sound of the preset, by key. */
const signals = computed(() => {
  const all = preset.value ? chains(preset.value).flatMap(passed) : [];
  return new Map(all.map((x) => [x.n.key, x]));
});
// TRLC-LINKS: REQ-SND-733, REQ-SND-749
export function runsTwice(b: PresetBlock): boolean {
  return signals.value.get(b.key)?.twice ?? false;
}
/** Is it for the player to say whether the sound runs once or for each side? */
// TRLC-LINKS: REQ-SND-773
export function hasInputChoice(b: PresetBlock): boolean {
  const s = soundOf(b);
  const at = signals.value.get(b.key);
  if (!s || !at?.from || at.n.io[1] !== 1) return false;
  const choice = (stereo: boolean) => takesMean(s.info.cls, { model: takesModel(s), stereo });
  return choice(false) !== choice(true);
}
// TRLC-LINKS: REQ-SND-773
function withStereo(p: Preset, b: PresetBlock, stereo: boolean): Preset {
  return { ...p, blocks: p.blocks.map((x) => (x.key === b.key ? { ...x, stereo } : x)) };
}
/** One input for both sides, or a run for each side where there is room for it. */
// TRLC-LINKS: REQ-SND-773
export function setStereo(b: PresetBlock, stereo: boolean): void {
  if (stereo && !fit(chains(withStereo(preset.value!, b, true))).ok)
    notify("There is no room to run it twice. Take something out first.", { tone: "bad" });
  else change("Set input", (q) => withStereo(q, b, stereo));
}
export const presetFit = computed(() => preset.value && fit(chains(preset.value)));
/** What is left beside its sounds, when they fit, and whether that is little; not with one that nobody has measured. */
export const presetBeside = computed(() => {
  const f = presetFit.value;
  if (!f?.ok || f.unknown) return null;
  const all = chains(preset.value!);
  const left = beside(all);
  return { left, full: isFull(all, left) };
});
/** What is left beside one sound of the unit or of the library alone. */
// TRLC-LINKS: REQ-SND-998
export function besideOf(n: Cost): Beside {
  return beside([[{ key: "alone", ...n }], [], []]);
}
/** What a sound on the unit needs, when only the unit knows it. */
// TRLC-LINKS: REQ-SND-998
export function needThere(s: RemoteSound): Cost {
  const single = takesMean(s.cls, { model: false, stereo: false });
  return { ...takes(s), module: "", size: remoteSize(s), io: ioOf(s), items: NO_ITEMS, single };
}
/** The sound that makes the preset fit when it takes a stereo signal as mono again. */
export const helpfulMono = computed(() => {
  const p = preset.value;
  if (!p || presetFit.value?.ok !== false) return undefined;
  const second = p.blocks.filter((b) => runsTwice(b) && hasInputChoice(b));
  return second.find((b) => fit(chains(withStereo(p, b, false))).ok);
});
/** If there is none: the stereo effect to move, and the sound that it goes behind, when that helps. */
export const helpfulMove = computed(() =>
  presetFit.value?.ok === false && !helpfulMono.value ? moveToFit(chains(preset.value!)) : null,
);
/** Would the open preset still fit with this sound in the shown part, perhaps in the place of a block? */
// TRLC-LINKS: REQ-SND-682, REQ-SND-733, REQ-SND-742
export function fitWith(s: Sound, at: number, instead = ""): Fit {
  const all = chains(withoutBlock(preset.value!, instead));
  all[PARTS.indexOf(part.value)].splice(at, 0, { key: s.id, ...needOf(s) });
  return fit(all);
}

// --- the list ---
// TRLC-LINKS: REQ-SND-742
export async function loadPresets(): Promise<void> {
  presets.value = (await db.all<Preset>("presets")).sort((a, b) => a.name.localeCompare(b.name));
  const last = presets.value.find((p) => p.id === recall("preset"));
  openId.value = (last ?? presets.value[0])?.id ?? null;
}
// TRLC-LINKS: REQ-SND-742
export function openPreset(id: string | null): void {
  openId.value = id;
  if (id) remember("preset", id);
  blockKey.value = null;
}
/** Also what another window stored or removed. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-796
export function takePreset(id: string, p: Preset | undefined): void {
  const l = presets.value;
  if (!p) presets.value = l.filter((x) => x.id !== id);
  else presets.value = l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? p : x)) : [...l, p];
  if (!p && openId.value === id) openPreset(presets.value[0]?.id ?? null);
}
// TRLC-LINKS: REQ-SND-742
async function store(p: Preset): Promise<boolean> {
  takePreset(p.id, p);
  try {
    await db.put("presets", p.id, p);
    return true;
  } catch (e) {
    fail(e, "The preset could not be stored.");
    return false;
  }
}
// TRLC-LINKS: REQ-SND-742
function put(p: Preset): void {
  void store(p);
  openId.value = p.id;
  remember("preset", p.id);
}
/** Beside the others: the open one stays open. */
// TRLC-LINKS: REQ-SND-670
export function addPreset(p: Preset): Promise<boolean> {
  const stored = store(p);
  openId.value ??= p.id;
  return stored;
}
// TRLC-LINKS: REQ-SND-742
function drop(p: Preset): void {
  takePreset(p.id, undefined);
  void db.del("presets", p.id).catch(fail);
}
const stored = (p: Preset) => presets.value.find((x) => x.id === p.id);
/** Another window has not changed it since: each change has a time of its own. */
// TRLC-LINKS: REQ-SND-664
function isSame(p: Preset): boolean {
  return stored(p)?.modified === p.modified;
}
// TRLC-LINKS: REQ-SND-664
function entryOf(p: Preset) {
  return { put: () => put(p), drop: () => drop(p), there: () => !!stored(p), same: () => isSame(p) };
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-742
function add(p: Preset, label: string): void {
  put(p);
  blockKey.value = null;
  didAdd(label, entryOf(p));
}
// TRLC-LINKS: REQ-SND-742
export function createPreset(): void {
  const taken = new Set(presets.value.map((p) => p.name));
  let name = "New preset";
  for (let i = 2; taken.has(name); i++) name = `New preset ${i}`;
  add(emptyPreset(name), "New preset");
}
/** Opens a ready preset as the player's own, with the controls of its amp or instrument. */
// TRLC-LINKS: REQ-SND-777
export function addReady(r: Ready): void {
  const there = presets.value.find((p) => p.name === r.name);
  if (there) openPreset(there.id);
  else
    add(
      presetOf(r, (module) => infoOf({ module })?.version ?? ""),
      r.name,
    );
  part.value = r.part;
  const mine = blocksOf(preset.value!, r.part);
  blockKey.value = (mine.find((b) => soundOf(b)?.info.cls === "amp") ?? mine[0])?.key ?? null;
}
// TRLC-LINKS: REQ-SND-742
export function duplicatePreset(p: Preset): void {
  add({ ...structuredClone(p), id: crypto.randomUUID(), name: `${p.name} copy`.slice(0, 24) }, "Copy preset");
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-742
export function removePreset(p: Preset): void {
  drop(p);
  notify(`Deleted ${p.name}`, { action: didDelete(p.name, entryOf(p)) });
}
// TRLC-LINKS: REQ-SND-743
export function importPreset(json: string): void {
  add(fromFile(json, infoOf), "Import preset");
}
/** The file of a preset; it names the sounds and data as they are on the unit. */
// TRLC-LINKS: REQ-SND-743
export function presetFile(p: Preset, forOthers = false): string {
  const blocks = p.blocks.map((b) => ({ ...b, item: onUnit(b)?.id ?? b.item }));
  return JSON.stringify(toFile({ ...p, blocks }, infoOf, forOthers));
}
/** What the player has to know of settings that the file of the preset cannot hold; empty when it holds all. */
// TRLC-LINKS: REQ-SND-691
export function notWritten(p: Preset): string[] {
  const lost = homeless(p, infoOf);
  return lost.length ? [`Left out, as no sound here has such a control any more: ${lost.join(", ")}`] : [];
}

/** A missing sound has come: the settings that had only a number get their names, and are heard. */
effect(() => {
  const p = preset.value;
  if (p && hasNumbers(p, infoOf)) put(withNames(p, infoOf));
});

// --- the unit's presets ---
/** Why the unit would refuse the open preset for its snapshots; null when it keeps them all. */
export const tooDifferent = computed(() => preset.value && tooManyValues(toFile(preset.value, infoOf)));
// TRLC-LINKS: REQ-SND-686, REQ-SND-691, REQ-SND-748, REQ-SND-935
export async function storeOnUnit(p: Preset, slot: number): Promise<void> {
  try {
    const file = presetFile(p);
    const why = tooManyValues(JSON.parse(file));
    if (why) return void notify(why, { tone: "bad" });
    const { problems } = await unit().putPreset(slot, file);
    const said = [...problems, ...notWritten(p), ...(await notPlayed(slot))];
    noteStored(p, slot);
    await refresh().catch(() => {}); // it is stored all the same
    notify([`Stored ${p.name} in slot ${slot + 1}`, ...said].join(". "), said.length ? { tone: "bad" } : {});
  } catch (e) {
    fail(e, "The preset was not stored.");
  }
}
/** What is stored is stored, also when the unit does not play it. */
// TRLC-LINKS: REQ-SND-748
async function notPlayed(slot: number): Promise<string[]> {
  try {
    await unit().selectPreset(slot);
    return [];
  } catch (e) {
    return [`The unit does not play it: ${messageOf(e)}`];
  }
}
// TRLC-LINKS: REQ-SND-748
export async function readFromUnit(slot: number): Promise<void> {
  try {
    importPreset(await unit().getPreset(slot));
  } catch (e) {
    fail(e, "The preset could not be read.");
  }
}

// --- changes ---
// TRLC-LINKS: REQ-SND-664, REQ-SND-722, REQ-SND-742
export function change(label: string, f: (p: Preset) => Preset, key?: string): void {
  const from = preset.value;
  if (!from) return;
  const modified = Math.max(Date.now(), from.modified + 1);
  apply({ label, key: key && `${from.id}:${key}`, from, to: { ...f(from), modified }, put, is: isSame });
}
/** Why nothing, or not this sound, can be added to the open preset or take the place of a block; null when it can. */
// TRLC-LINKS: REQ-SND-682, REQ-SND-742
export function blocked(adding: Sound | null, instead?: string): string | null {
  const blocks = preset.value?.blocks.filter((b) => b.key !== instead) ?? [];
  const whole = blocks.find((b) => sizeOf(b).size === "unit");
  if (whole)
    return `${soundOf(whole)?.info.title ?? "A sound here"} uses the whole unit: both DSPs play it, so no other sound can run beside it.`;
  if (adding?.info.size === "unit" && blocks.length)
    return `${adding.info.title} uses the whole unit, and this preset already has sounds. Give it a preset of its own.`;
  return null;
}
interface Adding {
  params?: Record<string, number>;
  /** The block whose place it takes. */
  instead?: string;
}
// TRLC-LINKS: REQ-SND-742
function blockOf({ id, info }: Sound): Omit<PresetBlock, "part" | "params"> {
  return {
    key: newKey(),
    module: info.module || id,
    version: info.version,
    item: "",
    sound: id,
    controls: controlsOf(info),
    on: true,
    stereo: false,
    data: {},
  };
}
// TRLC-LINKS: REQ-SND-742
function full(p: Preset, where: Part): string | null {
  const max = MAX_BLOCKS[where];
  return blocksOf(p, where).length < max ? null : `${PART_NAME[where]} holds ${max} sounds. Remove one first.`;
}
// TRLC-LINKS: REQ-SND-682, REQ-SND-742
export function addBlock(s: Sound, at: number, { params = s.values ?? {}, instead }: Adding = {}): boolean {
  const p = preset.value;
  const where = part.value;
  if (!p) return false;
  const why = blocked(s, instead) ?? (instead ? null : full(p, where));
  if (why) {
    notify(why, { tone: "bad" });
    return false;
  }
  const b: PresetBlock = { ...blockOf(s), part: where, params };
  change(`${instead ? "Change to" : "Add"} ${s.info.title}`, (q) =>
    withBlock(instead ? withoutBlock(q, instead) : q, b, at),
  );
  blockKey.value = b.key;
  return true;
}
const PART_OF: Partial<Record<SoundClass, Part>> = { synth: "keys", keys: "keys", drums: "drums" };
/** Puts a sound of the library, set as it is there, at the end of a preset or of a new one. An instrument
 * takes the place of the one that the part has. */
// TRLC-LINKS: REQ-SND-778
export function bring(s: Sound, params: Record<string, number>, to: Preset | null): void {
  if (to) openPreset(to.id);
  else createPreset();
  const p = preset.value!;
  const instrument = s.info.nIn === 0;
  part.value = PART_OF[s.info.cls] ?? "guitar";
  const mine = blocksOf(p, part.value);
  const instead = instrument ? mine[0]?.key : undefined;
  if (addBlock(s, instrument ? 0 : mine.length, { params, instead }))
    notify(`Added ${s.info.title} to ${p.name}`, { action: { label: "Show", run: () => go("presets") } });
}
// TRLC-LINKS: REQ-SND-742
export function removeBlock(key: string): void {
  if (blockKey.value === key) blockKey.value = null;
  change("Remove sound", (q) => withoutBlock(q, key));
}
/** Put a block in front of the block that is now at place `to`. */
// TRLC-LINKS: REQ-SND-742
export function moveBlock(key: string, to: number): void {
  const p = preset.value;
  const b = p?.blocks.find((x) => x.key === key);
  if (!p || !b) return;
  const from = blocksOf(p, b.part).indexOf(b);
  change("Move sound", (q) => withBlock(q, b, to > from ? to - 1 : to));
}
// TRLC-LINKS: REQ-SND-744
export function toggleBlock(b: PresetBlock): void {
  change("Switch sound", (q) => inSnapshot(q, (s) => ({ ...s, on: { ...s.on, [b.key]: !isOn(q, b) } })));
}
/** Values of a block in the current snapshot. */
// TRLC-LINKS: REQ-SND-744
export function setParams(b: PresetBlock, v: Record<string, number>, label = `Set ${Object.keys(v)[0]}`): void {
  change(
    label,
    (q) => inSnapshot(q, (s) => ({ ...s, params: { ...s.params, [b.key]: { ...s.params[b.key], ...v } } })),
    `${b.key}:${Object.keys(v)}`,
  );
}
/** The values of the current snapshot become those of all. */
// TRLC-LINKS: REQ-SND-744
export function useInAll(b: PresetBlock): void {
  change("Copy to all snapshots", (q) => ({
    ...q,
    blocks: q.blocks.map((x) => (x.key === b.key ? { ...x, params: paramsOf(q, b) } : x)),
    snapshots: q.snapshots.map((s) => ({
      ...s,
      params: Object.fromEntries(Object.entries(s.params).filter(([k]) => k !== b.key)),
    })),
  }));
}
// TRLC-LINKS: REQ-SND-728
export function chooseData(b: PresetBlock, label: string, d: DataChoice | null): void {
  const { [label]: _, ...rest } = b.data;
  change(`Choose ${label}`, (q) => ({
    ...q,
    blocks: q.blocks.map((x) => (x.key === b.key ? { ...x, data: d ? { ...rest, [label]: d } : rest } : x)),
  }));
}
/** Going to a snapshot that is in use is not a change to undo. */
// TRLC-LINKS: REQ-SND-744
export function toSnapshot(n: number): void {
  const p = preset.value;
  if (!p || p.snapshot === n) return;
  if (p.snapshots[n].used) put(atSnapshot(p, n));
  else change(`New snapshot ${n + 1}`, (q) => atSnapshot(q, n));
}
