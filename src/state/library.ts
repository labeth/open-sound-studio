// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The collection: the shipped library, the player's own sounds, and sounds received as files.
import { computed, signal } from "@preact/signals";
import type { ModuleSpec } from "../audio/dsp.ts";
import type { Program } from "../audio/instance.ts";
import { messageOf } from "../lib/diagnostics.ts";
import { compileFaust, setLibraries } from "../lib/faust.ts";
import { specOf as moduleSpec } from "../lib/faustmodule.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import type { Measured, ModulePreset } from "../lib/ohx.ts";
import { fail, notify } from "./app.ts";
import { db } from "./db.ts";
import { didDelete } from "./undo.ts";

type Shape = Omit<Program, "code">;
interface Half {
  main: Shape;
  effect: Shape | null;
}
/** A whole-unit sound has two halves. */
type Halves = [Half] | [Half, Half];
export interface Sound {
  id: string;
  origin: "library" | "mine" | "shared";
  lang: "faust" | "c";
  info: ModuleInfo;
  print: string | null;
  presets: ModulePreset[];
  modified: number;
  source?: string;
  /** Control panel description of a C sound. */
  ui?: string | null;
  /** Library sounds: base name of their files, and the shape of their compiled programs. */
  slug?: string;
  shape?: Halves | null;
  /** Unit file: a path below library/, or the bytes of a received file. */
  ohx?: string | null;
  /** Digest of that file, as the unit forms its id. */
  unitId?: string;
  file?: Uint8Array;
  signer?: string | null;
  /** Its file was built without one of the checks. */
  experimental?: boolean;
  /** What it takes of a DSP, when it has been built. */
  measured?: Measured;
  /** Own sounds: the values of the controls when it was last saved. */
  values?: Record<string, number>;
}
export const sounds = signal<Sound[]>([]);
export const loading = signal<"loading" | "ready" | "failed">("loading");
export const loadError = signal("");
export const selectedId = signal<string | null>(null);
/** The details of the selected sound are open; on narrow screens they are a drawer. */
export const inspector = signal(false);
export const selected = computed(() => sounds.value.find((s) => s.id === selectedId.value) ?? null);
/** By the name that a preset file gives. Of two sounds with one name it is that of the library, for the name is its
 * own; a block that was made here says itself which one it means. */
export const byModule = computed(() => {
  const own = sounds.value.filter((s) => s.origin !== "library");
  const shipped = sounds.value.filter((s) => s.origin === "library");
  return new Map([...own.toReversed(), ...shipped].map((s) => [s.info.module || s.id, s] as const));
});

/** One entry of library/index.json, made by tools/build-index.mjs. */
export type IndexEntry = Required<Pick<Sound, "slug" | "lang" | "info" | "shape" | "print" | "presets" | "ohx">> & {
  unitId?: string;
  measured?: Measured;
  experimental?: boolean;
};
// TRLC-LINKS: REQ-SND-718
async function fetchLibrary(path: string, what: string): Promise<Response> {
  const r = await fetch(`library/${path}`);
  if (!r.ok) throw new Error(`${what} (${r.status}).`);
  return r;
}
/** The player's own sounds, read before the page is shown. */
// TRLC-LINKS: REQ-SND-721
export async function loadOwn(): Promise<void> {
  sounds.value = await db.all<Sound>("sounds");
}
// TRLC-LINKS: REQ-SND-718, REQ-SND-721
export async function loadLibrary(): Promise<void> {
  loading.value = "loading";
  try {
    const ix = (await (await fetchLibrary("index.json", "The sound library could not be loaded")).json()) as {
      libs: string[];
      sounds: IndexEntry[];
    };
    setLibraries(ix.libs);
    libraryFiles = new Set(ix.libs);
    sounds.value = [
      ...sounds.value.filter((s) => s.origin !== "library"),
      ...ix.sounds.map((e): Sound => ({ ...e, id: `lib:${e.slug}`, origin: "library", modified: 0 })),
    ];
    loading.value = "ready";
  } catch (e) {
    setLibraries([]); // programs that need none of the shared files still work
    loadError.value = messageOf(e);
    loading.value = "failed";
  }
}
let libraryFiles: ReadonlySet<string> = new Set();
/** The names of the shared files; none before the library has been read. */
// TRLC-LINKS: REQ-SND-991
export function sharedNames(): ReadonlySet<string> {
  return libraryFiles;
}
/** A shared file of the library, which sounds import by name; null for a name it does not have. */
// TRLC-LINKS: REQ-SND-726
export async function sharedFile(name: string): Promise<string | null> {
  return libraryFiles.has(name)
    ? (await fetchLibrary(`lib/${name}`, `${name} is missing from the library`)).text()
    : null;
}
/** The parts that the sounds of the library lend to others. */
// TRLC-LINKS: REQ-SND-981
export async function shelfFile(name: string): Promise<string> {
  return (await fetchLibrary(name, "The shelf could not be loaded")).text();
}
const EXT = { c: "c", faust: "dsp" } as const;
// TRLC-LINKS: REQ-SND-727
export async function sourceOf(s: Sound): Promise<string> {
  if (s.source !== undefined) return s.source;
  if (!s.slug) throw new Error("This sound was shared without its source.");
  return (
    await fetchLibrary(`s/${s.slug}.${EXT[s.lang]}`, "The source of this sound is missing from the library")
  ).text();
}
// TRLC-LINKS: REQ-SND-727
export async function panelOf(s: Sound): Promise<string | null> {
  if (s.ui !== undefined || !s.slug || s.lang !== "c") return s.ui ?? null;
  return (
    await fetchLibrary(`s/${s.slug}.ui.json`, "The control panel of this sound is missing from the library")
  ).text();
}

