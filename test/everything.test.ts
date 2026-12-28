// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Everything that the user has made, in one file and back.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { type Archive, readArchive, writeArchive } from "../src/lib/archive.ts";
import type { Sound } from "../src/state/library.ts";
import { connections, emptyStore, store } from "./fakestore.ts";
import { good } from "./helpers.ts";

vi.mock("../src/lib/faust.ts", () => import("./faustmock.ts"));
const SEED = Uint8Array.from({ length: 32 }, (_, i) => i);
const SOURCE = 'declare name "Half"; process = _*hslider("Gain", 1, 0, 10, 0.1);';
const SONG = readFileSync("test/files/two_bars.json", "utf8");
const TEXT = 'declare name "Loud"; process = _ : *(2);';
/** All of them in one. */
type Intersected<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void ? I : never;
/** The modules as in a browser that has never been here. */
// TRLC-LINKS: REQ-SND-670
async function browser() {
  vi.resetModules();
  emptyStore();
  for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!))
    localStorage.removeItem(k);
  localStorage.setItem("favourites", "[]");
  const modules = await Promise.all([
    ...[import("../src/state/app.ts"), import("../src/state/browse.ts"), import("../src/state/data.ts")],
    ...[import("../src/state/db.ts"), import("../src/state/doc.ts"), import("../src/state/draft.ts")],
    ...[import("../src/state/everything.ts"), import("../src/state/identity.ts")],
    ...[import("../src/state/library.ts"), import("../src/state/presets.ts")],
    ...[import("../src/state/makers.ts"), import("../src/state/ownsongs.ts"), import("../src/state/progress.ts")],
    ...[import("../src/state/restore.ts"), import("../src/state/share.ts")],
  ] as const);
  return Object.assign({}, ...modules) as Intersected<(typeof modules)[number]>;
}
type Browser = Awaited<ReturnType<typeof browser>>;
/** Work of every kind: an own sound, a received one, a preset, a text, a favourite, a name and a key. */
// TRLC-LINKS: REQ-SND-669
async function withWork(): Promise<Browser> {
  const b = await browser();
  const { info } = await good(SOURCE);
  const s: Sound = {
    ...{ id: "my:a", origin: "mine", lang: "faust", info, print: null, presets: [], modified: 1 },
    ...{ source: SOURCE, ui: null, values: { Gain: 3 } },
  };
  await b.putSound(s);
  await b.importFiles([new File([readFileSync("test/files/clean_boost.ohx")], "clean_boost.ohx")]);
  b.sounds.value = [...b.sounds.value, { ...s, id: "lib:a", origin: "library" }];
  b.toggleFavourite(s);
  b.createPreset();
  b.doc.value = { id: "my:b", lang: "faust", source: TEXT, ui: null, presets: [], saved: false, edited: true, load: 1 };
  b.saveIdentity({ author: "Ada", seed: SEED, pub: "ab" });
  b.trust("ada", "known");
  return b;
}
const fileOf = async (a: Archive | Promise<Archive>) => new File([writeArchive(await a)], "a.studio");
// TRLC-LINKS: REQ-SND-658
function aBlock(sound: string) {
  return {
    ...{ key: sound, part: "guitar" as const, module: "org.a.b", version: "1.0.0", item: "", sound },
    ...{ on: true, stereo: false, params: {}, data: {} },
  };
}
const own = (b: Browser) => b.sounds.value.filter((s) => s.origin !== "library");
let from: Browser;
let all: Archive;
beforeEach(async () => {
  from = await withWork();
  all = await from.everything(true);
});

