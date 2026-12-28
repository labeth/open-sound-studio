// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import type { ToEngine } from "../src/audio/messages.ts";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import type { SoundClass } from "../src/lib/ohx.ts";
import { clearFilters, cls, kinds, order, query, readyFound, shown, tag, tags } from "../src/state/browse.ts";
import { db } from "../src/state/db.ts";
import { here } from "../src/state/here.ts";
import { type Sound, selectedId, sounds, valuesOf } from "../src/state/library.ts";
import { playing, setSubject, subject, subjectOf } from "../src/state/listen.ts";
import { loadNotes, takeNote } from "../src/state/notes.ts";
import {
  choose,
  forgetSettings,
  leaveUnlisted,
  put,
  settingsHere,
  setValue,
  valuesHere,
} from "../src/state/selection.ts";
import { undo } from "../src/state/undo.ts";
import { good } from "./helpers.ts";

const { info: BASE } = await good('process = _*hslider("[1]One", 1, 0, 10, 0.1) + hslider("[2]Two", 0, 0, 10, 0.1);');
interface Card {
  kind: SoundClass;
  tags: string[];
  modified: number;
}
// TRLC-LINKS: REQ-SND-718
function sound(title: string, c: Card): Sound {
  const info: ModuleInfo = { ...BASE, title, cls: c.kind, tags: c.tags, module: `org.test.${title}` };
  return { id: title, origin: "library", lang: "faust", info, print: null, presets: [], modified: c.modified };
}
const ALL = [
  sound("Warm Echo", { kind: "delay", tags: ["tape"], modified: 1 }),
  sound("Fuzz", { kind: "drive", tags: ["vintage"], modified: 3 }),
  sound("Boost", { kind: "drive", tags: ["clean"], modified: 2 }),
];
// TRLC-LINKS: REQ-SND-718
function titles(): string[] {
  return shown.value.map((s) => s.info.title);
}
// TRLC-LINKS: REQ-SND-718
function threeSounds(): void {
  sounds.value = ALL;
  order.value = "class";
  clearFilters();
}
beforeEach(threeSounds);
describe("the list of sounds", () => {
  // TRLC-LINKS: REQ-SND-718
  function hasThreeOrders(): void {
    expect(titles()).toEqual(["Boost", "Fuzz", "Warm Echo"]);
    order.value = "recent";
    expect(titles()).toEqual(["Fuzz", "Boost", "Warm Echo"]);
    sounds.value = [...ALL, sound("Amp", { kind: "utility", tags: [], modified: 0 })];
    order.value = "name";
    expect(titles()).toEqual(["Amp", "Boost", "Fuzz", "Warm Echo"]);
  }
  test("is in the order of kinds, of names or of change", hasThreeOrders);
  // TRLC-LINKS: REQ-SND-718
  function isFiltered(): void {
    tag.value = "vintage";
    expect(titles()).toEqual(["Fuzz"]);
    clearFilters();
    cls.value = "delay";
    expect(titles()).toEqual(["Warm Echo"]);
    clearFilters();
    query.value = "clean drive";
    expect(titles()).toEqual(["Boost"]);
  }
  test("is filtered by tag, by kind and by words", isFiltered);
  // TRLC-LINKS: REQ-SND-684
  function understandsStylesAndSlips(): void {
    sounds.value = [...ALL, sound("Singer", { kind: "amp", tags: ["lead"], modified: 0 })];
    const found: Record<string, string[]> = {
      solo: ["Singer"], // a style, by a tag
      fuz: ["Fuzz"], // the beginning
      bosot: ["Boost"],
      vintgae: ["Fuzz"],
      "warm ehco": ["Warm Echo"],
      xyz: [],
      boots: ["Boost"],
      hello: [],
    };
    for (const [words, those] of Object.entries(found)) {
      query.value = words;
      expect(titles(), words).toEqual(those);
    }
  }
  test("understands styles of music and slips of the finger", understandsStylesAndSlips);
  // TRLC-LINKS: REQ-SND-684, REQ-SND-777
  function hasReadyPresetsBesideIt(): void {
    query.value = "tight";
    expect(readyFound.value.map((r) => r.name)).toEqual(["Tight Riff"]);
    cls.value = "drive";
    expect(readyFound.value).toEqual([]);
  }
  test("has the ready presets with the words beside it", hasReadyPresetsBesideIt);
  // TRLC-LINKS: REQ-SND-718
  function countsWhatItOffers(): void {
    expect([...kinds.value]).toEqual([
      ["delay", 1],
      ["drive", 2],
    ]);
    cls.value = "drive";
    expect(tags.value).toEqual(["clean", "vintage"]);
  }
  test("counts the kinds, and offers the tags of the chosen one", countsWhatItOffers);
});
describe("a control in the library", () => {
  let send: MockInstance<(m: ToEngine) => void>;
  // TRLC-LINKS: REQ-SND-719
  function nothingSent(): void {
    send = vi.spyOn(engine, "send").mockReset();
  }
  beforeEach(nothingSent);
  // TRLC-LINKS: REQ-SND-705, REQ-SND-719
  function movesTheSoundThatPlays(): void {
    const s = ALL[1];
    setSubject(subjectOf("sound", s.id, s.info), []);
    setValue(s, 1, 6);
    expect(valuesHere(s)).toEqual([1, 6]);
    expect(send).toHaveBeenLastCalledWith({ m: "param", side: 0, node: 0, i: 1, v: 6 });
    undo();
    expect(valuesHere(s)).toEqual([1, 0]);
  }
  test("moves the sound that plays, and goes back with undo", movesTheSoundThatPlays);
  // TRLC-LINKS: REQ-SND-719
  function leavesAnotherSoundAlone(): void {
    setSubject(subjectOf("sound", ALL[1].id, ALL[1].info), []);
    send.mockReset();
    put(ALL[2], [5, 5]);
    expect(send).not.toHaveBeenCalled();
  }
  test("leaves another sound that plays alone", leavesAnotherSoundAlone);
});
// TRLC-LINKS: REQ-SND-679
function choosingTurnsThePlayButton(): void {
  const [echo, fuzz] = ALL;
  setSubject(subjectOf("sound", echo.id, echo.info), []);
  playing.value = true;
  choose(echo);
  expect(subject.value?.id).toBe(echo.id);
  playing.value = false;
  choose(fuzz);
  expect([subject.value, here.value?.title]).toEqual([null, "Fuzz"]);
}
test("while nothing plays, the play button is about the sound that was chosen last", choosingTurnsThePlayButton);
// TRLC-LINKS: REQ-SND-680
async function settingsAreKept(): Promise<void> {
  const s = ALL[1];
  const written = vi.spyOn(db, "put").mockResolvedValue();
  put(ALL[2], valuesOf(ALL[2].info));
  setValue(s, 1, 4);
  expect(settingsHere(s)).toEqual({ Two: 4 });
  expect(written).toHaveBeenLastCalledWith("kv", "settings", { Fuzz: { Two: 4 } });
  takeNote("settings", { Fuzz: { One: 7, Gone: 1 } });
  expect(valuesHere(s)).toEqual([7, 0]);
  vi.spyOn(db, "get").mockResolvedValue({ Fuzz: { Two: 3 } });
  await loadNotes();
  expect(valuesHere(s)).toEqual([1, 3]);
}
test("the settings of a sound are kept by the names of its controls", settingsAreKept);
// TRLC-LINKS: REQ-SND-680, REQ-SND-721
function anOwnSoundIsAsItWasSaved(): void {
  const own: Sound = { ...ALL[0], id: "own", origin: "mine", values: { One: 7 } };
  expect(valuesHere(own), "as it was saved").toEqual([7, 0]);
  put(own, [1, 0]);
  expect(valuesHere(own), "back at the start, by hand").toEqual([1, 0]);
  put(own, [7, 0]);
  expect(settingsHere(own)).toBe(own.values);
  put(own, [3, 0]);
  forgetSettings("own");
  expect(valuesHere(own), "saved anew").toEqual([7, 0]);
}
test("an own sound has the settings in the library that it was saved with", anOwnSoundIsAsItWasSaved);
// TRLC-LINKS: REQ-SND-718
function whatIsNotListedIsLetGo(): void {
  clearFilters();
  sounds.value = ALL;
  selectedId.value = ALL[1].id;
  leaveUnlisted();
  expect(selectedId.value).toBe(ALL[1].id);
  cls.value = "delay";
  leaveUnlisted();
  expect(selectedId.value).toBeNull();
}
test("a sound that another kind hides is not the chosen one any more", whatIsNotListedIsLetGo);