// --- programs for the preview ---
const specs = new Map<string, Promise<ModuleSpec>>();
/** Of a sound for which the library brings no program, and the page has no compiler. */
const UNIT_ONLY = "The studio cannot play this sound yet. You hear it on the unit.";
const NOTES_ONLY =
  "This sound makes notes and no sound of its own. Add it to a preset, and choose there what its notes play.";
/** Does the page have its program? An own sound in C has none, as the page has no compiler for it. */
// TRLC-LINKS: REQ-SND-719, REQ-SND-783
function hasProgram(s: Sound): boolean {
  return s.lang !== "c" || !!s.shape;
}
/** Why it cannot be played by itself, if that is so. */
// TRLC-LINKS: REQ-SND-719, REQ-SND-788
export function whyNot(s: Sound): string | undefined {
  if (!hasProgram(s)) return UNIT_ONLY;
  return s.info.cls === "midi" ? NOTES_ONLY : undefined;
}
// TRLC-LINKS: REQ-SND-719, REQ-SND-783
export function playable(s: Sound): boolean {
  return !whyNot(s);
}
/** The compiled program of a sound: from the library, or compiled here. */
// TRLC-LINKS: REQ-SND-719
export function specOf(s: Sound): Promise<ModuleSpec> {
  const key = `${s.id}@${s.modified}`;
  const made = specs.get(key) ?? makeSpec(s, key);
  specs.set(key, made);
  made.catch(() => specs.delete(key));
  return made;
}
// TRLC-LINKS: REQ-SND-719
async function makeSpec(s: Sound, key: string): Promise<ModuleSpec> {
  if (!hasProgram(s)) throw new Error(UNIT_ONLY);
  if (!s.shape) return (await compileFaust(await sourceOf(s), key)).spec;
  const [a, b] = await Promise.all(s.shape.map((h, n) => halfOf(s, h, n)));
  return moduleSpec(s.info, { key, ...a, second: b ? moduleSpec(s.info, { key, ...b, second: null }) : null });
}
// TRLC-LINKS: REQ-SND-719
async function halfOf(s: Sound, { main, effect }: Half, n: number): Promise<{ main: Program; effect: Program | null }> {
  const get = async (shape: Shape, what: string): Promise<Program> => {
    const r = await fetchLibrary(
      `s/${s.slug}.${n}.${what}.wasm`,
      "The preview of this sound is missing from the library",
    );
    return { ...shape, code: await WebAssembly.compile(await r.arrayBuffer()) };
  };
  const [m, e] = await Promise.all([get(main, "main"), effect && get(effect, "effect")]);
  return { main: m, effect: e };
}
/** Values for the engine, in the order of the parameters. */
// TRLC-LINKS: REQ-SND-704
export function valuesOf(i: ModuleInfo, v: Record<string, number> = {}): number[] {
  return i.params.map((p) => v[p.label] ?? p.def);
}

// --- own sounds ---
/** Another window stored this sound, or removed it. */
// TRLC-LINKS: REQ-SND-796
export function takeSound(id: string, s: Sound | undefined): void {
  const others = sounds.value.filter((x) => x.id !== id);
  sounds.value = s ? [s, ...others] : others;
}
/** Gives back whether the browser has stored it. */
// TRLC-LINKS: REQ-SND-662, REQ-SND-721
export async function putSound(s: Sound): Promise<boolean> {
  sounds.value = [s, ...sounds.value.filter((x) => x.id !== s.id)];
  try {
    await db.put("sounds", s.id, s);
    return true;
  } catch (e) {
    fail(e, "The sound could not be stored.");
    return false;
  }
}
// TRLC-LINKS: REQ-SND-721
function dropSound(s: Sound): void {
  sounds.value = sounds.value.filter((x) => x.id !== s.id);
  if (selectedId.value === s.id) selectedId.value = null;
  void db.del("sounds", s.id).catch(fail);
}
// TRLC-LINKS: REQ-SND-664, REQ-SND-721, REQ-SND-722
export function removeSound(s: Sound): void {
  dropSound(s);
  const now = () => sounds.value.find((x) => x.id === s.id);
  const action = didDelete(s.info.title, {
    put: () => void putSound(s),
    drop: () => dropSound(s),
    there: () => !!now(),
    same: () => now()?.modified === s.modified,
  });
  notify(`Deleted ${s.info.title}`, { action });
}
