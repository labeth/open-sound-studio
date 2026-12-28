// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Two different sounds can have the same module name: here, in a preset and on the unit.
import { beforeEach, describe, expect, test } from "vitest";
import { controlsOf } from "../src/lib/presetfile.ts";
import type { RemoteItem } from "../src/lib/records.ts";
import { type Sound, sounds } from "../src/state/library.ts";
import { fileOf, isOf, namesake, placed, setPlaced, thereOf } from "../src/state/placed.ts";
import {
  addBlock,
  createPreset,
  namedAlike,
  needOf,
  onUnit,
  part,
  preset,
  presetFile,
  soundOf,
  takeNamed,
} from "../src/state/presets.ts";
import { undo } from "../src/state/undo.ts";
import { items } from "../src/state/unit.ts";
import { good } from "./helpers.ts";

const { info } = await good('declare helix_module "org.test.same"; process = _*hslider("Gain", 1, 0, 10, 0.1);');
const MODULE = info.module;
const SOUND = { lang: "faust", print: null, presets: [], modified: 0 } as const;
// TRLC-LINKS: REQ-SND-658
function sound(id: string, origin: Sound["origin"]): Sound {
  const measured = { cycles: 1000, code: 0, state: 0, data: 0 };
  return { ...SOUND, presets: [], id, origin, info: { ...info, title: id }, measured };
}
const [mine, second, shipped] = [sound("my:1", "mine"), sound("my:2", "mine"), sound("lib:same", "library")];
/** A file on the unit whose sound has the name that all of them have. */
// TRLC-LINKS: REQ-SND-658
function file(id: string): RemoteItem {
  const itsSound = { module: MODULE, version: "1.0.0", cls: "drive", cycles: 7000 };
  return { id, kind: 1, size: 100, name: `file ${id}`, uses: 0, sound: itsSound } as unknown as RemoteItem;
}
// TRLC-LINKS: REQ-SND-658
function first() {
  return preset.value!.blocks[0];
}
// TRLC-LINKS: REQ-SND-658
function itemInFile(): string | undefined {
  type File = { parts: { guitar: { blocks: { item?: string }[] } } };
  return (JSON.parse(presetFile(preset.value!)) as File).parts.guitar.blocks[0].item;
}

// TRLC-LINKS: REQ-SND-658
function anEmptyPreset(): void {
  sounds.value = [mine, second, shipped];
  items.value = [];
  placed.value = {};
  part.value = "guitar";
  createPreset();
}
beforeEach(anEmptyPreset);

describe("of sounds with one module name", () => {
  // TRLC-LINKS: REQ-SND-658
  function theChosenOneIsPlayed(): void {
    addBlock(second, 0);
    addBlock(mine, 1);
    expect(preset.value!.blocks.map((b) => soundOf(b)?.id)).toEqual(["my:2", "my:1"]);
  }
  test("the one that was chosen is played", theChosenOneIsPlayed);
  // TRLC-LINKS: REQ-SND-658
  function aFileThatGivesOnlyTheNameMeansTheLibrary(): void {
    expect(soundOf({ module: MODULE })?.id).toBe("lib:same");
    sounds.value = [mine, second];
    expect(soundOf({ module: MODULE })?.id).toBe("my:1");
  }
  test("a file that gives only the name means that of the library", aFileThatGivesOnlyTheNameMeansTheLibrary);
  // TRLC-LINKS: REQ-SND-658
  function anItemThatWasSentFromHereSaysWhichOne(): void {
    setPlaced("aa", "my:2");
    expect(soundOf({ module: MODULE, item: "aa" })?.id).toBe("my:2");
    sounds.value = [...sounds.value, sound("file:bb", "shared")];
    expect(soundOf({ module: MODULE, item: "bb" })?.id).toBe("file:bb");
  }
  test("an item that was sent or received here says which one", anItemThatWasSentFromHereSaysWhichOne);
});

describe("a file on the unit", () => {
  // TRLC-LINKS: REQ-SND-658
  function isTheSoundItWasMadeOf(): void {
    items.value = [file("aa")];
    setPlaced("aa", "my:2");
    expect([thereOf("my:2")?.id, thereOf("my:1"), thereOf("lib:same")]).toEqual(["aa", undefined, undefined]);
    expect([namesake(MODULE, "my:2"), namesake(MODULE, "my:1")?.id]).toEqual([undefined, "aa"]);
    expect([isOf(file("cc"), "file:cc"), namesake("")]).toEqual([true, undefined]);
  }
  test("is the sound that it was made of, not one of the same name", isTheSoundItWasMadeOf);
  // TRLC-LINKS: REQ-SND-658, REQ-SND-733
  function doesNotLendItsSizeToANamesake(): void {
    items.value = [file("aa")];
    expect(needOf(mine).cycles).toBe(1000);
    setPlaced("aa", "my:1");
    expect(needOf(mine).cycles).toBe(7000);
  }
  test("does not lend its size to a sound of the same name", doesNotLendItsSizeToANamesake);
  // TRLC-LINKS: REQ-SND-658
  function thatThePresetNamesIsMeant(): void {
    addBlock(mine, 0);
    items.value = [file("aa"), file("bb")];
    expect(fileOf({ ...first(), item: "bb" }, mine)?.id).toBe("bb");
  }
  test("that the preset names is meant, whatever else is there", thatThePresetNamesIsMeant);
});

describe("a new block", () => {
  // TRLC-LINKS: REQ-SND-691
  function namesTheControlsOfItsSound(): void {
    addBlock(mine, 0);
    expect(preset.value!.blocks[0].controls).toEqual(controlsOf(mine.info));
    expect(controlsOf(mine.info)).not.toEqual([]);
  }
  test("names the controls of its sound, for the day when that is gone", namesTheControlsOfItsSound);
});
describe("when only the name fits", () => {
  // TRLC-LINKS: REQ-SND-658
  function thePresetDoesNotTakeTheFile(): void {
    addBlock(mine, 0);
    items.value = [file("aa")];
    expect([onUnit(first()), namedAlike(first())?.id, itemInFile()]).toEqual([undefined, "aa", undefined]);
  }
  test("the preset does not take the file by itself", thePresetDoesNotTakeTheFile);
  // TRLC-LINKS: REQ-SND-658, REQ-SND-722
  function thePlayerSaysThatItIsMeant(): void {
    addBlock(mine, 0);
    addBlock(mine, 0);
    items.value = [file("aa")];
    takeNamed(first());
    expect(preset.value!.blocks.map((b) => b.item)).toEqual(["aa", "aa"]);
    expect([namedAlike(first()), itemInFile()]).toEqual([undefined, "aa"]);
    undo();
    expect(namedAlike(first())?.id).toBe("aa");
  }
  test("the player says that it is meant, for all its places, and can undo it", thePlayerSaysThatItIsMeant);
});
