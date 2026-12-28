// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The text that is open in Create, before it is stored as a sound. Each window of the studio keeps its own, in
// the storage that is written at once: closing the window in the middle of a word loses nothing. What a window
// left behind that is gone is offered in Create.
import { signal } from "@preact/signals";
import { notify } from "./app.ts";
import type { Doc, Values } from "./doc.ts";
import { did } from "./undo.ts";

export type Text = Omit<Doc, "load"> & { title: string; values: Values };
export interface Draft extends Text {
  /** Its place in the storage. */
  key: string;
  at: number;
  /** The player closed it: it is offered, and does not open by itself. */
  closed?: true;
}
const PLACE = "draft:";
const RELOAD_MS = 1000;
/** The texts of windows that are gone, the newest first. */
export const drafts = signal<Draft[]>([]);
let mine = "";
/** What was kept last, and when it was changed. */
let last = "";
let changed = 0;
/** A page that did not come over a safe connection has none, and cannot know which windows are open. */
const locks = navigator.locks as LockManager | undefined;

// TRLC-LINKS: REQ-SND-794
function read(key: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key)!) as Omit<Draft, "key"> | null;
    return d && { ...d, key };
  } catch {
    return null;
  }
}
/** What the storage gives, or `none` if the browser refuses it: the studio works without it. */
// TRLC-LINKS: REQ-SND-668
function ask<T>(f: () => T, none: T): T {
  try {
    return f();
  } catch {
    return none;
  }
}
// TRLC-LINKS: REQ-SND-668
function forget(key: string): void {
  ask(() => localStorage.removeItem(key), undefined);
}
/** Whether the browser keeps the text that is open, as far as it was asked. */
export const textIsKept = signal(true);
/** Tells the first time that the browser refuses, not after each word. */
// TRLC-LINKS: REQ-SND-794
function write(key: string, d: Text, at = Date.now()): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ...d, at }));
    textIsKept.value = true;
  } catch {
    if (textIsKept.peek()) notify("The browser cannot keep the text that is open. Save it as a file.", { tone: "bad" });
    textIsKept.value = false;
  }
}
// TRLC-LINKS: REQ-SND-794
function names(): string[] {
  return ask(() => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!), []);
}
/** Holds the name of this window until it is closed; false if another window has it, as a copy of a tab does. */
// TRLC-LINKS: REQ-SND-795
function hold(name: string): Promise<boolean> {
  return new Promise((done) => {
    const wait = { signal: AbortSignal.timeout(RELOAD_MS) };
    const held = () => {
      done(true);
      return new Promise(() => {});
    };
    if (locks) locks.request(name, wait, held).catch(() => done(false));
    else done(true);
  });
}
/** The window keeps its name when it is loaded again. */
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
async function nameOfWindow(): Promise<string> {
  const old = ask(() => sessionStorage.getItem("window"), null);
  if (old && (await hold(old))) return old;
  const name = PLACE + crypto.randomUUID();
  ask(() => sessionStorage.setItem("window", name), undefined);
  void hold(name);
  return name;
}
/** The places of the windows that are open. */
// TRLC-LINKS: REQ-SND-795
async function openWindows(): Promise<Set<string | undefined>> {
  const held = (await locks?.query())?.held ?? [];
  return new Set([mine, ...held.map((l) => l.name)]);
}
/** What the windows left that are not open any more. */
// TRLC-LINKS: REQ-SND-795
async function left(): Promise<Draft[]> {
  const open = await openWindows();
  return names()
    .filter((k) => k.startsWith(PLACE) && !open.has(k))
    .flatMap((k) => read(k) ?? [])
    .sort((a, b) => b.at - a.at);
}
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
export function textIn({ key: _, at: __, closed: ___, ...d }: Draft): Text {
  return d;
}
/** The old one goes when the new one is there. */
// TRLC-LINKS: REQ-SND-795
function move(from: string, to: string): void {
  localStorage.setItem(to, localStorage.getItem(from)!);
  localStorage.removeItem(from);
}
/** The text to go on with: that of this window, or the last one of a window that is gone. */
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
export async function findDrafts(): Promise<Draft | null> {
  mine = await nameOfWindow();
  const own = read(mine);
  const others = await left();
  const now = own ?? others.find((d) => !d.closed) ?? null;
  const rest = others.filter((d) => d !== now);
  for (const d of rest.filter((x) => x.saved)) forget(d.key);
  drafts.value = rest.filter((d) => !d.saved);
  if (now) [last, changed] = [JSON.stringify(textIn(now)), now.at];
  if (now && !own) ask(() => move(now.key, mine), undefined);
  return now;
}
/** The open text of this window; null when nothing is open. Its time is that of its last change. */
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
export function keepDraft(d: Text | null, always = false): void {
  const now = JSON.stringify(d);
  if (now === last && textIsKept.peek() && !always) return;
  if (now !== last) changed = Date.now();
  last = now;
  if (d) write(mine, d, changed);
  else forget(mine);
}
/** A text that is closed and cannot be stored as a sound stays in the list. */
// TRLC-LINKS: REQ-SND-795
export function leaveDraft(d: Text): Draft {
  const key = PLACE + crypto.randomUUID();
  const kept: Draft = { ...d, key, at: Date.now(), closed: true };
  put(kept);
  return kept;
}
/** The open text is closed: it takes its room in the storage along, so that it finds one when that is full. */
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
export function leaveOpen(d: Text): Draft {
  forget(mine);
  return leaveDraft(d);
}
/** Is it there after the next start? */
// TRLC-LINKS: REQ-SND-670, REQ-SND-794
export function isKept(d: Draft): boolean {
  return read(d.key) !== null;
}
const RESERVE = 500_000; // characters
/** Whether the open text still finds a place in the storage. */
// TRLC-LINKS: REQ-SND-670, REQ-SND-794
export function hasRoom(): boolean {
  const key = `${PLACE}room`;
  const fits = ask(() => {
    localStorage.setItem(key, " ".repeat(RESERVE));
    return true;
  }, false);
  forget(key);
  return fits;
}
/** The text as it is now. A window that slept when this one started may be open again, and has it then: null. */
// TRLC-LINKS: REQ-SND-795
export async function stillLeft(d: Draft): Promise<Draft | null> {
  const open = await openWindows();
  if (!open.has(d.key)) return read(d.key) ?? d;
  drafts.value = drafts.value.filter((x) => x.key !== d.key);
  notify(`${d.title} is open in another window.`);
  return null;
}
/** What is not stored as a sound outside this window: also what other windows have open now. */
// TRLC-LINKS: REQ-SND-669
export function textsBeside(): Draft[] {
  const kept = names()
    .filter((k) => k.startsWith(PLACE) && k !== mine)
    .flatMap((k) => read(k) ?? []);
  const only = drafts.value.filter((d) => !kept.some((k) => k.key === d.key));
  return [...kept.filter((d) => !d.saved), ...only];
}
// TRLC-LINKS: REQ-SND-795
function put(d: Draft): void {
  write(d.key, d);
  drafts.value = [d, ...drafts.value];
}
// TRLC-LINKS: REQ-SND-795
export function dropDraft(d: Draft): void {
  forget(d.key);
  drafts.value = drafts.value.filter((x) => x.key !== d.key);
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-795
export async function removeDraft(listed: Draft): Promise<void> {
  const d = await stillLeft(listed);
  if (!d) return;
  dropDraft(d);
  did({ label: `Delete the text of ${d.title}`, undo: () => put(d), redo: () => dropDraft(d) });
}
