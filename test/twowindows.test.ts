// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Steps to undo, when another window of the studio changes the same preset, sound or data.
import { beforeEach, describe, expect, test } from "vitest";
import { type DataItem, KIND_IR } from "../src/lib/dataitem.ts";
import { LIMITS } from "../src/lib/limits.ts";
import { dataItems, removeData, takeData } from "../src/state/data.ts";
import { removeSound, type Sound, sounds, takeSound } from "../src/state/library.ts";
import { change, createPreset, preset, presets, removePreset, takePreset } from "../src/state/presets.ts";
import { canRedo, canUndo, redo, undo } from "../src/state/undo.ts";

beforeEach(() => {
  presets.value = [];
  sounds.value = [];
  createPreset();
});
const rename = (name: string) => change("Rename", (p) => ({ ...p, name }));
/** Another window stores the preset with a new name. */
// TRLC-LINKS: REQ-SND-664
function elsewhere(name: string): void {
  const p = preset.value!;
  takePreset(p.id, { ...p, name, modified: p.modified + 10 });
}
describe("a preset that another window has changed", () => {
  // TRLC-LINKS: REQ-SND-664
  function isNotSetBack(): void {
    rename("Mine");
    elsewhere("Theirs");
    expect(canUndo.value).toBeNull();
    undo();
    expect(preset.value!.name).toBe("Theirs");
    rename("Mine again");
    expect(canUndo.value).toBe("Rename");
    undo();
    expect(preset.value!.name).toBe("Theirs");
    expect(canUndo.value).toBeNull();
  }
  test("is not set back to what it was before that", isNotSetBack);
  // TRLC-LINKS: REQ-SND-664
  function isNotRemoved(): void {
    elsewhere("Theirs");
    undo();
    expect(presets.value.map((p) => p.name)).toEqual(["Theirs"]);
  }
  test("is not removed by undoing that it was made", isNotRemoved);
  // TRLC-LINKS: REQ-SND-664
  function isNotReplacedWhenItIsBack(): void {
    const p = preset.value!;
    removePreset(p);
    expect(canUndo.value).toBe("Delete New preset");
    takePreset(p.id, { ...p, name: "Theirs", modified: p.modified + 10 });
    expect(canUndo.value).toBeNull();
    undo();
    expect(presets.value.map((x) => x.name)).toEqual(["Theirs"]);
  }
  test("is not replaced when it is there again", isNotReplacedWhenItIsBack);
});
// TRLC-LINKS: REQ-SND-660, REQ-SND-664
function changesInOneMoment(): void {
  rename("One");
  rename("Two");
  undo();
  undo();
  expect(preset.value!.name).toBe("New preset");
  redo();
  redo();
  expect(preset.value!.name).toBe("Two");
  undo();
  undo();
  undo();
  expect(preset.value).toBeNull();
  redo();
  expect(preset.value!.name).toBe("New preset");
  expect(canRedo.value).toBe("Rename");
}
test("steps in one window go all the way back and forth", changesInOneMoment);
// TRLC-LINKS: REQ-SND-664
function soundsAndData(): void {
  const s = { id: "my:a", origin: "mine", modified: 1, info: { title: "A" } } as Sound;
  sounds.value = [s];
  removeSound(s);
  takeSound(s.id, { ...s, modified: 2 });
  expect(canUndo.value).not.toBe("Delete A");
  const d = { id: "d", kind: KIND_IR, name: "Room", bytes: new Uint8Array(), cycles: LIMITS.response } as DataItem;
  takeData(d.id, d);
  removeData(d);
  expect(canUndo.value).toBe("Delete Room");
  undo();
  expect(dataItems.value).toEqual([d]);
  redo();
  takeData(d.id, d);
  expect(canUndo.value).not.toBe("Delete Room");
}
test("a deleted sound or impulse response that is there again is left as it is", soundsAndData);
