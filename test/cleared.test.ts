// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the page says of one moment goes when the moment is over: after a stop, another sound, another start.
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import type { ToEngine } from "../src/audio/messages.ts";

const heardChord = vi.hoisted(() => ({ is: false }));
vi.mock("../src/audio/chord.ts", () => ({
  LOOK: 8,
  ChordWatch: class {
    // TRLC-LINKS: REQ-SND-791
    look(): boolean {
      return heardChord.is;
    }
  },
}));
const { notices, dismiss, notify } = await import("../src/state/app.ts");
const { hasB, live, play, playing, setCompare, setSubject, side, starting, stop } = await import(
  "../src/state/listen.ts"
);
const { silent, tryAgain } = await import("../src/state/silence.ts");
const { chooseSource } = await import("../src/state/source.ts");
const { whyQuiet } = await import("../src/state/whyquiet.ts");
type Subject = import("../src/state/listen.ts").Subject;

const GUITAR: Subject = { kind: "sound", id: "a", title: "A", cls: "drive", instrument: false, drums: [] };
let begin: MockInstance<typeof engine.start>;
let send: MockInstance<(m: ToEngine) => void>;
// TRLC-LINKS: REQ-SND-786
function aStoppedPage(): void {
  vi.useFakeTimers();
  vi.spyOn(engine, "chain").mockReset().mockReturnValue();
  send = vi.spyOn(engine, "send").mockReset().mockReturnValue();
  begin = vi.spyOn(engine, "start").mockReset().mockResolvedValue();
  vi.spyOn(engine, "renew").mockReset().mockResolvedValue();
  heardChord.is = false;
  Object.assign(live, { at: 0, sounded: 0 }); // (as the clock)
  stop();
  notices.value = [];
  setSubject(GUITAR, []);
}
beforeEach(aStoppedPage);
/** Time goes on while the engine reports, with a sound or without. */
// TRLC-LINKS: REQ-SND-786
async function passes(ms: number, sound: boolean): Promise<boolean[]> {
  const said: boolean[] = [];
  for (let t = 0; t < ms; t += 100) {
    await vi.advanceTimersByTimeAsync(100);
    live.at = performance.now();
    if (sound) live.sounded = live.at;
    said.push(silent.value);
  }
  return said;
}
describe("that nothing comes out", () => {
  // TRLC-LINKS: REQ-SND-786
  async function isSaid(): Promise<void> {
    await play();
    const said = await passes(10_000, false);
    expect(said.indexOf(true), "tenths of a second until it is said").toBeGreaterThanOrEqual(80);
    expect(silent.value).toBe(true);
    expect(engine.renew, "the studio's own try, and no more").toHaveBeenCalledTimes(1);
  }
  // TRLC-LINKS: REQ-SND-786
  async function startsAgainFirst(): Promise<void> {
    await play();
    const said = await passes(5000, false);
    expect(engine.renew).toHaveBeenCalledTimes(1);
    expect(notices.value.at(-1)?.text).toBe("No sound came out. The sound output was started again.");
    expect(playing.value).toBe(true);
    expect([...said, ...(await passes(9000, true))], "with a sound after it").not.toContain(true);
    expect(engine.renew).toHaveBeenCalledTimes(1);
  }
  test("is mended first by a new start that nobody asked for", startsAgainFirst);
  // TRLC-LINKS: REQ-SND-786
  async function eachPlayHasItsTry(): Promise<void> {
    await isSaid();
    stop();
    await play();
    await passes(5000, false);
    expect(engine.renew, "a new Play, a new try").toHaveBeenCalledTimes(2);
    expect(silent.value).toBe(false);
  }
  test("is mended again after the next Play", eachPlayHasItsTry);
  // TRLC-LINKS: REQ-SND-786
  async function goesWithAStop(): Promise<void> {
    await isSaid();
    stop();
    expect(silent.value, "after the stop").toBe(false);
    await play();
    expect(silent.value, "right after the new start").toBe(false);
    expect(await passes(9000, true), "while a sound comes out").not.toContain(true);
  }
  test("is said after two tries of four seconds, goes with a stop, and does not come back with a sound", goesWithAStop);
  // TRLC-LINKS: REQ-SND-786
  async function goesWhenASoundComes(): Promise<void> {
    await isSaid();
    await passes(1000, true);
    expect(silent.value).toBe(false);
  }
  test("goes when a sound comes after all", goesWhenASoundComes);
  // TRLC-LINKS: REQ-SND-786
  async function goesWithTheNextTry(): Promise<void> {
    await isSaid();
    await tryAgain();
    expect([playing.value, silent.value]).toEqual([true, false]);
    expect(await passes(3000, false), "a new try gets its time too").not.toContain(true);
  }
  test("goes when the player tries again, for as long as a start may take", goesWithTheNextTry);
});
describe("that a chord is heard", () => {
  // TRLC-LINKS: REQ-SND-791
  async function goesWithAStop(): Promise<void> {
    const scopeIn = { getFloatTimeDomainData: () => {} };
    engine.device = { scopeIn } as unknown as typeof engine.device;
    setSubject({ ...GUITAR, id: "b", follows: "lead" }, []);
    await chooseSource("chords");
    heardChord.is = true;
    await play();
    await passes(500, true);
    expect(whyQuiet.value?.text).toBe("I hear a chord; play one string at a time.");
    heardChord.is = false;
    stop();
    expect(whyQuiet.value, "after the stop").toBeNull();
    await play();
    expect(whyQuiet.value, "right after the new start").toBeNull();
    engine.device = null;
  }
  test("goes with a stop, and is not said again at the next start", goesWithAStop);
});
describe("the version to compare with", () => {
  // TRLC-LINKS: REQ-SND-715
  function goesWithItsSound(): void {
    setCompare([]);
    side.value = 1;
    setSubject({ ...GUITAR, id: "c" }, []);
    expect([hasB.value, side.value]).toEqual([false, 0]);
    expect(engine.chain).toHaveBeenCalledWith(1, []);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ m: "side", side: 0 }));
  }
  // TRLC-LINKS: REQ-SND-715
  function staysWithTheSameSound(): void {
    setCompare([]);
    setSubject({ ...GUITAR }, []);
    expect(hasB.value).toBe(true);
  }
  test("stays while the same sound changes", staysWithTheSameSound);
  test("goes when another sound is heard", goesWithItsSound);
});
// TRLC-LINKS: REQ-SND-719, REQ-SND-786
async function aStartThatFailsIsOver(): Promise<void> {
  begin.mockRejectedValue(new Error("No output."));
  const trying = play();
  expect(starting.value).toBe(true);
  await trying;
  expect([starting.value, playing.value]).toEqual([false, false]);
  expect(notices.value.at(-1)).toMatchObject({ tone: "bad", text: "Sound could not be started. No output." });
}
test("a start that failed is over, and says why", aStartThatFailsIsOver);
describe("a notice", () => {
  // TRLC-LINKS: REQ-SND-755
  function goesByItself(): void {
    notify("Stored.");
    notify("Not stored.", { tone: "bad" });
    notify("Deleted.", { action: { label: "Undo", run: () => {} } });
    const shown = () => notices.value.map((n) => n.text);
    vi.advanceTimersByTime(3900);
    expect(shown()).toEqual(["Stored.", "Not stored.", "Deleted."]);
    vi.advanceTimersByTime(200);
    expect(shown(), "after four seconds").toEqual(["Not stored.", "Deleted."]);
    vi.advanceTimersByTime(4000);
    expect(shown(), "after eight seconds").toEqual([]);
  }
  test("goes after four seconds, after eight when it asks for something", goesByItself);
  // TRLC-LINKS: REQ-SND-755
  function makesRoom(): void {
    const [, second] = ["1", "2", "3", "4"].map((t) => notify(t));
    expect(notices.value.map((n) => n.text)).toEqual(["2", "3", "4"]);
    dismiss(second);
    expect(notices.value.map((n) => n.text)).toEqual(["3", "4"]);
  }
  test("makes room for a newer one, and can be sent away", makesRoom);
});
