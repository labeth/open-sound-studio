// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Local IndexedDB storage for the owner's stock HX Stomp 3.80.0 firmware cache.
// The firmware file never leaves the user's computer; storing the unpacked Entries 0/2/3/4
// locally (~14 MiB) lets the user pick their .hxf once and skip re-unpacking on later runs.

const DB_NAME = "open-sound-studio-stomp";
const DB_VERSION = 1;
const STORE = "firmware";
const STOCK_KEY = "stock-3.80.0";
const SAFETY_KEY = "stomp-safety-ack";

export interface StoredStompStock {
  md5: string;
  unit: string;
  fileName: string;
  savedAt: number;
  cache: Uint8Array;
}

let memoryFallback: StoredStompStock | null = null;
let safetyFallback = false;

function hasIdb(): boolean {
  return typeof indexedDB !== "undefined";
}

export function openStompDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open local firmware storage."));
  });
}

export async function loadStoredStompStock(): Promise<StoredStompStock | null> {
  if (!hasIdb()) return memoryFallback;
  try {
    const db = await openStompDb();
    try {
      return await new Promise<StoredStompStock | null>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(STOCK_KEY);
        req.onsuccess = () => {
          const v = req.result as StoredStompStock | undefined;
          if (!v || !(v.cache instanceof Uint8Array)) resolve(null);
          else resolve(v);
        };
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return memoryFallback;
  }
}

export async function saveStoredStompStock(entry: StoredStompStock): Promise<void> {
  memoryFallback = entry;
  if (!hasIdb()) return;
  try {
    const db = await openStompDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(entry, STOCK_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // keep in-memory fallback for this session
  }
}

export async function clearStoredStompStock(): Promise<void> {
  memoryFallback = null;
  if (!hasIdb()) return;
  try {
    const db = await openStompDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(STOCK_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export function hasAcceptedStompSafety(): boolean {
  try {
    return globalThis.localStorage?.getItem(SAFETY_KEY) === "1" || safetyFallback;
  } catch {
    return safetyFallback;
  }
}

export function acceptStompSafety(): void {
  safetyFallback = true;
  try {
    globalThis.localStorage?.setItem(SAFETY_KEY, "1");
  } catch {
    // ignore storage errors
  }
}
