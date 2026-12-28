// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import type { ToEngine } from "../src/audio/messages.ts";
import { setDeclares } from "../src/lib/source.ts";
import type { Sound } from "../src/state/library.ts";
import { store } from "./fakestore.ts";
import { good } from "./helpers.ts";

vi.mock("../src/lib/faust.ts", () => import("./faustmock.ts"));
const {
  closeDoc,
  compiled,
  compiling,
  diagnostics,
  doc,
  edit,
  hearWhenReady,
  newFrom,
  openDraft,
  openSound,
  replaceSource,
  resetValues,
  save,
  setValue,
  values,
} = await import("../src/state/doc.ts");
const { backToB, keepB, kept } = await import("../src/state/compare.ts");
const builds = await import("../src/state/build.ts");
const { buildDoc, makeLarge, tooBig } = await import("../src/state/docbuild.ts");
const { notices, place } = await import("../src/state/app.ts");
const { subject } = await import("../src/state/listen.ts");
const { drafts } = await import("../src/state/draft.ts");
const { removeSound, sounds } = await import("../src/state/library.ts");
const { identity } = await import("../src/state/identity.ts");
const { isForeign, origins, seedFor } = await import("../src/state/makers.ts");
const { canRedo, canUndo, undo, redo } = await import("../src/state/undo.ts");

