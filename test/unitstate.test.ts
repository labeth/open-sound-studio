// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the pages do with the unit and with builds. The browser's store is a map here.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { type ModuleParts, newSeed, readModule, writeModule } from "../src/lib/ohx.ts";
import type { UnitBuilder } from "../src/lib/unitbuild.ts";
import { parts } from "./helpers.ts";

const stored = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/state/db.ts", () => ({
  db: {
    get: async (s: string, k: string) => stored.get(`${s}/${k}`),
    all: async () => [],
    put: async (s: string, k: string, v: unknown) => void stored.set(`${s}/${k}`, v),
    del: async (s: string, k: string) => void stored.delete(`${s}/${k}`),
  },
}));
const build = vi.hoisted(() => vi.fn<UnitBuilder["build"]>());
vi.mock("../src/lib/unitbuild.ts", () => ({ builder: async () => ({ build }) }));

const { Client } = await import("../src/lib/client.ts");
const { MockUnit } = await import("../src/lib/mockunit.ts");
const { notices } = await import("../src/state/app.ts");
const { BuildError, buildFile, unitFile } = await import("../src/state/build.ts");
const { allowing, answerAllow } = await import("../src/state/allow.ts");
const { addToUnit, answerInstall, question, removeFromUnit } = await import("../src/state/install.ts");
const { makers, origins } = await import("../src/state/makers.ts");
const { thereOf } = await import("../src/state/placed.ts");
const { jobs, runJob } = await import("../src/state/jobs.ts");
const { cancelConnect, connect, disconnect, hello, items, link, meter, refused, unitPresets } = await import(
  "../src/state/unit.ts"
);
const { percent } = await import("../src/lib/fit.ts");
const { LIMITS } = await import("../src/lib/limits.ts");
const { good } = await import("./helpers.ts");
type Sound = import("../src/state/library.ts").Sound;

