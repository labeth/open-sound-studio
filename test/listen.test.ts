// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import type { Phrase, ToEngine } from "../src/audio/messages.ts";
import { phrase } from "../src/audio/phrases.ts";
import { notices } from "../src/state/app.ts";
import { bypass, match, type Subject, setSubject, side } from "../src/state/listen.ts";
import { midiEvent } from "../src/state/midi.ts";
import { chooseSource, source } from "../src/state/source.ts";

let send: MockInstance<(m: ToEngine) => void>;
let sent: MockInstance<(p: Phrase | null) => void>;
// TRLC-LINKS: REQ-SND-701
function nothingSent(): void {
  send = vi.spyOn(engine, "send").mockReset();
  sent = vi.spyOn(engine, "phrase").mockReset();
}
beforeEach(nothingSent);
// TRLC-LINKS: REQ-SND-711
function hear(id: string, cls: Subject["cls"], instrument: boolean): void {
  setSubject({ kind: "sound", id, title: id, cls, instrument, drums: [] }, []);
}
describe("what the engine is told", () => {
  // TRLC-LINKS: REQ-SND-711
  function theSourceThatSuits(): void {
    hear("a", "synth", true);
    expect(source.value).toBe("arp");
    expect(sent).toHaveBeenLastCalledWith(phrase("arp"));
    hear("b", "dynamics", false);
    expect(source.value).toBe("beat");
    hear("c", "drums", true);
    expect(source.value).toBe("groove");
  }
  test("the source that suits the class of the sound", theSourceThatSuits);
  // TRLC-LINKS: REQ-SND-711, REQ-SND-791
  async function singleNotesForAString(): Promise<void> {
    const guitar = {
      kind: "preset" as const,
      title: "x",
      cls: null,
      instrument: false,
      drums: [],
    } satisfies Partial<Subject>;
    setSubject({ ...guitar, id: "p/guitar" }, []);
    await chooseSource("chords");
    setSubject({ ...guitar, id: "p/guitar", follows: "lead" }, []);
    expect(source.value).toBe("lead");
    expect(notices.value.at(-1)).toMatchObject({
      tone: "info",
      text: "Guitar lead plays now, because this sound follows one string at a time.",
      action: { label: "Back to Guitar chords" },
    });
    notices.value.at(-1)!.action!.run();
    setSubject({ ...guitar, id: "p/guitar", follows: "lead" }, []);
    expect(source.value).toBe("chords");
    await chooseSource("bass");
    setSubject({ ...guitar, id: "q/guitar", follows: "lead" }, []);
    expect(source.value).toBe("bass");
  }
  // TRLC-LINKS: REQ-SND-712, REQ-SND-791
  async function theirOwnSoundStays(id: "live" | "file"): Promise<void> {
    vi.spyOn(engine, "openLive").mockResolvedValue();
    await chooseSource(id);
    const told = notices.value.length;
    setSubject({ kind: "preset", id, title: id, cls: null, instrument: false, drums: [], follows: "lead" }, []);
    expect(source.value).toBe(id);
    expect(notices.value.length).toBe(told);
  }
  test.each(["live", "file"] as const)("the player's own sound stays: %s", theirOwnSoundStays);
  test("single notes for a sound that follows a string, unless the player chose others", singleNotesForAString);
  // TRLC-LINKS: REQ-SND-715
  function theSideTheMatchAndTheDryInput(): void {
    side.value = 1;
    expect(send).toHaveBeenLastCalledWith({ m: "side", side: 1 });
    match.value = !match.value;
    expect(send).toHaveBeenLastCalledWith({ m: "match", on: match.value });
    bypass.value = true;
    expect(send).toHaveBeenLastCalledWith({ m: "bypass", on: true });
  }
  test("the side, the matching and the dry input", theSideTheMatchAndTheDryInput);
  // TRLC-LINKS: REQ-SND-715
  function anotherSoundBeginsOnSideA(): void {
    side.value = 1;
    hear("d", "drive", false);
    expect([side.value, bypass.value]).toEqual([0, false]);
  }
  test("another sound begins on side A, not dry", anotherSoundBeginsOnSideA);
});
describe("a MIDI message", () => {
  // TRLC-LINKS: REQ-SND-713
  function isRead(_: string, bytes: number[], event: unknown): void {
    expect(midiEvent(bytes)).toEqual(event);
  }
  test.each([
    ["a note", [0x93, 60, 127], { t: "on", note: 60, vel: 1 }],
    ["the end of a note", [0x83, 60, 64], { t: "off", note: 60 }],
    ["a note without velocity, which ends it", [0x90, 60, 0], { t: "off", note: 60 }],
    ["the wheel in the middle", [0xe0, 0, 64], { t: "bend", semitones: 0 }],
    ["the wheel down", [0xe0, 0, 0], { t: "bend", semitones: -2 }],
    ["the sustain pedal", [0xb0, 64, 127], { t: "sustain", on: true }],
    ["the modulation wheel", [0xb0, 1, 127], { t: "mod", value: 1 }],
    ["another controller", [0xb0, 74, 127], { t: "control", n: 74, value: 1 }],
    ["the pressure of the keyboard", [0xd0, 127], { t: "control", n: 128, value: 1 }],
    ["all notes off", [0xb0, 123, 0], { t: "panic" }],
    ["a mode of the keyboard, which is not for a sound", [0xb0, 122, 127], undefined],
    ["the clock, which is not for a sound", [0xf8], undefined],
  ])("is read: %s", isRead);
});
