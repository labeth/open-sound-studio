// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the presses beside the picture do to the open sound: heard first, then written, then taken back.
import { beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { engine } from "../../src/audio/engine.ts";
import type { ToEngine } from "../../src/audio/messages.ts";

vi.mock("../../src/lib/faust.ts", () => import("../faustmock.ts"));
// the wires are measured in a worker, which these tests do without
// TRLC-LINKS: REQ-SND-967
function Silent(this: object): object {
  return Object.assign(new EventTarget(), { postMessage: () => {}, terminate: () => {} });
}
vi.stubGlobal("Worker", Silent);
vi.stubGlobal("fetch", async () => Response.json([["fi.lowpass", "_ : lowpass(N, fc) : _", "A low-pass."]]));
const { broken, compiled, doc, edit, newFrom, replaceSource, values } = await import("../../src/state/doc.ts");
const { notices, place } = await import("../../src/state/app.ts");
const { undo } = await import("../../src/state/undo.ts");
const { hearing, hearWire } = await import("../../src/workshop/ear.ts");
const handle = await import("../../src/workshop/handle.ts");
const { goBack, mendIt, mends, worked } = await import("../../src/workshop/mending.ts");
const { chosen } = await import("../../src/workshop/state.ts");
const { announce, bringBack, clips, taken, tipped, turnDown } = await import("../../src/workshop/taken.ts");
const { choose, endTrial, hear, hearTrial, spotNow, take } = await import("../../src/workshop/trial.ts");
const { waysTo } = await import("../../src/workshop/ways.ts");
const { WISHES } = await import("../../src/workshop/pieces.ts");
const { arity, carried, scene, soundOf, wireId } = await import("../../src/workshop/wires.ts");
const { beginning } = await import("./helpers.ts");

const TEXT = beginning("guitar");
let send: MockInstance<(m: ToEngine) => void>;
/** The meters of the wires have found their places in the sound that is open. */
// TRLC-LINKS: REQ-SND-967
async function settled(): Promise<void> {
  await vi.waitFor(() => expect(scene.value?.f.boxes.every(arity)).toBe(true), { timeout: 20_000 });
}
// TRLC-LINKS: REQ-SND-950
async function open(text = TEXT): Promise<void> {
  notices.value = [];
  place.value = "create";
  await newFrom("drive");
  replaceSource(text);
  await vi.waitFor(() => expect(worked.value?.source).toBe(text), { timeout: 20_000 });
  await settled();
}
beforeEach(async () => {
  send = vi.spyOn(engine, "send").mockReset();
  await open();
}, 30_000);
// TRLC-LINKS: REQ-SND-957
function part(title: string) {
  return handle.heldOf(scene.value!.f.boxes.find((b) => b.title === title)!)!;
}
const row = () => scene.value!.f.boxes.map((b) => b.title);

describe("a change by ear", () => {
  // TRLC-LINKS: REQ-SND-953, REQ-SND-954
  async function isHeardThenTaken(): Promise<void> {
    const darker = WISHES.find((w) => /darker/i.test(w.word))!;
    const way = waysTo(darker, spotNow()!).find((w) => w.changes.length)!;
    hear(way);
    await vi.waitFor(() => expect(hearing.value).toMatchObject({ t: "way", id: way.name }));
    expect(doc.value!.source).toBe(TEXT);
    take(way);
    expect(hearing.value).toBeNull();
    expect(doc.value!.source).not.toBe(TEXT);
    expect(taken.value?.says).toBe(`Taken: ${way.done}.`);
    undo();
    expect(doc.value!.source).toBe(TEXT);
    expect(taken.value).toBeNull();
  }
  test("is heard and nothing is written; it is written when it is taken, and undone", isHeardThenTaken);
  // TRLC-LINKS: REQ-SND-953
  function turnsAKnob(): void {
    const darker = WISHES.find((w) => /darker/i.test(w.word))!;
    const way = waysTo(darker, spotNow()!).find((w) => w.turns)!;
    const [[label, v]] = Object.entries(way.turns!);
    take(way);
    expect(values.value[label]).toBe(v);
    expect(doc.value!.source).toBe(TEXT);
    expect(taken.value?.mark).toBe("soften_the_edge");
  }
  test("may turn a knob that is there, and shows the part that it belongs to", turnsAKnob);
  // TRLC-LINKS: REQ-SND-954
  async function saysThatItFails(): Promise<void> {
    hearTrial({ id: "x", says: "x", changes: [{ from: 0, to: 0, insert: "nonsense nonsense;" }] });
    await vi.waitFor(() =>
      expect(notices.value.map((n) => n.text).join()).toContain("This change does not work here."),
    );
    expect(hearing.value).toBeNull();
  }
  test("that the compiler refuses says so, and the sound stays", saysThatItFails);
  // TRLC-LINKS: REQ-SND-953
  function endsWithAnotherPlace(): void {
    choose(WISHES[0]);
    chosen.value = { t: "in" };
    endTrial();
    expect(spotNow()?.behind).toBeNull();
  }
  test("is offered for the place that is chosen", endsWithAnotherPlace);
});
describe("a part", () => {
  // TRLC-LINKS: REQ-SND-957
  async function isHeardWithout(): Promise<void> {
    const h = part("Make it rough");
    handle.switchOff(h);
    await vi.waitFor(() => expect(handle.isOff(h)).toBe(true));
    expect(doc.value!.source).toBe(TEXT);
    handle.switchOff(h);
    expect(handle.isOff(h)).toBe(false);
  }
  test("is switched off for the ear alone", isHeardWithout);
  // TRLC-LINKS: REQ-SND-957
  async function goesOnAndOut(): Promise<void> {
    handle.go(part("Make it rough"), 1);
    expect(row()).toEqual(["Cut the rumble", "Soften the edge", "Make it rough", "Loudness"]);
    await settled();
    handle.takeOut(part("Make it rough"));
    expect(row()).toEqual(["Cut the rumble", "Soften the edge", "Loudness"]);
    expect(doc.value!.source).not.toContain("make_it_rough");
    undo();
    undo();
    expect(doc.value!.source).toBe(TEXT);
  }
  test("moves on, is taken out with its lines, and comes back", goesOnAndOut);
});
describe("what evened out the loudness of a part", () => {
  /** A rough part, and the press that gives the sound its old loudness back. */
  // TRLC-LINKS: REQ-SND-957, REQ-SND-958
  async function putIn(from = TEXT): Promise<string> {
    if (from !== TEXT) await open(from);
    // (with a volume behind it, that one is turned)
    if (from === TEXT) chosen.value = { t: "part", at: part("Make it rough").b };
    const rougher = WISHES.find((w) => /rougher/i.test(w.word))!;
    take(waysTo(rougher, spotNow()!)[0]);
    const { mark } = taken.value!;
    bringBack({ says: "", by: 0.5 });
    await settled();
    return scene.value!.f.boxes.find((b) => b.opens === mark || doc.value!.source.slice(b.from, b.to) === mark)!.title;
  }
  /** Without a volume at the end, a new part has to be put there. */
  const BARE = TEXT.replace(" : loudness;", ";").replace(/^loudness = .*\n/m, "");
  // TRLC-LINKS: REQ-SND-957
  async function goesWithIt(from: string, says: RegExp): Promise<void> {
    const title = await putIn(from);
    const both = doc.value!.source;
    handle.takeOut(part(title));
    expect(doc.value!.source).toBe(from);
    expect(taken.value!.says).toMatch(says);
    undo();
    expect(doc.value!.source).toBe(both);
  }
  test("goes with it when it is a part, and comes back with it", () =>
    goesWithIt(BARE, /^Removed: “.+”, and “As loud as before”, which was there only for it\.$/));
  test("is as it was when it was only turned", () => goesWithIt(TEXT, /^Removed: “.+”\. “.+” is as it was before\.$/));
  // TRLC-LINKS: REQ-SND-957
  async function staysWhenItWasTurned(): Promise<void> {
    const title = await putIn(BARE);
    const now = doc.value!.source.replace(/(as_loud_as_before = \*\()[\d.]+/, "$10.7");
    expect(now).toContain("*(0.7)");
    replaceSource(now);
    await vi.waitFor(() => expect(worked.value?.source).toBe(now), { timeout: 20_000 });
    await settled();
    handle.takeOut(part(title));
    expect(doc.value!.source).toContain("as_loud_as_before = *(0.7)");
    expect(taken.value!.says).toBe(`Removed: “${title}”.`);
  }
  test("stays when the player has turned it since", staysWhenItWasTurned);
});
/** What was measured on a wire, but for its loudness. */
const blank = { peak: 0, wave: new Float32Array(1), phrase: 1 };
describe("the loudness of the whole sound", () => {
  /** What comes out is measured. */
  // TRLC-LINKS: REQ-SND-958
  function isMeasured(loud: number, peak = loud + 10): void {
    carried.value = new Map([...carried.value, ["sound", { ...blank, id: "sound", loud, peak }]]);
  }
  // TRLC-LINKS: REQ-SND-958
  function rougher(): string {
    const w = WISHES.find((x) => /rougher/i.test(x.word))!;
    take(waysTo(w, spotNow()!)[0]);
    return taken.value!.mark!;
  }
  /** The player turns a slider: the last message is about that. */
  const turn = () => announce("“Strength” is now 2.", null);
  // TRLC-LINKS: REQ-SND-958
  function isOfferedToTheQuick(): void {
    isMeasured(-20);
    const mark = rougher();
    turn();
    expect(tipped.value).toBeNull();
    isMeasured(-30);
    expect(tipped.value).toMatchObject({ says: "The whole sound is quieter now, because of your last changes." });
    // it stays while the player goes on
    turn();
    isMeasured(-31);
    expect(20 * Math.log10(tipped.value!.by)).toBeCloseTo(11, 5);
    // and the part that evens it out is known to be there for the part that was taken
    bringBack(tipped.value!);
    isMeasured(-20);
    expect(tipped.value).toBeNull();
    turn();
    isMeasured(-29);
    expect(tipped.value).toBeNull();
    expect(doc.value!.source).toContain(mark);
  }
  test("is offered also to a player who goes on at once, until it is answered", isOfferedToTheQuick);
  // TRLC-LINKS: REQ-SND-958
  function isNotForASlider(): void {
    isMeasured(-20);
    rougher();
    isMeasured(-21);
    turn();
    isMeasured(-35);
    expect(tipped.value).toBeNull();
  }
  test("is not offered when only a slider was turned, after a change that was as loud", isNotForASlider);
  // TRLC-LINKS: REQ-SND-962
  function isTurnedDown(): void {
    isMeasured(-12, 0);
    expect(clips.value).toBeNull();
    isMeasured(-6, 6);
    expect(clips.value!.says).toBe("It is too loud: its tops are cut off.");
    turnDown(clips.value!);
    expect(doc.value!.source).toContain("loudness = *(0.14);");
    expect(taken.value!.says).toBe("Nothing is cut off any more: “Loudness” went from 0.3 to 0.14.");
    undo();
    expect(doc.value!.source).toBe(TEXT);
  }
  test("is told when its tops are cut off, and one press turns it down", isTurnedDown);
});
describe("a wire", () => {
  // TRLC-LINKS: REQ-SND-967
  function isHeardOnTheOtherSide(): void {
    const [{ source, signal }] = scene.value!.f.wires;
    const id = wireId(source, signal);
    hearWire(id, "behind a part");
    expect(hearing.value).toMatchObject({ t: "wire", id });
    expect(doc.value!.source).toBe(TEXT);
    expect(send).toHaveBeenCalledWith({ m: "match", on: false });
  }
  // TRLC-LINKS: REQ-SND-967
  function isAsLoudAsTheWhole(loud: number, by: number): void {
    const { f, outs } = scene.value!;
    const [w, end] = [f.wires[2], outs[0]].map((x) => wireId(x.source, x.signal));
    const all = carried.value;
    carried.value = new Map([
      ["sound", { ...blank, id: "sound", loud: -16 }],
      [end, { ...blank, id: end, loud: -16 }],
      [w, { ...blank, id: w, loud }],
    ]);
    expect(20 * Math.log10(soundOf(w)!.main.probes!.alone!)).toBeCloseTo(by, 5);
    carried.value = all;
  }
  test.each([
    [-4, -12],
    [-30, 14],
    [-60, 30],
    [-90, 0],
  ])("of %s dB is made as loud as the whole sound of -16 dB, but silence stays silence", isAsLoudAsTheWhole);
  test("is heard in place of the sound, which stays as it is", isHeardOnTheOtherSide);
});
describe("a mistake", () => {
  // TRLC-LINKS: REQ-SND-956
  async function isMended(): Promise<void> {
    const ill = TEXT.replace("fi.lowpass", "fi.lowpas");
    edit({ source: ill });
    await vi.waitFor(() => expect(mends.value.length).toBeGreaterThan(0), { timeout: 20_000 });
    expect(broken.value).toBe(true);
    expect(compiled.value).not.toBeNull();
    expect(worked.value!.source).toBe(TEXT);
    mendIt(mends.value[0]);
    expect(doc.value!.source).toBe(TEXT);
  }
  test("is mended with one press, and what worked is kept meanwhile", isMended, 30_000);
  // TRLC-LINKS: REQ-SND-956
  async function isLeftBehind(): Promise<void> {
    edit({ source: TEXT.replace("process", "proces$") });
    await vi.waitFor(() => expect(broken.value).toBe(true), { timeout: 20_000 });
    goBack();
    expect(doc.value!.source).toBe(TEXT);
  }
  test("is left behind by going back to what worked", isLeftBehind, 30_000);
});
