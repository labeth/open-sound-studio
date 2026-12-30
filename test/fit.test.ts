// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { KIND_IR, KIND_MODEL } from "../src/lib/dataitem.ts";
import type { SoundSize } from "../src/lib/faustui.ts";
import {
  fit as fitIn,
  fullness,
  type Items,
  itemsNeed,
  mixes,
  moveToFit,
  type Need,
  NO_ITEMS,
  permille,
  secondRun,
  share,
  takesMean,
} from "../src/lib/fit.ts";
import { type Limits, readLimits } from "../src/lib/limits.ts";

/** Round numbers of the test's own, so that a new measurement of the engine changes no test. */
const L: Limits = {
  block: 300_000,
  engine: [40_000, 10_000],
  room: [200_000, 180_000],
  most: 200_000,
  each: 0,
  mixed: 0,
  models: 1,
  responses: 2,
  response: 0,
  code: 1000,
  internal: 2000,
  moved: 0,
  sound: { cycles: 1, code: 1, internal: 1, large: 1 },
  file: {
    controlMost: 1,
    controlParts: 1,
    uiBytes: 1,
    settingsBytes: 1,
    settingsMost: 1,
    versionMost: 1,
  },
  tools: [
    { name: "tuner", dsp: 0, cycles: 20_000 },
    { name: "looper", dsp: 1, cycles: 20_000 },
  ],
};
const fit = (chains: Need[][], l = L) => fitIn(chains, l);
let n = 0;
const s = (cycles: number, size: SoundSize = "normal", io: Need["io"] = [2, 2]): Need => ({
  key: `k${n++}`,
  cycles,
  module: `m${n}`,
  memory: { code: 10, state: 10, data: 10 },
  size,
  io,
  items: NO_ITEMS,
  single: false,
});
/** A figure that changes no sum: 0 is a sound that nobody has measured. */
const FREE = 1e-12;
describe("what fits into the unit", () => {
  // TRLC-LINKS: REQ-SND-733
  function soundsAreSpreadOverBothDsps(): void {
    const f = fit([[s(120_000), s(120_000)], [], []]);
    expect(f.ok).toBe(true);
    expect(Math.min(...f.used)).toBeGreaterThan(0.5);
  }
  test("sounds are spread over both DSPs", soundsAreSpreadOverBothDsps);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-742
  function tooMuchNamesTheSoundsOfWhichOneIsEnoughSmallestFirst(): void {
    const [small, a, b, c] = [s(5_000), s(150_000), s(170_000), s(140_000)];
    const f = fit([[a, small, b], [c], []]);
    expect(f.ok).toBe(false);
    expect(f.remove).toEqual([c, a, b].map((x) => x.key)); // not the small one
  }
  test(
    "too much names the sounds of which one is enough, smallest first",
    tooMuchNamesTheSoundsOfWhichOneIsEnoughSmallestFirst,
  );
  // TRLC-LINKS: REQ-SND-733
  function aSoundWithoutAFigureMakesTheResultALowerBound(): void {
    const f = fit([[s(0), s(10)], [], []]);
    expect(f).toMatchObject({ unknown: 1, ok: true });
    expect(Math.max(...f.used)).toBeGreaterThanOrEqual(0.5); // the unit counts 100,000 cycles for it
    expect(fit([[s(0), s(0), s(0), s(0)], [], []]).ok).toBe(false);
  }
  // TRLC-LINKS: REQ-SND-978
  function onlyWhatIsMeasuredCanBeTooMuchForSure(): void {
    const sure = (...l: number[]) => fit([l.map((n) => s(n)), [], []]).sure;
    expect(sure(0, 0, 0, 0)).toBe(false);
    expect(sure(0, 0)).toBe(true); // it fits even with the guess
    expect(sure(150_000, 0, 150_000)).toBe(false);
    expect(sure(150_000, 0, 150_000, 150_000)).toBe(true);
    expect(fit([[s(0, "unit"), s(0)], [], []])).toMatchObject({ ok: false, sure: true });
  }
  test("only what is measured can be too much for sure", onlyWhatIsMeasuredCanBeTooMuchForSure);
  test("a sound without a figure makes the result a lower bound", aSoundWithoutAFigureMakesTheResultALowerBound);
  // TRLC-LINKS: REQ-SND-733
  function aSoundThatNobodyHasTakesNothing(): void {
    const gone = { ...s(0), absent: true };
    expect(fit([[gone, gone, gone, gone, s(150_000)], [], []])).toMatchObject({ unknown: 4, ok: true });
  }
  test("a sound that nobody has takes nothing, as on the unit", aSoundThatNobodyHasTakesNothing);
  // TRLC-LINKS: REQ-SND-733
  function aLargeSoundHasADspForItselfAndEffectsRunOnTheOther(): void {
    expect(fit([[], [s(190_000, "large"), s(170_000)], []]).ok).toBe(true);
    expect(fit([[], [s(190_000, "large"), s(185_000)], []]).ok).toBe(false);
    expect(fit([[s(1_000)], [s(170_000, "large"), s(1_000)], []]).ok).toBe(true);
    // (the cycles of these would fit; each needs a DSP, and there are two)
    expect(fit([[s(1_000)], [s(1_000, "large")], [s(1_000, "large")]]).ok).toBe(false);
  }
  test(
    "a large sound has a DSP for itself, and effects run on the other",
    aLargeSoundHasADspForItselfAndEffectsRunOnTheOther,
  );
  // TRLC-LINKS: REQ-SND-733, REQ-SND-742
  function aWholeUnitSoundFitsAloneOnly(): void {
    const [piano, echo] = [s(130_000, "unit"), s(1_000)];
    expect(fit([[], [piano], []])).toMatchObject({ ok: true, used: [0.65, 130 / 180] });
    expect(fit([[], [s(181_000, "unit")], []]).ok).toBe(false);
    expect(fit([[], [piano, echo], []])).toMatchObject({ ok: false, remove: [echo.key, piano.key] });
  }
  test("a whole-unit sound fits alone only", aWholeUnitSoundFitsAloneOnly);
  // TRLC-LINKS: REQ-SND-733
  function anEmptyPresetUsesNothing(): void {
    const plays = { models: 0, responses: 0 };
    expect(fit([[], [], []])).toEqual({
      plays,
      used: [0, 0],
      ok: true,
      sure: true,
      over: null,
      unknown: 0,
      remove: [],
      without: [],
    });
  }
  test("an empty preset uses nothing", anEmptyPresetUsesNothing);
  // TRLC-LINKS: REQ-SND-733
  function aSizeIsAShareOfTheDspWithTheMostRoom(): void {
    expect(share(100_000, L)).toBe(0.5);
  }
  test("a size is a share of the DSP with the most room", aSizeIsAShareOfTheDspWithTheMostRoom);
  // TRLC-LINKS: REQ-SND-733
  function theBlocksOfAChainStayInOrder(): void {
    // Only the first on DSP 1 and the last two on DSP 2 would hold, or the other way round: not 1 and 3.
    expect(fit([[s(100_000), s(170_000), s(100_000)], [], []]).ok).toBe(false);
    expect(fit([[s(100_000), s(100_000), s(170_000)], [], []]).ok).toBe(true);
  }
  test("a chain is cut once: its first blocks on DSP 1, the rest on DSP 2", theBlocksOfAChainStayInOrder);
  // TRLC-LINKS: REQ-SND-733
  function aMonoEffectInAStereoSignalRunsTwice(): void {
    const mono = s(150_000, "normal", [1, 1]);
    expect(fit([[mono], [], []]).used).toContain(0.75);
    expect(fit([[s(FREE, "normal", [1, 2]), mono], [], []]).used).toContain(1.5);
  }
  test("a mono effect in a stereo signal runs twice", aMonoEffectInAStereoSignalRunsTwice);
  // TRLC-LINKS: REQ-SND-733
  function theWorkAroundASoundCounts(): void {
    const l = { ...L, room: [100_000, 100_000] as const, each: 1_000, mixed: 2_000, moved: 4_000 };
    const most = (chains: Need[][]) => Math.round(Math.max(...fit(chains, l).used) * 100_000);
    // (on DSP 2; on DSP 1 it would be 55 000)
    expect(most([[], [s(50_000)], []])).toBe(51_000);
    // DSP 1 has the large sound for itself, the other two are on DSP 2.
    const last = (io: Need["io"]) => most([[s(FREE, "large"), s(10_000), s(10_000, "normal", io)], [], []]);
    expect([last([2, 2]), last([1, 2]), last([1, 1])]).toEqual([22_000, 24_000, 33_000]);
    expect(secondRun(s(10_000), l)).toBe(33_000 - 24_000);
    expect(permille([0.5, 0], l)).toEqual([300, 33]);
    expect([0.994, 1, 1.001].map(fullness)).toEqual(["99%", "100%", "101%"]);
    expect(most([[], [s(50_000, "unit")], []])).toBe(55_000); // DSP 1: its signal goes over to DSP 2
  }
  test("the work of the unit around each sound counts", theWorkAroundASoundCounts);
  const MODEL = itemsNeed([{ kind: KIND_MODEL, cycles: 60_000 }]);
  const RESPONSE = itemsNeed([{ kind: KIND_IR, cycles: 20_000 }]);
  // TRLC-LINKS: REQ-SND-768
  function theItemsOfASoundCount(): void {
    const plays = (items: Items, io?: Need["io"]): Need => ({ ...s(100_000, "normal", io), items });
    expect(fit([[plays(MODEL)], [], []]).used).toContain(0.8);
    expect(fit([[], [{ ...s(100_000, "unit"), items: MODEL }], []]).used).toEqual([0.8, 160 / 180]);
    // One output for two channels: it runs twice, each with the response.
    expect(fit([[s(FREE, "large"), s(FREE), plays(RESPONSE, [1, 1])], [], []]).used).toContain(240 / 180);
    // One that takes a model gets them mixed instead.
    const amp = { ...plays(MODEL, [1, 1]), single: true };
    expect(fit([[s(FREE, "large"), s(FREE), amp], [], []]).used).toContain(160 / 180);
  }
  test("the amp model and the impulse responses of a sound count", theItemsOfASoundCount);
  // TRLC-LINKS: REQ-SND-768
  function aDspHasSoManyPlacesForThem(): void {
    const small = (items: Items, n: number) => fit([Array.from({ length: n }, () => ({ ...s(10), items })), [], []]);
    expect([small(MODEL, 2).ok, small(MODEL, 3).ok]).toEqual([true, false]);
    expect([small(RESPONSE, 4).ok, small(RESPONSE, 5).ok]).toEqual([true, false]);
  }
  test("a DSP has so many places for them", aDspHasSoManyPlacesForThem);
  // TRLC-LINKS: REQ-SND-768
  function oneThatIsNotHereIsUnknown(): void {
    const items = itemsNeed([undefined]);
    expect(fit([[{ ...s(10), items }], [], []]).unknown).toBe(1);
  }
  test("one that is only on the unit makes the result a lower bound", oneThatIsNotHereIsUnknown);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-768
  function whatThereIsTooMuchOfIsSaid(over: string, n: Partial<Need>, fits: number): void {
    const sounds = (count: number) => Array.from({ length: count }, () => ({ ...s(10), ...n }));
    expect(fit([sounds(fits), [], []])).toMatchObject({ ok: true, over: null });
    expect(fit([sounds(fits + 1), [], []])).toMatchObject({ ok: false, over });
  }
  const none = { code: 0, state: 0, data: 0 };
  test.each<[string, Partial<Need>, number]>([
    ["time", { cycles: 90_000 }, 4],
    ["code", { memory: { ...none, code: 400 } }, 4],
    ["memory", { memory: { ...none, state: 500, data: 100 } }, 6],
    ["memory", { items: { ...NO_ITEMS, words: 1200 } }, 2],
    ["models", { items: MODEL }, 2],
    ["responses", { items: RESPONSE }, 4],
  ])("too much %s is said", whatThereIsTooMuchOfIsSaid);
  /** The largest reverb of the library takes 16 068 words each time, and 150 for its data: one for each DSP. The
   * unit's place.rs has the same case, and says 125 % too. */
  // TRLC-LINKS: REQ-SND-733
  function aSecondLargeReverbHasNoRoomOnADsp(): void {
    const reverbs = (count: number) => Array(count).fill({ ...s(1000), memory: { ...none, state: 16_068, data: 150 } });
    expect(fitIn([reverbs(2), [], []])).toMatchObject({ ok: true });
    const f = fitIn([reverbs(3), [], []]);
    expect(f).toMatchObject({ ok: false, over: "memory" });
    expect(Math.ceil(100 * Math.max(...f.used))).toBe(125);
  }
  test("a second large reverb has no room on a DSP", aSecondLargeReverbHasNoRoomOnADsp);
  // TRLC-LINKS: REQ-SND-733
  function theSameSoundHasItsProgramOnce(): void {
    const same = (n: Partial<Need>): Need => ({ ...s(10), module: "same", ...n });
    const eight = Array(8).fill(same({ memory: { code: 900, state: 0, data: 1900 } }));
    expect(fit([eight, [], []]).ok).toBe(true);
    const words = (state: number) => same({ memory: { ...none, state } });
    expect(fit([Array(4).fill(words(1000)), [], []]).ok).toBe(true);
    expect(fit([Array(5).fill(words(1000)), [], []]).ok).toBe(false);
  }
  test("the same sound has its program once, and its state each time", theSameSoundHasItsProgramOnce);
  // TRLC-LINKS: REQ-SND-733
  function aSoundThatRunsTwiceHasTwoStates(): void {
    const wide = { ...s(10), memory: none };
    const twice = (state: number) => ({ ...s(10, "normal", [1, 1]), memory: { ...none, state } });
    expect(fit([[wide, twice(1000)], [], []]).ok).toBe(true);
    expect(fit([[wide, twice(1001)], [], []])).toMatchObject({ over: "memory" });
  }
  test("a sound that runs twice has two states", aSoundThatRunsTwiceHasTwoStates);
  // TRLC-LINKS: REQ-SND-771, REQ-SND-773
  function drivesAndAmplifiersTakeTheMean(): void {
    const asked = (cls: string) => [false, true].map((stereo) => takesMean(cls, { model: false, stereo }));
    expect([asked("drive"), asked("amp")]).toEqual([
      [true, false],
      [true, false],
    ]);
    for (const cls of ["cab", "eq", "dynamics", "modulation", "delay"]) expect(asked(cls)).toEqual([false, false]);
    expect(takesMean("cab", { model: true, stereo: true })).toBe(true);
  }
  test("drives, amplifiers and models take the mean of a stereo signal", drivesAndAmplifiersTakeTheMean);
  // TRLC-LINKS: REQ-SND-774
  function theMoveThatMakesThemFitIsFound(): void {
    const at = (key: string, cycles: number, io: Need["io"]) => ({ ...s(cycles, "normal", io), key });
    const [wide, cab] = [at("wide", 10_000, [2, 2]), at("cab", 80_000, [1, 1])];
    const eq = at("eq", 60_000, [1, 1]);
    const chains = (...guitar: Need[]) => [guitar, [], []];
    const move = (...guitar: Need[]) => moveToFit(chains(...guitar), L);
    expect(fit(chains(wide, cab, eq)).ok).toBe(true);
    const more = at("more", 90_000, [1, 1]);
    expect(fit(chains(wide, cab, eq, more)).ok).toBe(false);
    // Behind the last that runs twice; the rest of the chain stays as it is.
    expect(move(wide, cab, eq, more)).toEqual(["wide", "more"]);
    expect(moveToFit([[], ...chains(wide, cab, eq, more).slice(0, 1), []], L)).toEqual(["wide", "more"]);
    // No help: too much either way, one that mixes already, and an instrument, which stays in front.
    expect(move(wide, at("cab", 390_000, [1, 1]))).toBeNull();
    expect(move(wide, { ...at("amp", 390_000, [1, 1]), single: true })).toBeNull();
    expect(move(at("piano", 10_000, [0, 2]), cab, eq, more)).toBeNull();
  }
  test("the stereo effect whose move makes the sounds fit is found", theMoveThatMakesThemFitIsFound);
  // TRLC-LINKS: REQ-SND-771
  function aSignalBecomesMonoBehindAMonoOutput(): void {
    const at = (key: string, io: Need["io"]) => ({ key, io, single: true });
    expect(mixes([at("wide", [2, 2]), at("sum", [2, 1]), at("drive", [1, 1])])).toEqual([]);
    expect(mixes([at("wide", [2, 2]), at("tuner", [1, 0]), at("drive", [1, 1])])).toEqual([
      ["tuner", "wide"],
      ["drive", "wide"],
    ]);
  }
  test(
    "a signal is mono behind a sound with one output, and goes past one that only listens",
    aSignalBecomesMonoBehindAMonoOutput,
  );
  // TRLC-LINKS: REQ-SND-771
  function theSoundsThatMixStereoToMonoAreFound(): void {
    const at = (key: string, io: Need["io"]) => ({ key, io, single: key === "amp" });
    const [drive, amp] = [at("drive", [1, 1]), at("amp", [1, 1])];
    const [wide, spread] = [at("wide", [2, 2]), at("spread", [1, 2])];
    // A mono effect runs twice; an amp model does not, nor does a sound that makes stereo of one input.
    expect(mixes([drive, amp, wide, drive])).toEqual([]);
    expect(mixes([wide, drive, amp])).toEqual([["amp", "wide"]]);
    expect(mixes([wide, spread, amp])).toEqual([
      ["spread", "wide"],
      ["amp", "spread"],
    ]);
    expect(mixes([wide, amp, { ...amp, key: "second" }])).toHaveLength(1);
  }
  test("the sounds that mix stereo to mono are found", theSoundsThatMixStereoToMonoAreFound);
  // TRLC-LINKS: REQ-SND-768
  function whatTheyPlayIsCounted(): void {
    const ir = (io: Need["io"]): Need => ({ ...s(10, "normal", io), items: RESPONSE });
    const plays = fit([[{ ...s(10, "normal", [1, 2]), items: MODEL }, ir([1, 1])], [ir([2, 2])], []]).plays;
    expect(plays).toEqual({ models: 1, responses: 3 });
  }
  test("what they play is counted, twice where it runs twice", whatTheyPlayIsCounted);
  // TRLC-LINKS: REQ-SND-733
  function theToolsWithoutRoomAreNamed(): void {
    expect(fit([[s(100_000)], [], []]).without).toEqual([]);
    expect(fit([[s(190_000), s(100_000)], [], []]).without).toEqual(["tuner"]);
    expect(fit([[s(190_000), s(175_000)], [], []]).without).toEqual(["tuner", "looper"]);
  }
  test("the tools that no longer have room are named", theToolsWithoutRoomAreNamed);
});
// TRLC-LINKS: REQ-SND-066
function aMissingLimitIsNamed(): void {
  expect(() => readLimits("block = 1\n")).toThrow("limits.toml lacks engine_dsp1");
}
test("a number that is missing in the file of the limits is named", aMissingLimitIsNamed);
describe("the limits of the module contract", () => {
  const FILE = readFileSync(
    new URL("../../open-sharc-sounds/crates/soundpack/abi/limits.toml", import.meta.url),
    "utf8",
  );
  const of = (key: string) => Number(new RegExp(`^${key} = (\\d+)$`, "m").exec(FILE)![1]);
  // TRLC-LINKS: REQ-SND-066
  function areTheRoomBesideTheEngine(): void {
    const l = readLimits(FILE);
    expect(l.room[0]).toBe(of("full") - of("engine_dsp1"));
    expect(l.room[1]).toBe(of("full") - of("engine_dsp2"));
    expect(l.tools.map((t) => t.cycles)).toEqual(["tuner", "looper", "metronome"].map(of));
    const alone = fitIn([[s(l.room[0] - of("sound"))], [], []]);
    expect(alone.ok).toBe(true);
    expect(Math.max(...alone.used)).toBe(1);
  }
  test("are the room beside the engine", areTheRoomBesideTheEngine);
  // TRLC-LINKS: REQ-SND-066, REQ-SND-768
  function countAResponseWithItsWait(): void {
    const l = readLimits(FILE);
    expect(l.response).toBe(of("ir") + of("ir_wait"));
    // more of them than both DSPs may play, each far smaller than the room
    const items = { ...NO_ITEMS, cycles: l.response, responses: 1 };
    const all = (n: number) => fitIn([Array.from({ length: n }, () => ({ ...s(1), items })), [], []], l);
    expect(all(2 * of("ir_nodes")).ok).toBe(true);
    expect(all(2 * of("ir_nodes") + 1)).toMatchObject({ ok: false });
  }
  test("count an impulse response with the wait until it is done", countAResponseWithItsWait);
  // TRLC-LINKS: REQ-SND-066, REQ-SND-067, REQ-SND-733
  function leaveRoomForTheLargest(part: number, size: SoundSize): void {
    const l = readLimits(FILE);
    const alone = (cycles: number) =>
      fitIn(
        [0, 1, 2].map((p) => (p === part ? [s(cycles, size)] : [])),
        l,
      );
    const cycles = of(size === "normal" ? "normal_cycles" : "large_cycles");
    expect(alone(cycles)).toMatchObject({ ok: true, remove: [] });
    expect(alone(of("full")).ok).toBe(false);
  }
  test.each([0, 1, 2].flatMap((part) => (["normal", "large", "unit"] as const).map((size) => [part, size] as const)))(
    "leave room in part %i for a %s sound at its limit",
    leaveRoomForTheLargest,
  );
  // TRLC-LINKS: REQ-SND-066, REQ-SND-067
  function holdForBothHalves(): void {
    const l = readLimits(FILE);
    const most = Math.min(l.room[0] - l.moved, l.room[1] - l.mixed) - l.each;
    const alone = (cycles: number) => fitIn([[s(cycles, "unit")], [], []], l).ok;
    expect([alone(most), alone(most + 1)]).toEqual([true, false]);
  }
  test("hold for both halves of a sound for the whole unit, to the cycle", holdForBothHalves);
  // TRLC-LINKS: REQ-SND-066
  function changeTheVerdict(): void {
    const chains = [[s(200_000)], [], []];
    expect(fit(chains, readLimits(FILE)).ok).toBe(true);
    const tighter = readLimits(FILE.replace(/^full = \d+$/m, "full = 200000"));
    expect(fit(chains, tighter).ok).toBe(false);
    expect(share(100_000, tighter)).toBeGreaterThan(share(100_000));
  }
  test("change the verdict when they change", changeTheVerdict);
  // TRLC-LINKS: REQ-SND-066
  function areAllThere(): void {
    expect(() => readLimits(FILE.replace(/^mono = .*$/m, ""))).toThrow("mono");
  }
  test("are all there, or the studio does not start", areAllThere);
});
