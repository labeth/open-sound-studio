// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the engine is told of a preset.
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import type { SlotSpec, ToEngine } from "../src/audio/messages.ts";
import type { Sound } from "../src/state/library.ts";
import { good } from "./helpers.ts";

vi.mock("../src/lib/faust.ts", () => import("./faustmock.ts"));
const { place } = await import("../src/state/app.ts");
const { loading, sounds } = await import("../src/state/library.ts");
const { addBlock, block, change, createPreset, part, setParams, toggleBlock, toSnapshot } = await import(
  "../src/state/presets.ts"
);
const { setMix } = await import("../src/pages/presets/partbar.tsx");
const { audition, play, playing, setSubject, starting, subjectOf } = await import("../src/state/listen.ts");
const { hearPreset, silent } = await import("../src/state/rig.ts");

const source = 'declare name "Gain"; declare helix_module "org.test.gain"; process = _*hslider("Gain", 1, 0, 10, 0.1);';
const { info } = await good(source);
const FAUST: Sound = { id: "f", origin: "mine", lang: "faust", info, print: null, presets: [], modified: 0, source };
const C: Sound = { ...FAUST, id: "c", lang: "c", info: { ...info, title: "C", module: "org.test.c" } };
let chain: MockInstance<typeof engine.chain>;
let send: MockInstance<(m: ToEngine) => void>;
// TRLC-LINKS: REQ-SND-749
function aPresetWithOneSound(): void {
  place.value = "library";
  loading.value = "ready";
  sounds.value = [FAUST, C];
  chain = vi.spyOn(engine, "chain").mockReset();
  send = vi.spyOn(engine, "send").mockReset();
  createPreset();
  addBlock(FAUST, 0);
}
beforeEach(aPresetWithOneSound);
/** The chains that the engine got for side A. */
// TRLC-LINKS: REQ-SND-749
function heard(): SlotSpec[][] {
  return chain.mock.calls.flatMap(([side, mods]) => (side === 0 ? [mods] : []));
}
/** What was begun has had its time. */
// TRLC-LINKS: REQ-SND-674
function settle(): Promise<void> {
  return new Promise((done) => setTimeout(done, 20));
}
// TRLC-LINKS: REQ-SND-784, REQ-SND-789
async function thatIsGivenUpAtOnceIsNotPlaying(): Promise<void> {
  const start = vi.spyOn(engine, "start").mockImplementation(async () => engine.onError("too slow", 0));
  await play();
  expect(playing.value).toBe(false);
  start.mockResolvedValue();
  await play();
  expect(playing.value).toBe(true);
  playing.value = false;
}
test("a sound that the engine gives up while it starts is not shown as playing", thatIsGivenUpAtOnceIsNotPlaying);
// TRLC-LINKS: REQ-SND-719
async function theBarSaysThatItStarts(): Promise<void> {
  vi.spyOn(engine, "start").mockResolvedValue();
  const done = audition(FAUST);
  expect(starting.value, "while the sound is compiled").toBe(true);
  await done;
  expect([starting.value, playing.value]).toEqual([false, true]);
  void audition(C);
  expect(starting.value, "nothing starts anew while another one plays").toBe(false);
  playing.value = false;
}
test("the bar says that a sound starts, already while it is compiled", theBarSaysThatItStarts);
describe("the preview of a preset", () => {
  // TRLC-LINKS: REQ-SND-749
  async function beginsAsThePresetIs(): Promise<void> {
    setParams(block.value!, { Gain: 4 });
    toggleBlock(block.value!);
    await hearPreset();
    expect(heard()).toMatchObject([[{ on: false, values: [4] }]]);
  }
  test("begins with the values and switches of the preset", beginsAsThePresetIs);
  // TRLC-LINKS: REQ-SND-744, REQ-SND-749
  async function followsTheSnapshot(): Promise<void> {
    place.value = "presets";
    await vi.waitFor(() => expect(chain).toHaveBeenCalled());
    toSnapshot(1);
    send.mockReset();
    setParams(block.value!, { Gain: 7 });
    expect(send).toHaveBeenCalledWith({ m: "param", side: 0, node: 0, i: 0, v: 7 });
    toggleBlock(block.value!);
    expect(send).toHaveBeenCalledWith({ m: "on", side: 0, node: 0, on: false });
    send.mockReset();
    toSnapshot(0);
    expect(send.mock.calls.flat().filter((x) => x.m !== "strip")).toEqual([
      { m: "on", side: 0, node: 0, on: true },
      { m: "param", side: 0, node: 0, i: 0, v: 1 },
    ]);
    expect(heard()).toHaveLength(1);
  }
  test("follows the snapshot without a new start", followsTheSnapshot);
  // TRLC-LINKS: REQ-SND-749
  async function hasTheMixOfItsPart(): Promise<void> {
    place.value = "presets";
    setMix("guitar", { level: -6, pan: 0.5, mute: true });
    const strip = () => send.mock.calls.flatMap(([x]) => (x.m === "strip" ? [x.strip] : [])).at(-1);
    expect(strip()).toEqual({ level: -6, pan: 0.5, mute: true });
    setSubject(subjectOf("sound", "x", info), []);
    expect(strip()).toEqual({ level: 0, pan: 0, mute: false });
  }
  test("has the mix of its part, and a single sound has none", hasTheMixOfItsPart);
  // TRLC-LINKS: REQ-SND-788
  async function sendsNotesToAPart(): Promise<void> {
    const midi: Sound = { ...FAUST, id: "m", info: { ...info, cls: "midi", module: "org.test.midi" } };
    sounds.value = [FAUST, midi];
    const played = () => chain.mock.calls.at(-1)?.[2];
    change("Keys", (p) => ({ ...p, midi: { ...p.midi, plays: "keys" } }));
    part.value = "keys";
    addBlock(FAUST, 0);
    setParams(block.value!, { Gain: 3 });
    setMix("keys", { level: -6 });
    part.value = "guitar";
    await hearPreset();
    expect(played()).toBeUndefined(); // nothing in the chain sends notes
    addBlock(midi, 1);
    await hearPreset();
    expect(played()).toMatchObject({ mods: [{ on: true, values: [3] }], strip: { level: -6 } });
    place.value = "presets";
    setMix("keys", { level: -9 });
    await vi.waitFor(() => expect(played()).toMatchObject({ strip: { level: -9 } }));
    change("Nothing", (p) => ({ ...p, midi: { ...p.midi, plays: null } }));
    await vi.waitFor(() => expect(played()).toBeUndefined());
  }
  test("has the part that a guitar-to-MIDI sound plays, with its values and its mix", sendsNotesToAPart);
  // TRLC-LINKS: REQ-SND-749
  async function saysWhatItCannotPlay(): Promise<void> {
    addBlock(C, 1);
    const { key } = block.value!;
    await hearPreset();
    expect(heard()).toMatchObject([[{ on: true }]]);
    expect(silent.value[key]).toBe("The studio cannot play this sound yet. You hear it on the unit.");
    toggleBlock(block.value!);
    createPreset();
    addBlock(FAUST, 0);
    await hearPreset();
    expect(silent.value, "of another preset").toEqual({});
  }
  test("leaves out what it cannot play, and says so", saysWhatItCannotPlay);
  // TRLC-LINKS: REQ-SND-674
  async function waitsForTheLibrary(): Promise<void> {
    loading.value = "loading";
    sounds.value = [];
    place.value = "presets";
    await settle();
    expect(heard()).toEqual([]);
    sounds.value = [FAUST];
    loading.value = "ready";
    await vi.waitFor(() => expect(heard()).toMatchObject([[{ on: true, values: [1] }]]));
    expect(silent.value).toEqual({});
  }
  test("waits for sounds that the library has yet to bring", waitsForTheLibrary);
  // TRLC-LINKS: REQ-SND-674
  async function takesALateSound(): Promise<void> {
    sounds.value = [];
    place.value = "presets";
    await vi.waitFor(() => expect(Object.values(silent.value)).toEqual(["This sound is not in your library."]));
    sounds.value = [FAUST];
    await vi.waitFor(() => expect(heard().at(-1)).toMatchObject([{ on: true }]));
    expect(silent.value).toEqual({});
  }
  test("has a sound as soon as it comes to the library", takesALateSound);
});

// TRLC-LINKS: REQ-SND-997
async function practiceIsQuiet(): Promise<void> {
  const { playOrStop } = await import("../src/state/here.ts");
  place.value = "library";
  playing.value = true;
  place.value = "unit";
  expect(playing.value).toBe(true);
  place.value = "practice";
  expect(playing.value).toBe(false);
  vi.spyOn(engine, "start").mockResolvedValue();
  await play(); // a sound that was compiled until now
  expect(playing.value).toBe(false);
  playing.value = true; // the clicks of a run
  await playOrStop();
  expect(playing.value).toBe(true);
  playing.value = false;
  await playOrStop();
  expect(playing.value).toBe(false);
  place.value = "presets";
  expect(playing.value).toBe(false);
}
test("a sound plays on from page to page, but not while practising", practiceIsQuiet);
