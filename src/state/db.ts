// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Small key-value stores in IndexedDB. Something is stored when the browser has ended the transaction, not
// before. If the browser refuses, the page still works, and `trouble` says so for as long as it lasts.
import { computed, signal } from "@preact/signals";
import { askToKeep } from "./keepstore.ts";

const STORES = ["kv", "sounds", "presets", "data", "builds"] as const;
type Store = (typeof STORES)[number];
const VERSION = 1;
/** Why the user's work is not stored. The browser gives no store, another window holds an older one, a newer
 * version of the studio has it, the browser has closed it, or it is full. */
export type Trouble = "refused" | "blocked" | "newer" | "closed" | "full";
const refusal = signal<Trouble | null>(null);
interface Entry {
  store: Store;
  key: string;
  value: unknown;
}
const nameOf = (store: Store, key: string) => `${store}/${key}`;
/** The user's work that is only in this window. */
export const unstored = signal<ReadonlyMap<string, Entry>>(new Map());
export const trouble = computed<Trouble | null>(() => refusal.value ?? (unstored.value.size ? "full" : null));

/** The browser's request as a promise. */
// TRLC-LINKS: REQ-SND-721
function settled<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error("The browser could not read its store."));
  });
}
/** The end of a transaction: only then is what it wrote there. A full store is known only now. */
// TRLC-LINKS: REQ-SND-662
function ended(t: IDBTransaction, act: () => void): Promise<void> {
  return new Promise((ok, no) => {
    t.oncomplete = () => ok();
    t.onabort = () => no(t.error ?? new Error("The browser could not store this."));
    act();
  });
}
/** Nothing more is stored from this window: with half of the work here and half there, both would be lost. */
// TRLC-LINKS: REQ-SND-663, REQ-SND-667
function giveUp(why: Trouble): null {
  refusal.value = why;
  opened = Promise.resolve(null);
  return null;
}
// TRLC-LINKS: REQ-SND-667
function addMissing(d: IDBDatabase): void {
  for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
}
/** A window that is held up by another one does not wait for it. */
// TRLC-LINKS: REQ-SND-667
function openedOrBlocked(r: IDBOpenDBRequest): Promise<IDBDatabase | null> {
  return new Promise((ok, no) => {
    r.onupgradeneeded = () => addMissing(r.result);
    r.onblocked = () => {
      ok(giveUp("blocked"));
      r.onsuccess = () => r.result.close();
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
// TRLC-LINKS: REQ-SND-663, REQ-SND-667, REQ-SND-721
async function connect(): Promise<IDBDatabase | null> {
  try {
    const d = await openedOrBlocked(indexedDB.open("sound-studio", VERSION));
    if (!d) return null;
    d.onversionchange = () => {
      d.close();
      giveUp("newer");
    };
    d.onclose = () => void giveUp("closed");
    return d;
  } catch (e) {
    return giveUp(e instanceof DOMException && e.name === "VersionError" ? "newer" : "refused");
  }
}
let opened: Promise<IDBDatabase | null> | null = null;
// TRLC-LINKS: REQ-SND-721
async function store(s: Store, mode: IDBTransactionMode): Promise<IDBObjectStore | null> {
  const d = await (opened ??= connect());
  return d?.transaction(s, mode).objectStore(s) ?? null;
}
/** The page has said it already: `fail` tells it no more. */
// TRLC-LINKS: REQ-SND-663
function told(): DOMException {
  return new DOMException("The browser keeps nothing.", "AbortError");
}
/** Writes at once: closing the page a moment later does not take it back. */
// TRLC-LINKS: REQ-SND-662, REQ-SND-721, REQ-SND-794
async function write(s: Store, change: (o: IDBObjectStore) => IDBRequest): Promise<void> {
  const o = await store(s, "readwrite");
  if (!o) throw told();
  await ended(o.transaction, () => {
    change(o);
    o.transaction.commit();
  });
}
// TRLC-LINKS: REQ-SND-662
function writeEntry({ store: s, key, value }: Entry): Promise<void> {
  return write(s, (o) => o.put(value, key));
}
/** What this window wants to have stored last, by its name, while it is being written or waits for room. */
const newest = new Map<string, Entry>();
/** Nothing newer was given to the store under this name, and it was not deleted. */
// TRLC-LINKS: REQ-SND-662
function isNewest(e: Entry): boolean {
  return newest.get(nameOf(e.store, e.key)) === e;
}
/** Old builds can be made again, so they go before the user's work does. */
// TRLC-LINKS: REQ-SND-663
async function writeWithRoom(e: Entry): Promise<void> {
  try {
    await writeEntry(e);
  } catch (why) {
    if (!isWork(e) || !(why instanceof DOMException && why.name === "QuotaExceededError")) throw why;
    await db.clear("builds");
    if (isNewest(e)) await writeEntry(e);
  }
}
/** What the user has made, and not what the studio can make again. */
// TRLC-LINKS: REQ-SND-663
function isWork({ store: s, key }: Entry): boolean {
  return s !== "builds" && key !== "trial-unit";
}
// TRLC-LINKS: REQ-SND-663
function mark(name: string, e: Entry | null): void {
  if (!e && !unstored.value.has(name)) return;
  const m = new Map(unstored.value);
  if (e) m.set(name, e);
  else m.delete(name);
  unstored.value = m;
}
/** Tries again to store what the browser did not take. What was changed or deleted meanwhile is not taken back. */
// TRLC-LINKS: REQ-SND-663
export async function storeAgain(): Promise<void> {
  for (const e of [...unstored.value.values()]) if (isNewest(e)) await db.put(e.store, e.key, e.value).catch(() => {});
}
type Change = { store: Store; key: string };
/** The windows of the studio tell each other what they stored. */
const windows = new BroadcastChannel("sound-studio");
export const db = {
  /** Calls `take` with what another window stored in one of the lists; nothing when it was removed. Without
   * the store it is not known which, and what waits here for room is newer. */
  // TRLC-LINKS: REQ-SND-796
  watch<T>(s: Store, take: (key: string, v: T | undefined) => void): void {
    windows.addEventListener("message", ({ data: { store, key } }: MessageEvent<Change>) => {
      if (store !== s) return;
      const change = (v: T | undefined) => refusal.value || unstored.value.has(nameOf(s, key)) || take(key, v);
      void db.get<T>(s, key).then(change, () => {});
    });
  },
  // TRLC-LINKS: REQ-SND-721
  async get<T>(s: Store, k: string): Promise<T | undefined> {
    const o = await store(s, "readonly");
    return o ? settled(o.get(k) as IDBRequest<T | undefined>) : undefined;
  },
  // TRLC-LINKS: REQ-SND-721
  async all<T>(s: Store): Promise<T[]> {
    const o = await store(s, "readonly");
    return o ? settled(o.getAll() as IDBRequest<T[]>) : [];
  },
  // TRLC-LINKS: REQ-SND-672
  async entries(s: Store): Promise<[string, unknown][]> {
    const o = await store(s, "readonly");
    if (!o) return [];
    const [keys, values] = await Promise.all([settled(o.getAllKeys()), settled(o.getAll())]);
    return keys.map((k, i) => [String(k), values[i]]);
  },
  /** Done when it is stored. Work that is not stored is kept in `unstored`; the first time, the error says why. */
  // TRLC-LINKS: REQ-SND-662, REQ-SND-663, REQ-SND-721
  async put(s: Store, k: string, v: unknown): Promise<void> {
    const e: Entry = { store: s, key: k, value: v };
    const name = nameOf(s, k);
    const again = unstored.value.has(name);
    newest.set(name, e);
    try {
      await writeWithRoom(e);
    } catch (why) {
      if (isWork(e) && isNewest(e)) mark(name, e);
      throw again ? told() : why;
    }
    if (isNewest(e)) mark(name, null);
    windows.postMessage({ store: s, key: k } satisfies Change);
    if (isWork(e)) askToKeep();
  },
  // TRLC-LINKS: REQ-SND-721
  async del(s: Store, k: string): Promise<void> {
    newest.delete(nameOf(s, k));
    mark(nameOf(s, k), null);
    await write(s, (o) => o.delete(k));
    windows.postMessage({ store: s, key: k } satisfies Change);
  },
  // TRLC-LINKS: REQ-SND-663
  clear(s: Store): Promise<void> {
    return write(s, (o) => o.clear());
  },
};
