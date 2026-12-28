// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The open document of the Create page: its text, the live compile, its control values.
import { computed, effect, signal, untracked } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import type { SlotSpec } from "../audio/messages.ts";
import { DEFAULT_SOURCE, phrase } from "../audio/phrases.ts";
import { renderPrint } from "../audio/print.ts";
import { type Diagnostic, errorOf, hasErrors } from "../lib/diagnostics.ts";
import { type Compiled, CompileError, compileFaust } from "../lib/faust.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import { fitPresets } from "../lib/moduletext.ts";
import type { ModulePreset, SoundClass } from "../lib/ohx.ts";
import { infoFromC, setDeclares, withoutMarkers } from "../lib/source.ts";
import { fail, notify, place } from "./app.ts";
import { type Draft, dropDraft, findDrafts, keepDraft, leaveOpen, stillLeft, type Text, textIn } from "./draft.ts";
import { identity } from "./identity.ts";
import { panelOf, putSound, type Sound, sounds, sourceOf, valuesOf } from "./library.ts";
import { hasB, play, playing, setSubject, side, subject, subjectOf } from "./listen.ts";
import { descend } from "./makers.ts";
import { isTaken, ownModule } from "./modulename.ts";
import { forgetSettings } from "./selection.ts";
import { apply } from "./undo.ts";

export interface Doc {
  /** The own sound it is stored as; a new document has one from the start. */
  id: string;
  lang: "faust" | "c";
  source: string;
  /** Control panel description of a C sound. */
  ui: string | null;
  presets: ModulePreset[];
  saved: boolean;
  /** The player has changed it: it is not thrown away, even if it never ran. */
  edited?: true;
  /** When the stored sound was changed that this text began with. */
  base?: number;
  /** Counts loads, so that the editor replaces its text only then. */
  load: number;
}
export type Values = Record<string, number>;
export const doc = signal<Doc | null>(null);
export const compiled = signal<Compiled | null>(null);
const cInfo = signal<ModuleInfo | null>(null);
export const info = computed(() => (doc.value?.lang === "c" ? cInfo.value : (compiled.value?.info ?? null)));
export const diagnostics = signal<Diagnostic[]>([]);
export const broken = computed(() => hasErrors(diagnostics.value));
/** The text is newer than `info`. */
export const compiling = signal(false);
/** A sound that was opened just now can be played as soon as it is compiled. */
export const waits = computed(() => doc.value?.lang === "faust" && !compiled.value && compiling.value);
export const values = signal<Values>({});