// TRLC-LINKS: REQ-SND-669
async function holdsAllOfIt(): Promise<void> {
  expect(all.sounds.map((s) => [s.id.split(":")[0], s.origin])).toEqual([
    ["file", "shared"],
    ["my", "mine"],
  ]);
  expect(all.sounds[1]).toMatchObject({ source: SOURCE, values: { Gain: 3 } });
  expect(all.presets).toHaveLength(1);
  expect(all.texts).toMatchObject([{ title: "Loud", source: TEXT }]);
  expect(all).toMatchObject({ author: "Ada", notes: { makers: { ada: "known" } }, favourites: ["my:a"], seed: SEED });
  expect((await from.everything(false)).seed).toBeNull();
  expect(readArchive(writeArchive(all))).toMatchObject({
    all: { ...all, sounds: [{ file: all.sounds[0].file }, {}] },
    damaged: 0,
  });
}
test("the file holds all of it, and the key only when it is asked for", holdsAllOfIt);

describe("a file with everything", () => {
  // TRLC-LINKS: REQ-SND-670
  async function intoAnEmptyStudio(): Promise<void> {
    const to = await browser();
    const origins = { "my:a": { title: "Half", author: "Eve", signer: null, takenOver: true }, gone: { title: 3 } };
    const progress = { "ode-to-joy tune": { day: 9, step: 99, points: 80, best: 90 } };
    const settings = { "lib:a": { Gain: 2, Tone: "x" } };
    const songs = [{ id: "own-1", text: SONG }, { id: "own-2", text: "{}" }, 7];
    const notes = {
      ...all.notes,
      origins,
      other: {},
      "practice songs": songs,
      "practice progress": progress,
      settings,
    };
    await to.openArchive(await fileOf({ ...all, notes }));
    await to.restore(true);
    expect(to.notices.value.at(-1)!.text).toBe("Restored 4. One text is in the list in Create");
    expect(own(to)).toHaveLength(2);
    expect(own(to).find((s) => s.id === "my:a")).toMatchObject({
      source: SOURCE,
      values: { Gain: 3 },
      info: { title: "Half" },
    });
    expect(own(to).find((s) => s.origin === "shared")!.info.title).toBe(
      own(from).find((s) => s.origin === "shared")!.info.title,
    );
    expect(to.presets.value).toEqual(from.presets.value);
    expect(to.drafts.value).toMatchObject([{ source: TEXT }]);
    expect([...to.favourites.value]).toEqual(["my:a"]);
    expect(to.identity.value).toMatchObject({ author: "Ada", seed: SEED });
    expect(Object.fromEntries(store.rows.get("kv")!)).toMatchObject({
      makers: { ada: "known" },
      origins: { "my:a": origins["my:a"] },
      settings: { "lib:a": { Gain: 2 } },
      "practice songs": [{ id: "own-1", text: SONG }],
      "practice progress": { "ode-to-joy tune": { day: 9, step: 4, points: 80, best: 90 } },
    });
    expect(store.rows.get("kv")!.has("other")).toBe(false);
  }
  test("comes back whole in an empty studio", intoAnEmptyStudio);
  // TRLC-LINKS: REQ-SND-670
  async function whereItAllIs(): Promise<void> {
    from.leaveDraft({ ...from.openText()! });
    const before = [own(from), from.presets.value, from.drafts.value];
    await from.openArchive(await fileOf(all));
    await from.restore(true);
    expect(from.notices.value.at(-1)!.text).toBe("Restored 0. 4 were here already");
    expect([own(from), from.presets.value, from.drafts.value]).toEqual(before);
  }
  test("changes nothing where it all is", whereItAllIs);
  // TRLC-LINKS: REQ-SND-670
  async function twiceBringsThePresetsOnce(): Promise<void> {
    const file = await fileOf(all);
    from.change("Rename", (p) => ({ ...p, name: "Other" }));
    for (const words of ["Restored 1.", "Restored 0."]) {
      await from.openArchive(file);
      await from.restore(true);
      expect(from.notices.value.at(-1)!.text).toContain(words);
    }
    expect(from.presets.value.map((p) => p.name).sort()).toEqual(["New preset", "Other"]);
  }
  test("brings a preset that was changed here once, and not each time", twiceBringsThePresetsOnce);
  // TRLC-LINKS: REQ-SND-663, REQ-SND-670
  async function withoutRoom(): Promise<void> {
    for (const own of [true, false]) {
      const to = await browser();
      await to.db.get("kv", "x");
      store.full = true;
      await to.openArchive(await fileOf({ ...all, author: "", seed: null, notes: {} }));
      await to.restore(own);
      const { text, tone } = to.notices.value.at(-1)!;
      expect(tone).toBe("bad");
      expect(text).toContain("could not be stored in this browser");
      expect(text).not.toContain("damaged");
      expect(text).toContain("Restored 0");
    }
  }
  test("says what could not be stored, and calls nothing good damaged", withoutRoom);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-670
  async function keepsTheMakersOfTexts(): Promise<void> {
    const origins = { "my:b": { title: "Loud", author: "Eve", signer: null } };
    const to = await browser();
    await to.openArchive(await fileOf({ ...all, notes: { origins } }));
    await to.restore(true);
    const [text] = to.drafts.value;
    expect(to.origins.value[text.id]).toEqual(origins["my:b"]);
    expect(to.isForeign({ id: text.id, origin: "mine", info: own(from)[0].info })).toBe(true);
  }
  test("keeps the first maker of a text that is the player's own copy", keepsTheMakersOfTexts);
  /** The file is restored as the player's own: is its sound and is its text somebody else's, and are they all there? */
  // TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
  async function restoredWith(notes: Record<string, unknown>, allMine = false) {
    const to = await browser();
    await to.openArchive(await fileOf({ ...all, notes }));
    const asks = to.lacksMakers();
    await to.restore(true, allMine);
    const sound = own(to).find((s) => s.origin === "mine")!;
    const text: Sound = { ...sound, id: to.drafts.value[0].id };
    expect([own(to).length, to.presets.value.length, to.drafts.value.length]).toEqual([2, 1, 1]);
    expect(to.identity.value.seed).toEqual(SEED);
    const foreign = [sound, text].map(to.isForeign);
    expect([sound, text].map((s) => to.seedFor(s) === null)).toEqual(foreign);
    return { asks, foreign };
  }
  const EVE = { title: "Loud", author: "Eve", signer: null };
  test.each([
    ["no notes", {}],
    ["notes that are no notes", { origins: "x" }],
    ["a list for notes", { origins: [] }],
    ["an empty note", { origins: { "my:a": null } }],
    ["a damaged note that claims to be taken over", { origins: { "my:b": { title: 3, takenOver: true } } }],
  ])("with %s on the makers gives the player nothing to sign until the player says so", async (_, notes) => {
    expect(await restoredWith(notes)).toEqual({ asks: true, foreign: [true, true] });
    expect(await restoredWith(notes, true)).toEqual({ asks: true, foreign: [false, false] });
  });
  // TRLC-LINKS: REQ-SND-656, REQ-SND-669, REQ-SND-670, REQ-SND-979
  async function whoseNotesCouldNotBeRead(): Promise<void> {
    from.originNotes.unread = true;
    const { notes } = from.everything(false);
    expect(await restoredWith(notes)).toEqual({ asks: true, foreign: [true, true] });
  }
  test(
    "from a window that could not read the notes on the makers makes nothing the player's",
    whoseNotesCouldNotBeRead,
  );
  // TRLC-LINKS: REQ-SND-656, REQ-SND-670
  async function whereNoMakerCanBeNoted(): Promise<void> {
    const to = await browser();
    to.originNotes.unread = true;
    await to.openArchive(await fileOf({ ...all, notes: {} }));
    await to.restore(true);
    expect(own(to).map((s) => s.origin)).toEqual(["shared"]);
    expect(to.drafts.value).toEqual([]);
    expect(to.notices.value.at(-1)!.text).toBe("Restored 2. 2 could not be stored in this browser");
  }
  test("is not called damaged where the makers cannot be noted", whereNoMakerCanBeNoted);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
  async function whoseMakersAreKnown(): Promise<void> {
    expect(await restoredWith({ origins: {} })).toEqual({ asks: false, foreign: [false, false] });
    expect(await restoredWith({ origins: { "my:b": EVE } })).toEqual({ asks: false, foreign: [false, true] });
    const oneDamaged = { origins: { "my:a": 3, "my:b": EVE } };
    expect(await restoredWith(oneDamaged, true)).toEqual({ asks: true, foreign: [false, true] });
  }
  test("keeps a maker that it names, whatever the player says of the rest", whoseMakersAreKnown);
  // TRLC-LINKS: REQ-SND-669
  async function fromAWindowWithoutAStore(): Promise<void> {
    const songs = [{ id: "own-1", text: SONG }];
    from.songNotes.take(songs);
    from.keep("one", 80);
    await from.setOrigin("my:a", { title: "Half", author: "Eve", signer: null });
    connections.at(-1)!.onversionchange!();
    localStorage.setItem("draft:other", JSON.stringify({ ...all.texts[0], title: "Theirs", saved: false }));
    const file = from.everything(false);
    expect(file.notes).toMatchObject({
      ...{ "practice songs": songs, "practice progress": { one: { points: 80 } } },
      ...{ origins: { "my:a": { author: "Eve" } }, makers: { ada: "known" } },
    });
    expect(file.texts.map((t) => t.title)).toEqual(["Loud", "Theirs"]);
  }
  test("has the notes when the store is closed, and the texts of other windows", fromAWindowWithoutAStore);
  // TRLC-LINKS: REQ-SND-670
  function withOneBadCharacter(): void {
    const json = JSON.parse(writeArchive(all));
    json.sounds[0].file.$bytes = `!${json.sounds[0].file.$bytes}`;
    json.seed.$bytes = "!";
    const read = readArchive(JSON.stringify(json));
    expect([read.damaged, read.all.sounds.length, read.all.seed]).toEqual([2, 1, null]);
  }
  test("loses one entry to one bad character, and not the rest", withOneBadCharacter);
  // TRLC-LINKS: REQ-SND-665, REQ-SND-670
  async function whatDiffers(): Promise<void> {
    const mine = own(from).find((s) => s.id === "my:a")!;
    await from.putSound({ ...mine, values: { Gain: 7 } });
    from.change("Rename", (p) => ({ ...p, name: "Other" }));
    const other = { ...all, seed: SEED.map((x) => x + 1), author: "Bob" };
    await from.openArchive(await fileOf(other));
    await from.restore(true);
    expect(
      own(from)
        .filter((s) => s.source === SOURCE)
        .map((s) => s.values!.Gain),
    ).toEqual([3, 7]);
    expect(own(from).find((s) => s.id === "my:a")!.values).toEqual({ Gain: 7 });
    expect(from.presets.value.map((p) => p.name).sort()).toEqual(["New preset", "Other"]);
    expect(from.preset.value!.name).toBe("Other");
    expect(from.identity.value).toMatchObject({ author: "Ada", seed: SEED });
    expect(from.coming.value).toEqual(other.seed);
  }
  test("is put beside what differs, and asks for the key", whatDiffers);
  // TRLC-LINKS: REQ-SND-670
  async function withDamage(): Promise<void> {
    const to = await browser();
    const [shared, mine] = all.sounds;
    const bad = {
      ...all,
      sounds: [
        { ...shared, file: shared.file!.slice(0, 50) },
        { ...mine, source: "process = " },
        { ...mine, values: "x" },
      ],
      presets: [
        { ...all.presets[0], blocks: [{ key: 1 }] },
        { ...all.presets[0], snapshot: 99 },
      ],
      data: [{ name: "x", bytes: SEED }],
      texts: [],
    };
    await to.openArchive(await fileOf(bad as unknown as Archive));
    await to.restore(true);
    expect(to.notices.value.at(-1)).toMatchObject({
      text: "Restored 0. One text is in the list in Create. 5 are damaged and were left out",
      tone: "bad",
    });
    expect([own(to), to.presets.value, to.dataItems.value]).toEqual([[], [], []]);
  }
  test("leaves out what is damaged and says so", withDamage);
  // TRLC-LINKS: REQ-SND-670
  async function ofSomebodyElse(): Promise<void> {
    const to = await browser();
    const notes = {
      trusted: ["ab"],
      makers: { eve: "known" },
      origins: { theirs: 3 },
      "practice songs": [{ id: "own-1", text: SONG }],
    };
    await to.openArchive(await fileOf({ ...all, notes }));
    expect(own(to)).toEqual([]);
    await to.restore(false);
    expect([own(to).length, to.presets.value.length]).toEqual([2, 1]);
    expect(to.identity.value).toEqual({ author: "", seed: null, pub: null });
    expect(to.coming.value).toBeNull();
    expect([...store.rows.get("kv")!.keys()]).toEqual(["origins"]);
    expect([to.makers.value, to.ownSongs.value]).toEqual([{}, []]);
    expect(own(to).find((s) => s.origin === "shared")!.signer).toBe(
      own(from).find((s) => s.origin === "shared")!.signer,
    );
  }
  test("of somebody else brings no key, no name and nobody to trust", ofSomebodyElse);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-670
  async function saysWhoseTheSoundsAre(): Promise<void> {
    const origins = { "my:a": { title: "Glass", author: "Eve", signer: null, takenOver: true, allowed: true } };
    const broken = all.sounds.map((s) => (s.source ? { ...s, id: "my:z", source: "process = nothing;" } : s));
    const file = { ...all, sounds: [...all.sounds, ...broken], notes: { origins } };
    const to = await browser();
    await to.openArchive(await fileOf(file));
    await to.restore(false);
    const glass = own(to).find((s) => s.origin === "mine")!;
    expect(to.origins.value[glass.id]).toEqual({ title: "Glass", author: "Eve", signer: null });
    expect([to.isForeign(glass), to.seedFor(glass)]).toEqual([true, null]);
    for (const text of to.drafts.value) expect(to.origins.value[text.id]).toMatchObject({ signer: null });
    const mine = await browser();
    await mine.openArchive(await fileOf(file));
    await mine.restore(true);
    expect(mine.origins.value["my:a"]).toMatchObject({ takenOver: true, allowed: true });
    expect(mine.isForeign(own(mine).find((s) => s.origin === "mine")!)).toBe(false);
  }
  test("of somebody else gives the user no sound that the user would sign", saysWhoseTheSoundsAre);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-658, REQ-SND-670
  async function cannotCallItselfAnother(): Promise<void> {
    const sounds = all.sounds.map((s) => (s.source ? { ...s, id: "lib:amp" } : s));
    const presets = all.presets.map((p) => ({ ...p, blocks: [aBlock("my:text"), aBlock("lib:amp")] }));
    const to = await browser();
    await to.openArchive(await fileOf({ ...all, sounds, presets }));
    await to.restore(false);
    const { id } = own(to).find((s) => s.origin === "mine")!;
    expect(id).toMatch(/^my:/);
    expect(to.presets.value[0].blocks.map((b) => b.sound)).toEqual(["my:text", id]);
  }
  test("of somebody else cannot put its sound in the place of one of the library", cannotCallItselfAnother);
  test.each([
    ["{}", "This is not a file with the work of a studio."],
    ["no", "This is not a file with the work of a studio."],
    ['{"format":"sound-studio","v":2}', "A newer version of the studio saved this file."],
    ['{"format":"sound-studio","v":1}', "This file is damaged."],
  ])("%s is refused", (json, why) => {
    expect(() => readArchive(json)).toThrow(why);
  });
});
