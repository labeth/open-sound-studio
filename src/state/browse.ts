// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Finding a sound: shelves, kinds, tags, words, order, favourites.
import { computed, signal } from "@preact/signals";
import { CLASSES, type SoundClass } from "../lib/ohx.ts";
import { READY, type Ready } from "../lib/ready.ts";
import { type Findable, search } from "../lib/search.ts";
import { fail, recall, remember } from "./app.ts";
import { byModule, type Sound, sounds } from "./library.ts";
import { thereOf } from "./placed.ts";
import { did } from "./undo.ts";

const SHELVES = {
  all: () => true,
  favourites: (s: Sound) => favourites.value.has(s.id),
  mine: (s: Sound) => s.origin === "mine",
  shared: (s: Sound) => s.origin === "shared",
  unit: (s: Sound) => thereOf(s.id) !== undefined,
};
export type Shelf = keyof typeof SHELVES;
export type Order = "name" | "class" | "recent";
export const query = signal("");
/** The search field takes the focus as soon as it is there. */
export const wantsSearch = signal(false);
export const cls = signal<SoundClass | null>(null);
export const tag = signal<string | null>(null);
export const shelf = signal<Shelf>("all");
export const order = signal<Order>("class");

// --- favourites ---
// TRLC-LINKS: REQ-SND-720
function stored(): string[] {
  try {
    return JSON.parse(recall("favourites") ?? "[]") as string[];
  } catch (e) {
    fail(e, "The favourites could not be read.");
    return [];
  }
}
export const favourites = signal<ReadonlySet<string>>(new Set(stored()));
// Another window changed them.
addEventListener("storage", ({ key }) => {
  if (key === "favourites") favourites.value = new Set(stored());
});
// TRLC-LINKS: REQ-SND-720
function keep(f: ReadonlySet<string>): void {
  favourites.value = f;
  remember("favourites", JSON.stringify([...f]));
}
// TRLC-LINKS: REQ-SND-670
export function addFavourites(ids: string[]): void {
  keep(new Set([...favourites.value, ...ids]));
}
// TRLC-LINKS: REQ-SND-720, REQ-SND-722
export function toggleFavourite(s: Sound): void {
  const flip = () => {
    const f = new Set(favourites.value);
    if (!f.delete(s.id)) f.add(s.id);
    keep(f);
  };
  flip();
  did({ label: `Favourite ${s.info.title}`, undo: flip, redo: flip });
}

// --- filters ---
// TRLC-LINKS: REQ-SND-684, REQ-SND-718
function findable({ info }: Sound): Findable {
  const { title, cls: kind, tags, description, author } = info;
  return { text: [title, kind, ...tags, description, author].join(" ").toLowerCase(), tags };
}
// TRLC-LINKS: REQ-SND-684, REQ-SND-718
export function withWords(l: Sound[], words: string): Sound[] {
  return search(l, words, findable);
}
// TRLC-LINKS: REQ-SND-684, REQ-SND-777
function findableReady({ name, about, part, chain }: Ready): Findable {
  const its = chain.flatMap(([m]) => byModule.value.get(`org.openhelix.${m}`)?.info ?? []);
  const tags = its.flatMap((i) => i.tags);
  return { text: [name, about, part, ...its.map((i) => i.title), ...tags].join(" ").toLowerCase(), tags };
}
/** Everything but the kind, so that the list of kinds can count. */
export const pool = computed(() =>
  withWords(
    sounds.value.filter((s) => SHELVES[shelf.value](s) && (!tag.value || s.info.tags.includes(tag.value))),
    query.value,
  ),
);
/** Ready presets by their own words and those of their sounds, among all sounds only. */
export const readyFound = computed(() => {
  if (!query.value.trim() || shelf.value !== "all" || tag.value || cls.value) return [];
  return search(READY, query.value, findableReady);
});
const ofKind = computed(() => pool.value.filter((s) => !cls.value || s.info.cls === cls.value));
// TRLC-LINKS: REQ-SND-718
function count<K>(keys: K[]): Map<K, number> {
  const m = new Map<K, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}
export const kinds = computed(() => count(pool.value.map((s) => s.info.cls)));
const TAGS = 14;
export const tags = computed(() =>
  [...count(ofKind.value.flatMap((s) => s.info.tags))]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TAGS)
    .map((x) => x[0]),
);
// TRLC-LINKS: REQ-SND-718
export function onShelf(k: Shelf): number {
  return sounds.value.filter(SHELVES[k]).length;
}

// TRLC-LINKS: REQ-SND-718
function byName(a: Sound, b: Sound): number {
  return a.info.title.localeCompare(b.info.title);
}
const ORDERS: Record<Order, (a: Sound, b: Sound) => number> = {
  name: byName,
  class: (a, b) => CLASSES.indexOf(a.info.cls) - CLASSES.indexOf(b.info.cls) || byName(a, b),
  recent: (a, b) => b.modified - a.modified || byName(a, b),
};
// TRLC-LINKS: REQ-SND-718
export function sorted(l: Sound[], by: Order): Sound[] {
  return [...l].sort(ORDERS[by]);
}
/** Sounds with these words in their name come before those that only have them in a tag or a text. */
// TRLC-LINKS: REQ-SND-742
export function namedFirst(l: Sound[], words: string): Sound[] {
  const w = words.trim().toLowerCase();
  const named = (s: Sound) => (s.info.title.toLowerCase().includes(w) ? 0 : 1);
  return l.toSorted((a, b) => named(a) - named(b));
}
export const shown = computed(() => sorted(ofKind.value, order.value));
// TRLC-LINKS: REQ-SND-718
export function filtered(): boolean {
  return [query.value, tag.value, cls.value].some(Boolean);
}
// TRLC-LINKS: REQ-SND-718
export function clearFilters(): void {
  query.value = "";
  tag.value = cls.value = null;
}
