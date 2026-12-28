// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Work that two windows, a full store or a store that cannot be read must not lose.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Preset } from "../src/lib/preset.ts";
import type { Sound } from "../src/state/library.ts";
import { emptyStore, store } from "./fakestore.ts";

vi.mock("../src/lib/faust.ts", () => import("./faustmock.ts"));
vi.mock("../src/state/files.ts", () => ({ giveFile: async () => {}, fileName: () => "a" }));
const SONG = readFileSync("test/files/two_bars.json", "utf8");
const songFile = (title: string) =>
  new File([JSON.stringify({ ...JSON.parse(SONG), title })], `${title}.json`, { type: "application/json" });
/** A window of the studio that has read its notes and hears of the others. */
// TRLC-LINKS: REQ-SND-796
async function aWindow() {
  vi.resetModules();
  const all = {
    app: await import("../src/state/app.ts"),
    db: await import("../src/state/db.ts"),
    identity: await import("../src/state/identity.ts"),
    makers: await import("../src/state/makers.ts"),
    notes: await import("../src/state/notes.ts"),
    presets: await import("../src/state/presets.ts"),
    progress: await import("../src/state/progress.ts"),
    settings: await import("../src/state/selection.ts"),
    parts: await import("../src/state/ownparts.ts"),
    songs: await import("../src/state/ownsongs.ts"),
    undo: await import("../src/state/undo.ts"),
  };
  for (const take of [all.identity.takeIdentity, all.notes.takeNote]) all.db.db.watch("kv", take);
  all.db.db.watch("presets", all.presets.takePreset);
  return all;
}
/** And one that has read what is stored. */
// TRLC-LINKS: REQ-SND-721
async function aWindowThatHasRead() {
  const w = await aWindow();
  await Promise.all([w.notes.loadNotes(), w.identity.loadIdentity(), w.presets.loadPresets()]);
  return w;
}
type Window = Awaited<ReturnType<typeof aWindow>>;
const titles = ({ songs }: Window) => songs.ownSongs.value.map((s) => s.song.title);
const inStore = (key: string) => store.rows.get("kv")?.get(key);
const NO_ROOM = { id: "big", origin: "mine", info: { title: "Big" } } as Sound;
beforeEach(emptyStore);

describe("two windows", () => {
  // TRLC-LINKS: REQ-SND-653, REQ-SND-654, REQ-SND-796
  async function keepTheSongsAndPointsOfBoth(): Promise<void> {
    const [a, b] = [await aWindowThatHasRead(), await aWindowThatHasRead()];
    await a.songs.openSongs([songFile("One")]);
    a.progress.keep("one", 80);
    await vi.waitFor(() => expect([titles(b), Object.keys(b.progress.progress.value)]).toEqual([["One"], ["one"]]));
    await b.songs.openSongs([songFile("Two")]);
    b.progress.keep("two", 50);
    await vi.waitFor(() => expect(titles(a)).toEqual(["One", "Two"]));
    await vi.waitFor(() => expect(Object.keys(inStore("practice progress") as object)).toEqual(["one", "two"]));
  }
  test("keep the songs and the points of both", keepTheSongsAndPointsOfBoth);
  // TRLC-LINKS: REQ-SND-663, REQ-SND-796
  async function areHeardByOneWithoutRoom(): Promise<void> {
    const [a, b] = [await aWindowThatHasRead(), await aWindowThatHasRead()];
    a.presets.createPreset();
    await vi.waitFor(() => expect(b.presets.presets.value).toHaveLength(1));
    store.full = true;
    await expect(b.db.db.put("sounds", "big", NO_ROOM)).rejects.toThrow("There is no room.");
    b.identity.saveIdentity({ author: "Bo" });
    await vi.waitFor(() => expect(b.db.unstored.value.size).toBe(2));
    store.full = false;
    a.presets.change("Rename", (p: Preset) => ({ ...p, name: "Theirs" }));
    await vi.waitFor(() => expect(b.presets.presets.value[0].name).toBe("Theirs"));
    a.identity.saveIdentity({ author: "Ada" });
    await a.db.db.get("kv", "identity");
    await vi.waitFor(() => expect(inStore("identity")).toMatchObject({ author: "Ada" }));
    a.presets.change("Rename", (p: Preset) => ({ ...p, name: "Later" }));
    await vi.waitFor(() => expect(b.presets.presets.value[0].name).toBe("Later")); // it has heard of the name, too
    expect(b.identity.identity.value.author).toBe("Bo"); // it waits for room here, and is newer
  }
  test("are heard by one that has no room, but for what waits there", areHeardByOneWithoutRoom);
  // TRLC-LINKS: REQ-SND-654, REQ-SND-660
  async function doNotUndoEachOther(): Promise<void> {
    const [a, b] = [await aWindowThatHasRead(), await aWindowThatHasRead()];
    await a.songs.openSongs([songFile("One")]);
    await vi.waitFor(() => expect(titles(b)).toEqual(["One"]));
    await b.songs.openSongs([songFile("Two")]);
    await vi.waitFor(() => expect(titles(a)).toEqual(["One", "Two"]));
    a.undo.undo();
    expect(titles(a)).toEqual(["Two"]);
    a.undo.redo();
    expect(titles(a)).toEqual(["Two", "One"]);
    a.songs.removeSong(a.songs.ownSongs.value[0].id);
    a.undo.undo();
    expect(titles(a)).toEqual(["Two", "One"]);
    expect(a.undo.canRedo.value).toBe("Remove Two");
  }
  test("do not take back the songs of each other", doNotUndoEachOther);
  // TRLC-LINKS: REQ-SND-660, REQ-SND-680
  async function doNotTurnBackEachOther(): Promise<void> {
    const w = await aWindowThatHasRead();
    const params = [{ label: "Gain", def: 1 }];
    const s = { id: "lib:a", origin: "library", info: { title: "A", params } } as unknown as Sound;
    w.settings.setValue(s, 0, 5);
    expect(w.undo.canUndo.value).toBe("Set Gain");
    w.notes.takeNote("settings", { "lib:a": { Gain: 7 } });
    expect(w.undo.canUndo.value).toBeNull();
  }
  test("do not turn back the controls of each other", doNotTurnBackEachOther);
});