const REQUEST = {
  source: "process = _;",
  lang: "faust",
  ui: null,
  presets: null,
  name: "x",
  experimental: false,
  unfinished: false,
} as const;
const WATCH = { on: () => {}, stop: new AbortController().signal };
// TRLC-LINKS: REQ-SND-731
async function received(p: Partial<ModuleParts>, seed: Uint8Array | null = null): Promise<Sound> {
  const { info } = await good("process = _;");
  const file = await writeModule({ ...parts, ...p }, seed);
  return { id: "r", origin: "shared", lang: "faust", info, print: null, presets: [], modified: 0, file };
}
// TRLC-LINKS: REQ-SND-734
async function aTrialUnit(): Promise<void> {
  stored.clear();
  notices.value = [];
  [origins.value, makers.value] = [{}, {}];
  await connect("practice");
}
beforeEach(aTrialUnit);
/** Does the first sound of the unit still wait for a yes? */
const waits = () => items.value[0].sound!.waiting;
describe("a yes for the unit", () => {
  // TRLC-LINKS: REQ-SND-650
  async function goesWithWhatThePlayerMade(): Promise<void> {
    await addToUnit({ ...(await received({})), id: "my:1", origin: "mine" });
    expect(waits()).toBe(false);
    await removeFromUnit(items.value[0]);
    notices.value.at(-1)!.action!.run();
    await vi.waitFor(() => expect(items.value).toHaveLength(1));
    await vi.waitFor(() => expect(waits()).toBe(false));
  }
  test("goes with the player's own sound, also when it is put back", goesWithWhatThePlayerMade);
  // TRLC-LINKS: REQ-SND-650
  async function isThePlayersForAStranger(): Promise<void> {
    await addToUnit(await received({}));
    await answerInstall(true);
    expect(waits()).toBe(false);
  }
  test("for the sound of somebody else is the one that the player gave", isThePlayersForAStranger);
  // TRLC-LINKS: REQ-SND-650
  async function isNotSentUnasked(): Promise<void> {
    const seed = newSeed();
    makers.value = { [(await readModule((await received({}, seed)).file!)).signer!]: "A" };
    await addToUnit(await received({}, seed));
    expect([question.value, waits()]).toEqual([null, true]);
    expect(notices.value.at(-1)!.text).toMatch(/^Added .* to the unit\. It waits there until you allow it$/);
    await removeFromUnit(items.value[0]);
    notices.value.at(-1)!.action!.run();
    await vi.waitFor(() => expect(items.value).toHaveLength(1));
    expect(waits()).toBe(true);
  }
  test("is not sent for a sound that the studio did not ask about", isNotSentUnasked);
  // TRLC-LINKS: REQ-SND-651
  async function isAskedForInTheList(): Promise<void> {
    await isNotSentUnasked();
    const allow = vi.spyOn(Client.prototype, "allowItem");
    allowing.value = items.value[0];
    await answerAllow(false);
    expect([allow.mock.calls, waits()]).toEqual([[], true]);
    const [it] = items.value;
    for (const facts of [{}, { held: true }, { namesake: true }]) {
      allowing.value = { ...it, sound: { ...it.sound!, ...facts } };
      await answerAllow(true);
    }
    expect(allow.mock.calls.map(([, again]) => again)).toEqual([false, true, true]);
    expect(waits()).toBe(false);
    allow.mockResolvedValueOnce({ waits: true, held: true, namesake: false });
    allowing.value = it;
    await answerAllow(true);
    expect(notices.value.at(-1)!.text).toContain("still waits: it was held back in the meantime.");
    allow.mockRestore();
  }
  test("for a sound in the unit's list needs the player, twice as clear after a stop", isAskedForInTheList);
});
describe("a sound for the unit", () => {
  // TRLC-LINKS: REQ-SND-731
  async function ofAStrangerIsAskedAbout(): Promise<void> {
    await addToUnit(await received({}));
    expect(question.value).toMatchObject({ stranger: { signer: null }, experimental: false });
    expect(items.value).toEqual([]);
    await answerInstall(false);
    expect(items.value).toEqual([]);
  }
  test("of a stranger is asked about, and stays out after a no", ofAStrangerIsAskedAbout);
  // TRLC-LINKS: REQ-SND-658, REQ-SND-731
  async function ofAKnownMakerIsNot(): Promise<void> {
    const seed = newSeed();
    await addToUnit(await received({}, seed));
    await answerInstall(true, { trustMaker: true });
    expect(items.value).toHaveLength(1);
    expect(thereOf("r")?.id).toBe(items.value[0].id);
    await addToUnit(await received({ meta: { ...parts.meta, module: "org.example.other" } }, seed));
    expect(question.value).toBeNull();
    expect(items.value).toHaveLength(2);
  }
  test("of a maker that the player has accepted is not asked about again", ofAKnownMakerIsNot);
  // TRLC-LINKS: REQ-SND-731
  async function withoutTheLimitsIsAskedAbout(): Promise<void> {
    const header = { ...parts.header, experimental: true };
    await addToUnit({ ...(await received({ header })), origin: "library" });
    expect(question.value).toMatchObject({ stranger: null, experimental: true });
    await answerInstall(false);
  }
  test("built without the limits is asked about", withoutTheLimitsIsAskedAbout);
  // TRLC-LINKS: REQ-SND-775
  async function anUnfinishedOneIsAskedAbout(): Promise<void> {
    const header = { ...parts.header, unfinished: true };
    await addToUnit({ ...(await received({ header })), origin: "library" });
    expect(question.value).toMatchObject({ stranger: null, experimental: false, unfinished: true });
    await answerInstall(true);
    expect(items.value[0].sound).toMatchObject({ unfinished: true, experimental: false });
  }
  test("one that is unfinished is asked about, and has its mark on the unit", anUnfinishedOneIsAskedAbout);
});
// TRLC-LINKS: REQ-SND-731
async function severalAreAskedAboutInTurn(): Promise<void> {
  const other = { ...(await received({ meta: { ...parts.meta, module: "org.example.other" } })), id: "other" };
  await addToUnit(await received({}));
  await addToUnit(other);
  expect(question.value?.sound.id).toBe("r");
  await answerInstall(false);
  expect(question.value?.sound.id).toBe("other");
  await answerInstall(true);
  expect(question.value).toBeNull();
  expect(items.value.map((i) => i.sound?.module)).toEqual(["org.example.other"]);
}
test("several sounds are asked about in turn", severalAreAskedAboutInTurn);
describe("the link", () => {
  // TRLC-LINKS: REQ-SND-734
  async function thatIsLostShows(): Promise<void> {
    const made = vi.spyOn(MockUnit.prototype, "init");
    await connect("practice");
    expect(link.value.state).toBe("on");
    (made.mock.contexts[0] as InstanceType<typeof MockUnit>).onClose();
    const error = "The unit was disconnected. Check the cable and connect again.";
    expect(link.value).toMatchObject({ state: "off", error });
    await addToUnit(await received({}));
    expect(notices.value.at(-1)?.text).toBe("No unit is connected.");
  }
  test("that is lost shows, and nothing is sent", thatIsLostShows);
  // TRLC-LINKS: REQ-SND-733, REQ-SND-734
  async function thatIsClosedLeavesNothing(): Promise<void> {
    const nothing = [hello, meter, items, refused, unitPresets].map((s) => [s, s.value] as const);
    await disconnect();
    const empty = nothing.map(([s]) => s.value);
    await connect("practice");
    meter.value = { dsp: [0.5, 0.5] } as unknown as typeof meter.value;
    items.value = [{ id: "x" }] as unknown as typeof items.value;
    refused.value = [{ name: "x" }] as unknown as typeof refused.value;
    unitPresets.value = { ...unitPresets.value, list: [{ slot: 1 }] as unknown as typeof unitPresets.value.list };
    expect(hello.value).not.toBeNull();
    await disconnect();
    expect(nothing.map(([s]) => s.value)).toEqual(empty);
    expect(empty).toEqual([null, null, [], [], { current: 0, edited: false, list: [] }]);
  }
  test("that is closed leaves nothing of the unit on the page", thatIsClosedLeavesNothing);
  // TRLC-LINKS: REQ-SND-781
  async function thatIsNotWaitedForStaysOff(): Promise<void> {
    let answer = () => {};
    const slow = new Promise<void>((ok) => (answer = ok));
    const init = MockUnit.prototype.init;
    const close = vi.spyOn(MockUnit.prototype, "close");
    vi.spyOn(MockUnit.prototype, "init").mockImplementationOnce(async function (this: InstanceType<typeof MockUnit>) {
      await slow;
      return init.call(this);
    });
    const trying = connect("practice");
    await vi.waitFor(() => expect(link.value.state).toBe("connecting"));
    await cancelConnect();
    expect(link.value).toEqual({ state: "off", kind: null, error: null });
    close.mockClear();
    answer();
    await trying;
    expect(link.value.state).toBe("off");
    expect(close).toHaveBeenCalledTimes(1); // the unit that came too late is let go
  }
  test("that the player does not wait for stays off", thatIsNotWaitedForStaysOff);
  /** The unit takes one link at a time, as over USB: how many are open now. */
  // TRLC-LINKS: REQ-SND-734
  async function thatDoesNotAnswerIsLetGo(): Promise<void> {
    vi.restoreAllMocks();
    await disconnect();
    let open = 0;
    const { init, close, send } = MockUnit.prototype;
    vi.spyOn(MockUnit.prototype, "init").mockImplementation(function (this: InstanceType<typeof MockUnit>) {
      if (open) throw new Error("The device is in use by another program.");
      open++;
      return init.call(this);
    });
    vi.spyOn(MockUnit.prototype, "close").mockImplementation(function (this: InstanceType<typeof MockUnit>) {
      open--;
      return close.call(this);
    });
    const silent = vi.spyOn(MockUnit.prototype, "send").mockResolvedValue();
    vi.useFakeTimers();
    const trying = connect("practice");
    await vi.advanceTimersByTimeAsync(10_000);
    await trying;
    vi.useRealTimers();
    expect(link.value).toMatchObject({ state: "off", error: "The unit did not answer in time." });
    silent.mockImplementation(send);
    await connect("practice");
    expect(link.value).toMatchObject({ state: "on", error: null });
    vi.restoreAllMocks();
  }
  test("that does not answer is let go, and the next attempt works", thatDoesNotAnswerIsLetGo);
});
describe("a build", () => {
  // TRLC-LINKS: REQ-SND-792
  async function keepsTheMark(): Promise<void> {
    const { info } = await good(REQUEST.source);
    const about: Omit<Sound, "id"> = { origin: "library", lang: "faust", info, print: null, presets: [], modified: 0 };
    build.mockReset().mockResolvedValue({ ok: false, diagnostics: [] });
    for (const experimental of [true, false]) {
      const s = { ...about, id: "a", source: REQUEST.source, experimental };
      await expect(unitFile(s, WATCH)).rejects.toThrow(BuildError);
      expect(build.mock.lastCall![0].experimental).toBe(experimental);
    }
  }
  test("of an unproven sound of the library is experimental, of another one not", keepsTheMark);
  // TRLC-LINKS: REQ-SND-730
  async function isMadeOnce(): Promise<void> {
    const ohx = await writeModule(parts, null);
    build.mockReset().mockResolvedValue({ ok: true, ohx, diagnostics: [] });
    expect((await buildFile(REQUEST, WATCH)).ohx).toEqual(ohx);
    expect((await readModule((await buildFile(REQUEST, WATCH)).ohx)).meta).toEqual(parts.meta);
    expect(build).toHaveBeenCalledTimes(1);
    // Old builds are cleared: one that is needed after that is made again, and is the same.
    stored.clear();
    expect((await buildFile(REQUEST, WATCH)).ohx).toEqual(ohx);
    await buildFile({ ...REQUEST, source: "process = _*2;" }, WATCH);
    expect(build).toHaveBeenCalledTimes(3);
  }
  test("of the same source is made once", isMadeOnce);
  // TRLC-LINKS: REQ-SND-652
  async function keepsTheRemarks(): Promise<void> {
    const remark = { severity: "warning", line: 10, col: 0, message: "may leave its array" } as const;
    const size = { severity: "info", line: 0, col: 0, message: "326 cycles per block at most" } as const;
    build.mockReset().mockResolvedValue({ ok: true, ohx: await writeModule(parts, null), diagnostics: [size, remark] });
    const r = { ...REQUEST, source: "process = _*5;" };
    for (const when of ["when it is made", "when it is taken again"])
      expect((await buildFile(r, WATCH)).remarks, when).toEqual([remark]);
    expect(build).toHaveBeenCalledTimes(1);
  }
  test("keeps what the builder remarked", keepsTheRemarks);
  // TRLC-LINKS: REQ-SND-730
  async function tellsHowLongTheLastOneTook(): Promise<void> {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: kept.set.bind(kept) });
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    const ohx = await writeModule(parts, null);
    build.mockReset().mockImplementation(async () => {
      clock.mockReturnValue(Date.now() + 76_000);
      return { ok: true, ohx, diagnostics: [] };
    });
    const usual = vi.fn();
    for (const n of [3, 4]) await buildFile({ ...REQUEST, source: `process = _*${n};` }, { ...WATCH, usual });
    expect(usual.mock.calls).toEqual([
      ["a build takes about 20 seconds to 3 minutes"],
      [""],
      ["the last build took 76 s"],
      [""],
    ]);
    vi.unstubAllGlobals();
    clock.mockRestore();
  }
  test("tells how long the last one took, and at the first what it may take", tellsHowLongTheLastOneTook);
  // TRLC-LINKS: REQ-SND-702
  async function thatFailsSaysWhy(): Promise<void> {
    const why = { severity: "error", line: 1, col: 1, message: "too large" } as const;
    build.mockReset().mockResolvedValue({ ok: false, diagnostics: [why] });
    await expect(buildFile(REQUEST, WATCH)).rejects.toEqual(new BuildError([why]));
    await expect(buildFile(REQUEST, WATCH)).rejects.toThrow("too large");
  }
  test("that fails says why, and is not kept", thatFailsSaysWhy);
  // TRLC-LINKS: REQ-SND-730
  async function canBeStopped(): Promise<void> {
    const work = runJob("s", "Not built.", (w) => new Promise((_, no) => w.stop.addEventListener("abort", no)));
    expect(jobs.value.s.what).toBe("Preparing");
    jobs.value.s.cancel();
    expect(await work).toBeNull();
    expect(jobs.value).toEqual({});
  }
  test("can be stopped", canBeStopped);
  // TRLC-LINKS: REQ-SND-730
  async function countsItsTimeAsAWhole(): Promise<void> {
    const clock = vi.spyOn(Date, "now").mockReturnValue(5000);
    const seen = await runJob("s", "Not built.", async (w) => {
      clock.mockReturnValue(9000);
      w.on("Building", null);
      return jobs.value.s;
    });
    clock.mockRestore();
    expect(seen).toMatchObject({ what: "Building", since: 5000 });
  }
  test("counts its time from the first stage, as the time of the last build is told", countsItsTimeAsAWhole);
});
// TRLC-LINKS: REQ-SND-733
function aSizeReadsAsAShare(): void {
  expect(percent(LIMITS.most / 2)).toBe("50%");
  expect(percent(LIMITS.most / 40)).toBe("2.5%");
}
test("a size reads as a share of a DSP", aSizeReadsAsAShare);