// --- opening ---
let loads = 0;
// TRLC-LINKS: REQ-SND-703, REQ-SND-727
function open(d: Omit<Doc, "load">, v: Values = {}): void {
  doc.value = { ...d, load: ++loads };
  compiled.value = cInfo.value = null;
  diagnostics.value = [];
  values.value = v;
  void check();
}
const TEMPLATES = import.meta.glob<string>("../templates/*", { query: "?raw", import: "default" });
// TRLC-LINKS: REQ-SND-703
function freshId(): string {
  return `my:${crypto.randomUUID()}`;
}
// TRLC-LINKS: REQ-SND-703
function freeName(base: string): string {
  const taken = new Set(sounds.value.map((s) => s.info.title));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
  return name;
}
// TRLC-LINKS: REQ-SND-703
export function titleOf(source: string): string {
  return /declare name "([^"]*)"/.exec(source)?.[1] ?? "Untitled";
}
/** A new sound of a kind, from the template that already works. */
// TRLC-LINKS: REQ-SND-703
export async function newFrom(c: SoundClass): Promise<void> {
  const lang = c === "midi" ? "c" : "faust";
  const source = withoutMarkers(await TEMPLATES[`../templates/${c}.${lang === "c" ? "c" : "dsp"}`]());
  const ui = lang === "c" ? await TEMPLATES[`../templates/${c}.ui.json`]() : null;
  const name = freeName(titleOf(source));
  open({ id: freshId(), lang, ui, presets: [], saved: false, source: signed(source, { name, cls: c }) });
}
/** A sound from a few parts that are explained, for somebody who has never made one. It plays at once. */
// TRLC-LINKS: REQ-SND-950
export async function beginWith(what: string, cls: SoundClass): Promise<void> {
  const source = await TEMPLATES[`../templates/${what}.dsp`]();
  open({
    id: freshId(),
    lang: "faust",
    ui: null,
    presets: [],
    saved: false,
    source: signed(source, { name: freeName(titleOf(source)), cls }),
  });
  await playWhenReady();
}
/** The open sound plays as soon as it can; one that does not compile, or that is in C, only opens. */
// TRLC-LINKS: REQ-SND-719, REQ-SND-950
async function playWhenReady(): Promise<void> {
  await hearWhenReady();
  if (compiled.value && !broken.value) await play();
}
/** An own sound from the list plays at once, as a new one does. */
// TRLC-LINKS: REQ-SND-719, REQ-SND-721
export async function openAndPlay(s: Sound): Promise<void> {
  await openSound(s);
  await playWhenReady();
}
/** The source with the player's name and a module name of its own. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-727
function signed(source: string, s: { name: string; cls: SoundClass }): string {
  const author = identity.value.author || "me";
  return setDeclares(source, { name: s.name, author, helix_module: ownModule({ cls: s.cls, title: s.name }) });
}
/** Own sounds open as they are; others open as a copy, so the library stays as it was. The controls are set as they
 * were for the sound in the library. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-680, REQ-SND-727
export async function openSound(s: Sound, set: Record<string, number> = {}): Promise<void> {
  const [source, ui] = await Promise.all([sourceOf(s), panelOf(s)]);
  const { lang, presets } = s;
  if (s.origin === "mine")
    return open({ id: s.id, lang, ui, presets, source, saved: true, base: s.modified }, { ...s.values, ...set });
  const { title, cls, author } = s.info;
  const mine = signed(withoutMarkers(source), { name: freeName(`${title} copy`), cls });
  // The licence of the original stays, and so does the name of its maker.
  const credit: Record<string, string> = author
    ? { description: `${s.info.description} (after ${title} by ${author})`.trim() }
    : {};
  const id = freshId();
  await descend(id, s); // before the text can be kept or stored
  open({ id, lang, ui, presets, saved: false, source: setDeclares(mine, credit) }, set);
}
/** Closing took it off the screen: whoever did not press Save is told where it is now. */
// TRLC-LINKS: REQ-SND-721, REQ-SND-755
function isPutAway({ id, info: { title } }: Sound): void {
  const again = async () => {
    await closeDoc();
    const now = sounds.value.find((s) => s.id === id);
    if (now) await openSound(now);
  };
  notify(`${title} is in My sounds now.`, { action: { label: "Open again", run: () => void again().catch(fail) } });
}
/** Stores the document first, or leaves its text in the list. One that was only opened and never ran is not worth it. */
// TRLC-LINKS: REQ-SND-721
export async function closeDoc(): Promise<void> {
  if (info.value) await settled();
  if (doc.value && (doc.value.edited || !compiling.value)) await leave(doc.value);
  doc.value = compiled.value = null;
}
// TRLC-LINKS: REQ-SND-661, REQ-SND-721
async function leave(d: Doc): Promise<void> {
  if (isDeleted(d)) return leaveText(d, "its sound was deleted");
  if (d.saved) return;
  const s = await store();
  if (!doc.value?.saved) leaveText(doc.value ?? d, whyNot(s));
  else if (s) isPutAway(s); // (without one it was stored in the meantime)
}
// TRLC-LINKS: REQ-SND-661, REQ-SND-721
function leaveText(d: Doc, why: string): void {
  const left = leaveOpen(textOf(d, values.value));
  const action = { label: "Open again", run: () => void openDraft(left) };
  notify(`Closed without being stored, because ${why}.`, { tone: "bad", action });
}

/** Why the open text is not stored as a sound, or this sound of it is not. */
// TRLC-LINKS: REQ-SND-662, REQ-SND-721
function whyNot(s: Sound | null): string {
  if (s) return "the browser did not store it";
  return compiling.value ? "it has not been compiled yet" : "it does not compile";
}
/** It was stored once, and is in the collection no more. */
// TRLC-LINKS: REQ-SND-661
function isDeleted(d: Doc): boolean {
  return d.base !== undefined && !sounds.value.some((s) => s.id === d.id);
}
effect(() => {
  void sounds.value;
  const d = doc.peek();
  if (d && isDeleted(d)) untracked(unsaved);
});