describe("what waits for room", () => {
  const rows = (s: string) => Object.fromEntries(store.rows.get(s) ?? []);
  // TRLC-LINKS: REQ-SND-663
  async function isNotPutOverWhatIsNewer(): Promise<void> {
    const { db, unstored, storeAgain } = (await aWindow()).db;
    store.full = true;
    for (const [k, v] of Object.entries({ first: 1, changed: "old", deleted: 1 }))
      await db.put("sounds", k, v).catch(() => {});
    expect(unstored.value.size).toBe(3);
    store.full = false;
    const again = storeAgain();
    await db.put("sounds", "changed", "new");
    await db.del("sounds", "deleted");
    await again;
    expect(rows("sounds")).toEqual({ first: 1, changed: "new" });
    expect(unstored.value.size).toBe(0);
  }
  test("is not put over what is newer, and does not come back when it was deleted", isNotPutOverWhatIsNewer);
  // TRLC-LINKS: REQ-SND-663
  async function givesWayWhileRoomIsMade(): Promise<void> {
    const { db, unstored } = (await aWindow()).db;
    store.full = true;
    let newer: Promise<void> | undefined;
    vi.spyOn(db, "clear").mockImplementation(async () => {
      store.full = false;
      newer = db.put("sounds", "a", "new");
      await newer;
    });
    await db.put("sounds", "a", "old");
    await newer;
    expect([rows("sounds"), unstored.value.size]).toEqual([{ a: "new" }, 0]);
  }
  test("gives way to a newer form while room is made", givesWayWhileRoomIsMade);
});

describe("a note that could not be read", () => {
  /** A window in which the browser does not give the notes. */
  // TRLC-LINKS: REQ-SND-666
  async function unread(): Promise<Window> {
    const w = await aWindow();
    vi.spyOn(w.db.db, "get").mockRejectedValue(new Error("Broken."));
    await w.notes.loadNotes();
    return w;
  }
  const said = ({ app }: Window) => app.notices.value.map((n) => n.text);
  // TRLC-LINKS: REQ-SND-666
  async function staysAsItIs(): Promise<void> {
    const before = await aWindowThatHasRead();
    await before.songs.openSongs([songFile("One")]);
    await before.makers.setOrigin("my:a", { title: "A", author: "Eve", signer: null });
    const kept = structuredClone([inStore("practice songs"), inStore("origins")]);
    const w = await unread();
    expect(w.songs.songNotes.unread).toBe(true);
    await w.songs.openSongs([songFile("Two")]);
    await vi.waitFor(() =>
      expect(said(w)).toContain(
        "Your practice songs could not be read, so the change is not stored. Open the studio again.",
      ),
    );
    await expect(w.makers.setOrigin("my:b", { title: "B", author: "", signer: null })).rejects.toThrow(
      "The notes on who made which sound could not be read",
    );
    expect([inStore("practice songs"), inStore("origins")]).toEqual(kept);
  }
  test("stays as it is in the store, and the player is told", staysAsItIs);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-666
  async function makesNoSoundThePlayersOwn(): Promise<void> {
    const w = await unread();
    w.identity.identity.value = { author: "Ada", seed: new Uint8Array(32), pub: "ab" };
    const mine = { id: "my:a", origin: "mine", info: { title: "A", author: "Ada" } } as Sound;
    expect([w.makers.isForeign(mine), w.makers.seedFor(mine)]).toEqual([true, null]);
    expect(w.makers.isForeign({ ...mine, origin: "library" })).toBe(false);
    w.notes.takeNote("origins", {});
    expect(w.makers.isForeign(mine)).toBe(false);
  }
  test("lets no sound count as the player's own", makesNoSoundThePlayersOwn);
  // TRLC-LINKS: REQ-SND-666, REQ-SND-669
  async function isMissedInTheFile(): Promise<void> {
    const w = await unread();
    const { everything, saveEverything } = await import("../src/state/everything.ts");
    expect(everything(false).notes).toEqual({});
    w.app.notices.value = [];
    await saveEverything(false);
    expect(said(w)).toContain("Your practice songs could not be read, so the file does not have them.");
  }
  test("is told about when everything is saved", isMissedInTheFile);
  // TRLC-LINKS: REQ-SND-666
  async function isNamed(words: string): Promise<void> {
    const w = await aWindow();
    await Promise.all([import("../src/state/placed.ts"), import("../src/state/stored.ts")]);
    vi.spyOn(w.db.db, "get").mockRejectedValue(new Error("Broken."));
    const all = new Set<string>();
    w.app.notices.subscribe((l) => l.forEach((n) => void all.add(n.text)));
    await w.notes.loadNotes();
    expect([...all]).toContain(words);
  }
  test.each([
    "Your practice songs could not be read. Broken.",
    "Your practice points could not be read. Broken.",
    "Your settings of the library’s sounds could not be read. Broken.",
    "The makers that you trust could not be read. Broken.",
    "The notes on who made which sound could not be read. Broken.",
    "The notes on which sounds went to the unit could not be read. Broken.",
    "The notes on which presets went to the unit could not be read. Broken.",
  ])("is named: %s", isNamed);
});
