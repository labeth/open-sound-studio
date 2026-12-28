// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The open program as a picture: which definition is shown, and what the player has chosen in it. The text is
// the only thing that is kept; the picture is made from it anew after every change.
import { computed, effect, signal, untracked } from "@preact/signals";
import { addFiles, fileOf, type SourceFile, withFile } from "../lib/bundle.ts";
import { recall, remember } from "../state/app.ts";
import { doc, info, isOpen, replaceSource } from "../state/doc.ts";
import { loading } from "../state/library.ts";
import { apply } from "../state/undo.ts";
import { readAuthors } from "./author.ts";
import { type Change, changed, shifted } from "./edit.ts";
import { groupIn, isGroup } from "./groups.ts";
import { SyntaxFault } from "./lexer.ts";
import { parse } from "./parse.ts";
import { allDefinitions } from "./probe.ts";
import { withLibraries } from "./standard.ts";
import { type Definition, definitionsOf, type Place, type Program } from "./tree.ts";

/** What of the open sound is shown; the player's choice stays. */
export type Shows = "picture" | "both" | "code";
const SHOWS: readonly Shows[] = ["picture", "both", "code"];
export const shows = signal<Shows>(SHOWS.find((s) => s === recall("shows")) ?? "picture");
effect(() => remember("shows", shows.value));
/** On a narrow screen there is room for one of these. */
export type Pane = "picture" | "sound" | "code";
export const pane = signal<Pane>("picture");
/** Beside the picture: what is said of the chosen thing, the controls, or the screen of the unit. */
export type Told = "explain" | "panel" | "screen";
export const told = signal<Told>("explain");
const small = matchMedia("(max-width: 900px)");
export const narrow = signal(small.matches);
small.addEventListener("change", (e) => (narrow.value = e.matches));
export const isFaust = computed(() => doc.value?.lang === "faust");
/** Only a program in Faust has a picture. */
export const picturing = computed(
  () => isFaust.value && (narrow.value ? pane.value === "picture" : shows.value !== "code"),
);

// --- the text and its tree ---
export const text = computed(() => (isFaust.value ? fileOf(doc.value!.source, "") : null));
/** The last text that could be read; the picture stays while a word is half written. */
export const program = signal<Program | null>(null);
export const unread = signal<SyntaxFault | null>(null);
// TRLC-LINKS: REQ-SND-966
function read(t: string): void {
  try {
    program.value = parse(t);
    unread.value = null;
  } catch (e) {
    if (!(e instanceof SyntaxFault)) throw e;
    unread.value = e;
  }
}
effect(() => {
  const t = text.value;
  if (t === null) program.value = unread.value = null;
  else read(t);
});
effect(() => {
  const p = program.value;
  if (p && loading.value !== "loading") untracked(() => readAuthors(p));
});

// --- what is shown ---
/** The width that there is for the picture. */
export const room = signal(Number.POSITIVE_INFINITY);
/** Whether many wires side by side are drawn one by one. */
export const spread = signal(false);
/** From the whole sound to the definition that is open, by name. */
export const trail = signal<string[]>(["process"]);
export const definitions = computed((): Definition[] => (program.value ? allDefinitions(program.value) : []));
// TRLC-LINKS: REQ-SND-966
export function isIn(a: Place, b: Place): boolean {
  return a.from >= b.from && a.to <= b.to;
}
/** A name means the definition that stands nearest to where it is used: in the one that is open, if it is there. */
// TRLC-LINKS: REQ-SND-966
export function definitionOf(name: string, near: Definition | null): Definition | null {
  if (isGroup(name)) return near && groupIn(near, name);
  const others = definitions.value.filter((d) => d.name === name && d !== near);
  // a name that stands only for the open definition is one that uses itself
  const [first = near] = near ? [...others.filter((d) => isIn(d, near)), ...others] : others;
  return first;
}
/** The definitions from the whole sound to the one that is open. */
export const opened = computed((): Definition[] => {
  const out: Definition[] = [];
  for (const name of trail.value) {
    const d = definitionOf(name, out.at(-1) ?? null);
    if (d) out.push(d);
  }
  return out;
});
export const shown = computed(() => opened.value.at(-1) ?? null);
export const isWhole = computed(() => trail.value.length === 1);
/** What all keys of an instrument go through together, which belongs to the picture of the whole. */
export const behindKeys = computed((): Definition | null => {
  const own = program.value ? definitionsOf(program.value.body) : [];
  return (info.value?.voices && own.find((d) => d.name === "effect")) || null;
});
/** The definitions whose rows are in the picture. */
export const drawnNow = computed((): Definition[] =>
  [shown.value, isWhole.value ? behindKeys.value : null].filter((d) => d !== null),
);

// --- what is chosen ---
export type Chosen = { t: "part"; at: Place } | { t: "wire"; id: string } | { t: "in" | "keys" };
/** Null for the whole sound. */
export const chosen = signal<Chosen | null>(null);
/** What is pressed in the picture is told of beside it. */
// TRLC-LINKS: REQ-SND-968
export function look(c: Chosen | null): void {
  told.value = "explain";
  chosen.value = c;
}
// TRLC-LINKS: REQ-SND-966
export function open(name: string): void {
  trail.value = [...trail.value, name];
  spread.value = false;
  chosen.value = null;
}
// TRLC-LINKS: REQ-SND-966
export function backTo(n: number): void {
  trail.value = trail.value.slice(0, n + 1);
  spread.value = false;
  chosen.value = null;
}
/** A part that an undo has taken away cannot stay open. */
effect(() => {
  const isThere = (name: string, i: number) =>
    isGroup(name) ? !!definitionOf(name, opened.value[i - 1]) : definitions.value.some((d) => d.name === name);
  const gone = trail.value.findIndex((name, i) => i > 0 && !isThere(name, i));
  if (program.value && gone > 0) untracked(() => backTo(gone - 1));
});
/** Another sound is shown from its beginning. */
let whose = "";
effect(() => {
  const { id } = doc.value ?? { id: "" };
  if (id === whose) return;
  whose = id;
  trail.value = ["process"];
  spread.value = false;
  chosen.value = null;
});

// --- changes ---
/** The changes with the libraries that they need. */
const whole = (list: Change[]) => (program.value ? withLibraries(program.value, list) : list);
/** The source with the changed text of its program. */
// TRLC-LINKS: REQ-SND-966
export function sourceWith(list: Change[], files: SourceFile[] = []): string {
  return addFiles(withFile(doc.value!.source, "", changed(text.value!, whole(list))), files);
}
/** Writes a change that was made in the picture into the text, as one step to undo. */
// TRLC-LINKS: REQ-SND-966
export function write(
  label: string,
  list: Change[],
  { key, files }: { key?: string; files?: SourceFile[] } = {},
): void {
  const { id, source: from } = doc.value!;
  const to = sourceWith(list, files);
  const c = chosen.value;
  if (c?.t === "part") chosen.value = { t: "part", at: shifted(c.at, whole(list)) };
  apply({ label, key, from, to, put: replaceSource, is: (s) => isOpen(id, s) });
}