const SOURCE = `declare name "Two"; declare author "Ann"; declare license "GPL-3.0-or-later";
declare description "Two controls"; declare helix_class "drive"; declare helix_module "org.test.two";
process = _*hslider("[1]One", 1, 0, 10, 0.1) + hslider("[2]Two", 0, 0, 10, 0.1);`;
let send: MockInstance<(m: ToEngine) => void>;
// TRLC-LINKS: REQ-SND-701
async function ready(): Promise<void> {
  await vi.waitFor(() => expect(compiled.value).not.toBeNull());
}
// TRLC-LINKS: REQ-SND-727
async function sound(origin: Sound["origin"]): Promise<Sound> {
  const { info } = await good(SOURCE);
  return { id: `${origin}:two`, origin, lang: "faust", info, print: null, presets: [], modified: 0, source: SOURCE };
}
// TRLC-LINKS: REQ-SND-701
async function aSoundIsOpen(): Promise<void> {
  send = vi.spyOn(engine, "send").mockReset();
  place.value = "create";
  await openSound(await sound("mine"));
  await ready();
}
beforeEach(aSoundIsOpen);
describe("a control of the open sound", () => {
  // TRLC-LINKS: REQ-SND-705
  function movesItsOwnParameter(): void {
    const at = compiled.value!.info.params.findIndex((p) => p.label === "Two");
    setValue(at, 4);
    expect(values.value).toEqual({ Two: 4 });
    expect(send).toHaveBeenLastCalledWith({ m: "param", side: 0, node: 0, i: at, v: 4 });
  }
  test("moves its own parameter", movesItsOwnParameter);
  // TRLC-LINKS: REQ-SND-722
  function goesBackWithUndo(): void {
    setValue(0, 4);
    undo();
    expect(values.value).toEqual({ One: 1 });
    expect(send).toHaveBeenLastCalledWith({ m: "param", side: 0, node: 0, i: 0, v: 1 });
    redo();
    expect(values.value).toEqual({ One: 4 });
  }
  test("goes back with undo, to be heard too", goesBackWithUndo);
  // TRLC-LINKS: REQ-SND-705, REQ-SND-722
  function goesToItsDefault(): void {
    setValue(0, 4);
    resetValues();
    expect(values.value).toEqual({});
    undo();
    expect(values.value).toEqual({ One: 4 });
  }
  test("goes to its default with the others, and back", goesToItsDefault);
});
describe("the open sound", () => {
  // TRLC-LINKS: REQ-SND-702
  async function showsAMistakeAtItsLine(): Promise<void> {
    replaceSource(`${SOURCE}\nx = nothing;\nprocess = x;`);
    await vi.waitFor(() => expect(diagnostics.value[0]?.severity).toBe("error"));
    expect(diagnostics.value[0].line).toBeGreaterThan(3);
  }
  test("shows a mistake at its line", showsAMistakeAtItsLine);
  // TRLC-LINKS: REQ-SND-715
  async function goesBackToTheKeptVersion(): Promise<void> {
    setValue(0, 4);
    keepB();
    setValue(0, 9);
    replaceSource(SOURCE.replace("Two controls", "Changed"));
    backToB();
    expect([doc.value!.source, values.value]).toEqual([SOURCE, { One: 4 }]);
  }
  test("goes back to the version that was kept, code and controls", goesBackToTheKeptVersion);
  // TRLC-LINKS: REQ-SND-727
  async function isACopyThatNamesTheMaker(): Promise<void> {
    await openSound(await sound("shared"));
    const { id, source, saved } = doc.value!;
    expect(id).not.toBe("shared:two");
    expect(saved).toBe(false);
    expect(source).toContain('"Two controls (after Two by Ann)"');
    expect(source).toContain('license "GPL-3.0-or-later"');
  }
  test("is a copy that names the maker, when it is another's", isACopyThatNamesTheMaker);
  // TRLC-LINKS: REQ-SND-680
  async function hasTheSettingsOfTheLibrary(): Promise<void> {
    await openSound(await sound("shared"), { One: 4 });
    expect(values.value).toEqual({ One: 4 });
  }
  test("is set as the sound in the library was", hasTheSettingsOfTheLibrary);
  // TRLC-LINKS: REQ-SND-656
  async function keepsItsFirstMaker(): Promise<void> {
    await openSound(await sound("shared"));
    expect(origins.value[doc.value!.id]).toMatchObject({ author: "Ann" });
    await openSound(await sound("library"));
    expect(origins.value[doc.value!.id]).toBeUndefined();
  }
  test("has the first maker of a received sound, and none of a library sound", keepsItsFirstMaker);
  // TRLC-LINKS: REQ-SND-656
  async function keepsItUnderAnotherName(): Promise<void> {
    await openSound(await sound("shared"));
    edit({ source: SOURCE.replace('name "Two"', 'name "Mine"').replace('author "Ann"', 'author "Me"') });
    const stored = (await save())!;
    expect(stored.info).toMatchObject({ title: "Mine", author: "Me" });
    await openSound(stored);
    expect(origins.value[doc.value!.id]).toMatchObject({ title: "Two", author: "Ann" });
    expect(origins.value[doc.value!.id].takenOver).toBeUndefined();
    expect([isForeign(stored), seedFor(stored)]).toEqual([true, null]);
    sounds.value = sounds.value.filter((s) => s.id !== stored.id);
  }
  test("keeps it when the sound is renamed, stored and opened again", keepsItUnderAnotherName);
  // TRLC-LINKS: REQ-SND-721
  async function isStoredWithWhatItsTextSays(): Promise<void> {
    edit({ source: EDITED });
    expect(await save()).toMatchObject({ source: EDITED, info: { title: "Three" } });
    expect(sounds.value.map((s) => s.info.title)).toContain("Three");
  }
  test("is stored with what its newest text says", isStoredWithWhatItsTextSays);
  // TRLC-LINKS: REQ-SND-721
  async function isStoredWhenItIsClosed(): Promise<void> {
    edit({ source: EDITED });
    await closeDoc();
    expect(doc.value).toBeNull();
    expect(sounds.value.find((s) => s.id === "mine:two")).toMatchObject({ source: EDITED });
    const { text, action } = notices.value.at(-1)!;
    expect(text).toBe("Three is in My sounds now.");
    action!.run();
    await vi.waitFor(() => expect(doc.value).toMatchObject({ id: "mine:two", source: EDITED, saved: true }));
    await ready();
  }
  test("is stored when it is closed, and the player is told where it is", isStoredWhenItIsClosed);
  // TRLC-LINKS: REQ-SND-721
  async function canBeOpenedAgain(): Promise<void> {
    edit({ source: "process = nothing;" });
    await closeDoc();
    expect(doc.value).toBeNull();
    notices.value.at(-1)!.action!.run();
    await vi.waitFor(() => expect(doc.value).toMatchObject({ source: "process = nothing;" }));
  }
  test("can be opened again when it was closed with a mistake", canBeOpenedAgain);
  // TRLC-LINKS: REQ-SND-661, REQ-SND-721
  async function isKeptWithItsControls(): Promise<void> {
    setValue(0, 4);
    expect(doc.value).toMatchObject({ saved: false, edited: true });
    // The page is loaded again: the text is compiled once more, and closed before that is done.
    compiled.value = null;
    compiling.value = true;
    await closeDoc();
    expect(drafts.value[0]).toMatchObject({ id: "mine:two", values: { One: 4 } });
    drafts.value = [{ ...drafts.value[0], edited: undefined }];
    localStorage.removeItem(drafts.value[0].key);
    await openDraft(drafts.value[0]);
    await closeDoc(); // again before it ran
    expect(drafts.value.map((d) => d.values)).toEqual([{ One: 4 }]);
  }
  test("is kept with the controls that were turned, although it has not run yet", isKeptWithItsControls);
});
const EDITED = SOURCE.replaceAll("Two", "Three");
const OTHER = SOURCE.replaceAll("Two", "Other").replaceAll("two", "other");
/** Closes the open sound and opens another. */
// TRLC-LINKS: REQ-SND-660
async function openTheOther(): Promise<void> {
  await closeDoc();
  const { info } = await good(OTHER);
  await openSound({ ...(await sound("mine")), id: "mine:other", info, source: OTHER });
  await ready();
}
describe("a step to undo", () => {
  // TRLC-LINKS: REQ-SND-660
  async function changesNoOtherText(): Promise<void> {
    makeLarge();
    const large = doc.value!.source;
    await openTheOther();
    expect(canUndo.value).not.toBe("Make it a large sound");
    undo();
    expect(doc.value).toMatchObject({ id: "mine:other", source: OTHER });
    await closeDoc();
    await openSound({ ...(await sound("mine")), source: large });
    expect(canUndo.value).toBe("Make it a large sound");
    undo();
    expect(doc.value!.source).toBe(SOURCE);
  }
  test("changes the text it was made in, and no other", changesNoOtherText);
  // TRLC-LINKS: REQ-SND-660
  async function changesNoOtherControls(): Promise<void> {
    setValue(0, 4);
    await openTheOther();
    undo();
    expect(values.value).toEqual({});
  }
  test("changes the controls it was made with, and no others", changesNoOtherControls);
  // TRLC-LINKS: REQ-SND-660
  function leavesWhatWasTypedLater(): void {
    makeLarge();
    const large = doc.value!.source;
    edit({ source: `${large}// more` });
    expect(canUndo.value).not.toBe("Make it a large sound");
    edit({ source: large });
    undo();
    expect(doc.value!.source).toBe(SOURCE);
    edit({ source: `${SOURCE}// again` });
    expect(canRedo.value).toBeNull();
  }
  test("does not take away what was typed after it", leavesWhatWasTypedLater);
  // TRLC-LINKS: REQ-SND-660, REQ-SND-715
  async function forgetsTheKeptVersion(): Promise<void> {
    keepB();
    await openTheOther();
    expect(kept.value).toBeNull();
  }
  test("cannot bring the kept version of another sound", forgetsTheKeptVersion);
});
describe("the note that a sound is too big", () => {
  const long = "250000 cycles per block: the limit is 210000";
  beforeEach(async () => {
    vi.spyOn(builds, "buildSound").mockRejectedValue(
      new builds.BuildError([{ severity: "error", line: 0, col: 0, message: long }]),
    );
    await buildDoc();
    expect(tooBig.value).not.toBeNull();
  });
  // TRLC-LINKS: REQ-SND-729
  function goesWithItsText(): void {
    edit({ source: EDITED });
    expect(tooBig.value).toBeNull();
  }
  test("goes when the text is changed", goesWithItsText);
  // TRLC-LINKS: REQ-SND-729
  async function goesWithItsSound(): Promise<void> {
    await openSound({ ...(await sound("mine")), id: "mine:other" });
    expect(tooBig.value).toBeNull();
  }
  test("goes when another sound is opened", goesWithItsSound);
});
describe("the mark that a sound is saved", () => {
  // TRLC-LINKS: REQ-SND-662
  async function afterAnEndInBetween(): Promise<void> {
    const before = doc.value!.base;
    const stored = save();
    await vi.waitFor(() => expect(sounds.value.some((s) => s.source === doc.value!.source)).toBe(true));
    // The text that is kept now, if the page ends here, does not claim that the store has it.
    expect(doc.value).toMatchObject({ saved: false });
    expect(doc.value!.base).toBe(before);
    const s = (await stored)!;
    // The store had it, and the text that comes back does not know: it is the same sound, not a second one.
    doc.value = { ...doc.value!, base: before, saved: false };
    sounds.value = [{ ...s, modified: s.modified + 1 }];
    await save();
    expect(sounds.value).toHaveLength(1);
  }
  test("is not there when the page ends before the store has confirmed it", afterAnEndInBetween);
  // TRLC-LINKS: REQ-SND-662
  async function waitsForTheStore(): Promise<void> {
    store.full = true;
    const s = (await save())!;
    expect(doc.value!.saved).toBe(false);
    await closeDoc();
    expect(drafts.value[0]).toMatchObject({ id: s.id, saved: false });
    store.full = false;
  }
  // TRLC-LINKS: REQ-SND-796
  async function keepsTheControlsOfBothWindows(): Promise<void> {
    const s = (await save())!;
    const theirs = { ...s, values: { One: 3 }, modified: s.modified + 5 };
    sounds.value = [theirs];
    setValue(0, 7);
    const mine = (await save())!;
    expect(mine.id).not.toBe(s.id);
    expect(sounds.value.map((x) => x.values)).toEqual([{ One: 7 }, { One: 3 }]);
    expect(notices.value.at(-1)!.text).toBe("Two was changed in another window. Yours is saved beside it, as Two 2.");
  }
  test("does not hide the controls that another window has set", keepsTheControlsOfBothWindows);
  test("waits for the store, and the text is offered if that fails", waitsForTheStore);
  // TRLC-LINKS: REQ-SND-661
  async function goesWhenAControlIsTurned(): Promise<void> {
    const s = (await save())!;
    expect(doc.value!.saved).toBe(true);
    setValue(0, 4);
    expect(doc.value!.saved).toBe(false);
    await closeDoc();
    expect(sounds.value.find((x) => x.id === s.id)).toMatchObject({ values: { One: 4 } });
  }
  test("goes when a control is turned, and the setting is stored at the end", goesWhenAControlIsTurned);
  // TRLC-LINKS: REQ-SND-661
  async function goesWithTheSound(): Promise<void> {
    const s = (await save())!;
    removeSound(s);
    expect(doc.value!.saved).toBe(false);
    await closeDoc();
    expect(sounds.value.some((x) => x.id === s.id)).toBe(false);
    expect(drafts.value[0]).toMatchObject({ id: s.id, source: s.source });
  }
  test("goes when the sound is deleted, and its text is offered", goesWithTheSound);
  // TRLC-LINKS: REQ-SND-661
  async function keepsWhatWasMeasured(): Promise<void> {
    const s = (await save())!;
    sounds.value = [{ ...s, measured: { cycles: 5, code: 0, state: 0, data: 0 } }];
    setValue(0, 4);
    expect(await save()).toMatchObject({ measured: { cycles: 5 } });
    edit({ source: EDITED });
    expect((await save())!.measured).toBeUndefined();
  }
  test("comes back without a new build when only a control was turned", keepsWhatWasMeasured);
});
describe("the module name of an own sound", () => {
  const named = (title: string, module: string) =>
    setDeclares(doc.value!.source, { name: title, helix_module: module });
  const moduleIn = () => /helix_module "([^"]*)"/.exec(doc.value!.source)![1];
  // TRLC-LINKS: REQ-SND-675
  async function isNotGivenTwice(): Promise<void> {
    sounds.value = [];
    identity.value = { ...identity.value, author: "Ann Lee" }; // without a name each has a word of its own
    await newFrom("drive");
    await ready();
    const first = moduleIn();
    edit({ source: named("Garage Growl", first) });
    await save();
    await newFrom("drive");
    expect(doc.value!.source).toContain('declare name "New Drive"');
    expect(moduleIn()).toBe(`${first}-2`);
    identity.value = { ...identity.value, author: "" };
  }
  test("is not given twice, although the first sound has another name now", isNotGivenTwice);
  // TRLC-LINKS: REQ-SND-675
  async function isNotTheOneOfAReceivedSound(): Promise<void> {
    const theirs = await sound("shared");
    sounds.value = [theirs];
    await newFrom("drive");
    await ready();
    edit({ source: named("Mine", "org.test.two") });
    const stored = await save();
    expect(stored!.info.module).toMatch(/^org\..+\.drive\.mine$/);
    expect(stored!.source).toContain(`helix_module "${stored!.info.module}"`);
    expect(notices.value.at(-1)!.text).toBe(
      `Another sound has the module name org.test.two. This one is stored as ${stored!.info.module}.`,
    );
    await vi.waitFor(() => expect(compiled.value!.info.module).toBe(stored!.info.module));
    expect((await save())!.info.module).toBe(stored!.info.module);
  }
  test("is changed when a received sound has it", isNotTheOneOfAReceivedSound);
  // TRLC-LINKS: REQ-SND-675
  async function staysWithAStoredSound(): Promise<void> {
    sounds.value = [await sound("mine"), await sound("shared")];
    edit({ source: SOURCE.replace("Two controls", "Changed") });
    expect((await save())!.info.module).toBe("org.test.two");
  }
  test("stays with a sound that was stored with it", staysWithAStoredSound);
  // TRLC-LINKS: REQ-SND-677
  async function tellsThePlayersApart(): Promise<void> {
    await newFrom("drive");
    const first = moduleIn();
    expect(first).toMatch(/^org\.player-[0-9a-f]{8}\.drive\./);
    await newFrom("drive");
    expect(moduleIn().split(".")[1]).not.toBe(first.split(".")[1]);
    identity.value = { ...identity.value, author: "Ann Lee" };
    await newFrom("drive");
    expect(moduleIn()).toMatch(/^org\.ann-lee\.drive\./);
    identity.value = { ...identity.value, author: "" };
  }
  test("has the player's name, or a word that no other sound has", tellsThePlayersApart);
});
describe("the player", () => {
  // TRLC-LINKS: REQ-SND-696
  async function isLeftAloneByATextOfAnotherPage(): Promise<void> {
    await closeDoc();
    place.value = "presets";
    subject.value = null;
    await openSound(await sound("mine"));
    await ready();
    expect(subject.value).toBeNull();
    await hearWhenReady();
    expect(subject.value).toMatchObject({ kind: "doc", title: "Two" });
  }
  test("is left alone by a text that is open while another page is shown", isLeftAloneByATextOfAnotherPage);
});
