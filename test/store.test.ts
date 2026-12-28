// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the page says of its store: only what the browser has confirmed is stored.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { connections, emptyStore, store } from "./fakestore.ts";

/** The modules as in a window that has just been opened. */
// TRLC-LINKS: REQ-SND-662
async function window() {
  vi.resetModules();
  const { notices } = await import("../src/state/app.ts");
  return { notices, ...(await import("../src/state/db.ts")), ...(await import("../src/state/library.ts")) };
}
type Sound = import("../src/state/library.ts").Sound;
const SOUND = { id: "my:a", origin: "mine", source: "process = _;", info: { title: "A" } } as Sound;
beforeEach(emptyStore);

describe("a sound is stored", () => {
  // TRLC-LINKS: REQ-SND-662
  async function whenTheTransactionHasEnded(): Promise<void> {
    const { putSound, trouble } = await window();
    expect(await putSound(SOUND)).toBe(true);
    expect(store.rows.get("sounds")!.get("my:a")).toMatchObject({ id: "my:a" });
    expect(trouble.value).toBeNull();
  }
  test("when the transaction has ended", whenTheTransactionHasEnded);
  // TRLC-LINKS: REQ-SND-662, REQ-SND-663
  async function notWhenThereIsNoRoom(): Promise<void> {
    const { putSound, trouble, unstored, storeAgain, notices } = await window();
    store.full = true;
    expect(await putSound(SOUND)).toBe(false);
    expect(notices.value.at(-1)!.text).toBe("The sound could not be stored. There is no room.");
    expect(trouble.value).toBe("full");
    expect(await putSound(SOUND)).toBe(false);
    expect(notices.value).toHaveLength(1);
    store.full = false;
    await storeAgain();
    expect([trouble.value, unstored.value.size]).toEqual([null, 0]);
    expect(store.rows.get("sounds")!.has("my:a")).toBe(true);
  }
  test("not when there is no room, which is said until there is", notWhenThereIsNoRoom);
  // TRLC-LINKS: REQ-SND-662, REQ-SND-663
  async function notWhenTheBrowserRefuses(): Promise<void> {
    store.refuses = true;
    const { putSound, trouble, unstored, notices } = await window();
    expect(await putSound(SOUND)).toBe(false);
    expect(trouble.value).toBe("refused");
    expect(unstored.value.size).toBe(1);
    expect(notices.value).toEqual([]);
  }
  test("not when the browser refuses, which is said all the time", notWhenTheBrowserRefuses);
  // TRLC-LINKS: REQ-SND-663
  async function soThatClosingAsks(): Promise<void> {
    const { putSound, unstored, removeSound } = await window();
    store.full = true;
    await putSound(SOUND);
    expect([...unstored.value.keys()]).toEqual(["sounds/my:a"]);
    store.full = false;
    removeSound(SOUND);
    expect(unstored.value.size).toBe(0);
  }
  test("is no longer waiting when it is deleted", soThatClosingAsks);
  // TRLC-LINKS: REQ-SND-663
  async function inThePlaceOfOldBuilds(): Promise<void> {
    const { db, putSound, trouble } = await window();
    await db.put("builds", "b", 1);
    store.full = true;
    const clear = vi.spyOn(db, "clear").mockImplementation(async () => void (store.full = false));
    expect(await putSound(SOUND)).toBe(true);
    expect(clear).toHaveBeenCalledWith("builds");
    expect(trouble.value).toBeNull();
  }
  test("in the place of old builds, when there is no other room", inThePlaceOfOldBuilds);
});

describe("a store of another version", () => {
  // TRLC-LINKS: REQ-SND-667
  async function keepsWhatItHas(): Promise<void> {
    store.rows.set("sounds", new Map([["my:a", SOUND]]));
    const { loadOwn, sounds, trouble } = await window();
    await loadOwn();
    expect(sounds.value).toEqual([SOUND]);
    expect(trouble.value).toBeNull();
  }
  test("that is older keeps what it has", keepsWhatItHas);
  // TRLC-LINKS: REQ-SND-667
  async function thatIsNewer(): Promise<void> {
    store.version = 99;
    const { loadOwn, putSound, trouble } = await window();
    await loadOwn();
    expect(trouble.value).toBe("newer");
    expect(await putSound(SOUND)).toBe(false);
  }
  test("that is newer is left alone, and the page says so", thatIsNewer);
  // TRLC-LINKS: REQ-SND-667
  async function thatComesLater(): Promise<void> {
    const { putSound, trouble, unstored } = await window();
    await putSound(SOUND);
    const mine = connections.at(-1)!;
    mine.onversionchange!();
    expect(mine.closed).toBe(true);
    expect(trouble.value).toBe("newer");
    expect(await putSound({ ...SOUND, modified: 2 })).toBe(false);
    expect(unstored.value.size).toBe(1);
  }
  test("that comes later is not held up by this window", thatComesLater);
  // TRLC-LINKS: REQ-SND-667
  async function heldByAnotherWindow(): Promise<void> {
    store.blocked = true;
    const { loadOwn, trouble } = await window();
    await loadOwn();
    expect(trouble.value).toBe("blocked");
  }
  test("that another window holds does not hold up the page", heldByAnotherWindow);
  // TRLC-LINKS: REQ-SND-663
  async function thatIsClosed(): Promise<void> {
    const { loadOwn, trouble } = await window();
    await loadOwn();
    connections.at(-1)!.onclose!();
    expect(trouble.value).toBe("closed");
  }
  test("that the browser closes is told about", thatIsClosed);
});

// TRLC-LINKS: REQ-SND-671
async function asksOnce(): Promise<void> {
  const persist = vi.fn(async () => true);
  const before = navigator;
  vi.stubGlobal("navigator", { storage: { persist, persisted: async () => false } });
  const { db, putSound } = await window();
  const { keptForGood, readKept } = await import("../src/state/keepstore.ts");
  readKept();
  await db.put("builds", "b", 1);
  expect(persist).not.toHaveBeenCalled();
  expect(keptForGood.value).toBe(false);
  await putSound(SOUND);
  await putSound(SOUND);
  expect(persist).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(keptForGood.value).toBe(true));
  vi.stubGlobal("navigator", before);
}
test("the browser is asked once to keep the store, when there is work in it", asksOnce);
// TRLC-LINKS: REQ-SND-672
async function oldBuildsGo(): Promise<void> {
  const { db } = await window();
  const { clearOldBuilds } = await import("../src/state/oldbuilds.ts");
  const DAY = 86_400_000;
  const now = 1000 * DAY;
  const build = (days: number, length = 1) => ({ ohx: { length }, remarks: [], at: now - days * DAY });
  const all = {
    new: build(1),
    week: build(7, 60e6),
    month: build(30, 60e6),
    old: build(91),
    undated: { ohx: { length: 1 } },
  };
  for (const [k, v] of Object.entries(all)) await db.put("builds", k, v);
  await clearOldBuilds(now);
  expect([...store.rows.get("builds")!.keys()]).toEqual(["new", "week"]);
}
test("builds go when they are old or too many", oldBuildsGo);