// --- editing ---
const PAUSE = 220;
let timer: ReturnType<typeof setTimeout> | undefined;
/** The player typed. */
// TRLC-LINKS: REQ-SND-701
export function edit(change: Partial<Pick<Doc, "source" | "ui">>): void {
  if (!doc.value) return;
  doc.value = { ...doc.value, ...change, saved: false, edited: true };
  compiling.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => void check(), PAUSE);
}
/** Change the source from outside the editor. */
// TRLC-LINKS: REQ-SND-701
export function replaceSource(source: string): void {
  if (!doc.value) return;
  doc.value = { ...doc.value, source, saved: false, edited: true, load: ++loads };
  void check();
}
/** Whether the document with this id is open, with this text when one is given. */
// TRLC-LINKS: REQ-SND-660
export function isOpen(id: string, source = doc.value?.source): boolean {
  return doc.value?.id === id && doc.value.source === source;
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-702
async function check(): Promise<void> {
  const d = doc.value;
  if (!d) return;
  compiling.value = true;
  try {
    const done = d.lang === "c" ? checkC(d) : await checkFaust(d);
    if (!done) return; // a newer text is on its way
  } catch (e) {
    const l = e instanceof CompileError ? e.diagnostics : [errorOf(e)];
    if (!l.length) return;
    diagnostics.value = l;
  }
  compiling.value = false;
}
// TRLC-LINKS: REQ-SND-702, REQ-SND-704
function checkC(d: Doc): boolean {
  cInfo.value = infoFromC(d.source, d.ui);
  diagnostics.value = remarks(cInfo.value);
  return true;
}
// TRLC-LINKS: REQ-SND-696, REQ-SND-701
async function checkFaust(d: Doc): Promise<boolean> {
  const c = await compileFaust(d.source, `doc:${d.id}`);
  if (doc.value?.id !== d.id || doc.value.source !== d.source) return false;
  compiled.value = c;
  diagnostics.value = remarks(c.info);
  if (place.value === "create" || isHeard()) hear();
  return true;
}
// TRLC-LINKS: REQ-SND-702
function remarks(i: ModuleInfo): Diagnostic[] {
  return i.problems.map((message) => ({ severity: "warning", line: 0, col: 0, message }));
}

// --- hearing ---
/** The document as the engine takes it. */
// TRLC-LINKS: REQ-SND-701
export function docSlot(c: Compiled): SlotSpec {
  return { spec: c.spec, values: valuesOf(c.info, values.value), on: true };
}
/** Send the current state of the document to the engine. */
// TRLC-LINKS: REQ-SND-701
export function hear(): void {
  const c = compiled.value;
  if (c && doc.value) setSubject(subjectOf("doc", doc.value.id, c.info), [docSlot(c)]);
}
/** Is the player about the document? A text that is open while another page is shown leaves the player alone. */
// TRLC-LINKS: REQ-SND-696
function isHeard(): boolean {
  return subject.value !== null && subject.value.id === doc.value?.id;
}
// TRLC-LINKS: REQ-SND-696, REQ-SND-701, REQ-SND-719
export async function hearWhenReady(): Promise<void> {
  if (!compiled.value) await settled();
  if (!isHeard()) hear();
}
/** The controls are stored with the sound, too: a text whose controls were turned is not thrown away. */
// TRLC-LINKS: REQ-SND-661, REQ-SND-721
function unsaved(): void {
  const d = doc.value;
  if (d && (d.saved || !d.edited)) doc.value = { ...d, saved: false, edited: true };
}
/** One control, as it is now: the text may have moved it since. */
// TRLC-LINKS: REQ-SND-660, REQ-SND-705
function turn(label: string, v: number): void {
  values.value = { ...values.value, [label]: v };
  const i = compiled.value?.info.params.findIndex((p) => p.label === label) ?? -1;
  if (i >= 0) engine.send({ m: "param", side: 0, node: 0, i, v });
}
// TRLC-LINKS: REQ-SND-660, REQ-SND-705, REQ-SND-722
export function setValue(p: number, v: number): void {
  const i = info.value;
  if (!i) return;
  const { id } = doc.value!;
  const { label, def } = i.params[p];
  const from = values.value[label] ?? def;
  const put = (x: number) => {
    turn(label, x);
    unsaved();
  };
  if (hasB.value) side.value = 0; // (what is compared with stays as it was kept)
  if (from === v) return;
  if (isButton(i, p)) turn(label, v);
  else apply({ label: `Set ${label}`, key: `${id}:${label}`, from, to: v, put, is: () => isOpen(id) });
}
/** Pressing a button is not a step to undo. */
// TRLC-LINKS: REQ-SND-722
function isButton(i: ModuleInfo, p: number): boolean {
  return i.ui.pages.flatMap((g) => g.items).some((x) => x.p === p && x.widget === "button");
}
// TRLC-LINKS: REQ-SND-660, REQ-SND-705, REQ-SND-722
export function resetValues(): void {
  const { id } = doc.value!;
  const put = (v: Values) => {
    values.value = v;
    unsaved();
    if (isHeard()) hear();
  };
  apply({ label: "Put all knobs back to start", from: values.value, to: {}, put, is: () => isOpen(id) });
}

// --- storing ---
/** The picture of the sound, or none when it cannot be played here. */
// TRLC-LINKS: REQ-SND-717
function printOf(c: Compiled | null): string | null {
  try {
    return c && renderPrint(c.spec, phrase(DEFAULT_SOURCE[c.info.cls]));
  } catch {
    return null; // the engine reports it when the sound is played
  }
}
/** Until the text is compiled, so that what is stored with it belongs to it. */
// TRLC-LINKS: REQ-SND-721
function settled(): Promise<void> {
  return new Promise((done) => {
    const stop = compiling.subscribe((busy) => {
      if (busy) return;
      done();
      queueMicrotask(() => stop());
    });
  });
}
// TRLC-LINKS: REQ-SND-721
export async function save(): Promise<Sound | null> {
  await settled();
  const s = await store();
  if (!s) notify("Fix the errors first: a sound is stored when it compiles.", { tone: "bad" });
  return s;
}
/** The time of the last sound that this window gave to the store, which has perhaps not confirmed it. */
let given = 0;
/** All that a player can change in a sound, whatever the order of the controls. */
// TRLC-LINKS: REQ-SND-796
function madeOf(s: Pick<Sound, "source" | "ui" | "presets">, v: Values = {}): string {
  const set = Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([s.source, s.ui ?? null, s.presets, set]);
}
/** What is there comes from this window, or says the same: a page that was closed while it stored the sound does
 * not know whether it did. */
// TRLC-LINKS: REQ-SND-662, REQ-SND-796
function isKnown(there: Sound, d: Doc): boolean {
  const mine = { ...d, presets: fitPresets(d.presets, there.info.params) };
  return there.modified === given || madeOf(there, there.values) === madeOf(mine, values.value);
}
/** The document under another name, when its sound was changed in another window: neither replaces the other. */
// TRLC-LINKS: REQ-SND-796
function besideTheOther(d: Doc, i: ModuleInfo): [Doc, ModuleInfo] {
  const there = sounds.value.find((s) => s.id === d.id);
  if (!there || there.modified === d.base || isKnown(there, d)) return [d, i];
  const title = freeName(i.title);
  notify(`${i.title} was changed in another window. Yours is saved beside it, as ${title}.`);
  const source = signed(d.source, { name: title, cls: i.cls });
  const module = ownModule({ cls: i.cls, title });
  return [
    { ...d, id: freshId(), base: undefined, source, load: ++loads },
    { ...i, title, module },
  ];
}
/** A sound does not take the module name of another one. The name that it was stored with stays. */
// TRLC-LINKS: REQ-SND-675
function withOwnModule([d, i]: [Doc, ModuleInfo]): [Doc, ModuleInfo] {
  const before = sounds.value.find((s) => s.id === d.id)?.info.module;
  if (i.module === before || !isTaken(i.module, d.id)) return [d, i];
  const module = ownModule({ cls: i.cls, title: i.title, id: d.id });
  notify(`Another sound has the module name ${i.module}. This one is stored as ${module}.`);
  const source = setDeclares(d.source, { helix_module: module });
  return [
    { ...d, source, load: ++loads },
    { ...i, module },
  ];
}
/** What a build of the sound gave, if the text is still that of the build. */
// TRLC-LINKS: REQ-SND-661, REQ-SND-733
function builtOf({ id, source, ui }: Doc): Partial<Sound> {
  const s = sounds.value.find((x) => x.id === id && x.source === source && x.ui === ui);
  return s ? { measured: s.measured, file: s.file, experimental: s.experimental } : {};
}
/** The open text is saved when it is still the one that was stored. */
// TRLC-LINKS: REQ-SND-662
function isStored(s: Sound, was: Doc): void {
  if (doc.value?.id !== s.id) return;
  doc.value = { ...doc.value, base: s.modified, saved: doc.value === was && values.value === s.values };
}
/** Null when it does not compile. The document is saved when the browser has confirmed it, and nothing has changed since. */
// TRLC-LINKS: REQ-SND-662, REQ-SND-721
async function store(): Promise<Sound | null> {
  if (!doc.value || !info.value || broken.value) return null;
  const [d, i] = withOwnModule(besideTheOther(doc.value, info.value));
  const { id, lang, source, ui, presets } = d;
  void descend(id, doc.value.id).catch(fail);
  const s: Sound = {
    ...builtOf(d),
    id,
    origin: "mine",
    lang,
    source,
    ui,
    presets: fitPresets(presets, i.params),
    info: i,
    print: printOf(compiled.value),
    modified: Date.now(),
    values: values.value,
  };
  given = s.modified;
  forgetSettings(id);
  const stored = putSound(s);
  const renamed = d.load !== doc.value.load;
  const now = { ...d, saved: false };
  doc.value = now;
  if (renamed) void check(); // what is compiled had the names of before
  if (await stored) isStored(s, now);
  return s;
}

// --- the open text, as long as it is not stored ---
const KEEP = 300;
// TRLC-LINKS: REQ-SND-794
function textOf({ load: _, ...d }: Doc, v: Values): Text {
  return { ...d, values: v, title: titleOf(d.source) };
}
/** The open text with its control values; null when nothing is open. */
// TRLC-LINKS: REQ-SND-669, REQ-SND-794
export function openText(): Text | null {
  return doc.value && textOf(doc.value, values.value);
}
// TRLC-LINKS: REQ-SND-794
function keepText(): void {
  keepDraft(openText());
}
/** Another window may have taken its place in the storage while this one slept: it is written once more. */
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
function keepAtTheEnd(): void {
  keepDraft(openText(), true);
}
/** The text of the last visit, which the player has not chosen now. */
const leftOpen = signal<string | null>(null);
/** The page has begun with it, and nothing was done with it yet. */
export const goesOn = computed(() => !!doc.value && doc.value.source === leftOpen.value);
effect(() => {
  if (playing.value) leftOpen.value = null;
});
/** Goes on with the text of the last visit, and keeps from then on what is typed. */
// TRLC-LINKS: REQ-SND-794
export async function restoreDoc(): Promise<void> {
  const d = await findDrafts();
  if (d) {
    goOnWith(d);
    leftOpen.value = doc.value!.source;
  }
  let pause: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    void [doc.value, values.value];
    clearTimeout(pause);
    pause = setTimeout(keepText, KEEP);
  });
  addEventListener("pagehide", keepAtTheEnd);
}
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
function goOnWith(left: Draft): void {
  const { title: _, values: v, ...d } = textIn(left);
  open(d, v);
  if (isDeleted(doc.value!)) unsaved();
}
/** The text that is open now is stored or left first. */
// TRLC-LINKS: REQ-SND-795
export async function openDraft(d: Draft): Promise<void> {
  const now = await stillLeft(d);
  if (!now) return;
  await closeDoc();
  dropDraft(now);
  goOnWith({ ...now, edited: true });
}
