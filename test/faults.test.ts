// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Adding a sound to a unit that refuses, does not answer or is pulled off, in every phase of the upload.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Writer } from "../src/lib/bytes.ts";
import { KIND_MODULE, writeModule } from "../src/lib/ohx.ts";
import { decodeFrame, E, encodeFrame, F_ERROR, F_EVENT, F_RESPONSE, T } from "../src/lib/protocol.ts";
import { good, parts } from "./helpers.ts";

vi.mock("../src/state/db.ts", () => ({
  db: { get: async () => undefined, all: async () => [], put: async () => {}, del: async () => {} },
}));
const { MockUnit } = await import("../src/lib/mockunit.ts");
const { notices } = await import("../src/state/app.ts");
const { addToUnit } = await import("../src/state/install.ts");
const { jobs } = await import("../src/state/jobs.ts");
const { connect, disconnect, items, link, meter, refresh, unit: linked } = await import("../src/state/unit.ts");
type Sound = import("../src/state/library.ts").Sound;
type Unit = InstanceType<typeof MockUnit>;
/** What happens to a request: refused, lost on the way, done but the answer lost, or the cable pulled. */
type Fault = "refused" | "lost" | "unanswered" | "pulled";

const later = globalThis.setTimeout;
let sound: Sound;
let unit: Unit;
const texts = () => notices.value.map((n) => n.text);
// TRLC-LINKS: REQ-SND-734
async function connected(): Promise<void> {
  const init = vi.spyOn(MockUnit.prototype, "init");
  await connect("practice");
  unit = init.mock.contexts[0] as Unit;
  init.mockRestore();
}
beforeEach(async () => {
  const { info } = await good("process = _;");
  // Random, so that it needs more than one message.
  const images = [new Uint8Array([...parts.images[0], ...crypto.getRandomValues(new Uint8Array(40_000))])];
  const file = await writeModule({ ...parts, images }, null);
  sound = { id: "s", origin: "library", lang: "faust", info, print: null, presets: [], modified: 0, file };
  await connected();
  notices.value = [];
  // The studio waits for an answer a fifth as long as with a real unit.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms: number) =>
    later(f, ms === 5000 ? 1000 : ms)) as typeof setTimeout);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await disconnect();
});
// TRLC-LINKS: REQ-SND-737, REQ-SND-739
async function suffer(b: Uint8Array, fault: Fault, send: Unit["send"]): Promise<void> {
  const { onFrame } = unit;
  if (fault === "pulled") unit.onClose();
  if (fault === "refused") {
    const payload = new Writer().u16(E.TRANSFER).str("The flash is worn out.").finish();
    onFrame(encodeFrame({ ...decodeFrame(b), flags: F_RESPONSE | F_ERROR, payload }));
  }
  if (fault !== "unanswered") return;
  unit.onFrame = () => {};
  await send(b);
  unit.onFrame = onFrame;
}
/** The fault happens to the nth request of this type, and only then. */
// TRLC-LINKS: REQ-SND-739
function breakAt([type, nth]: At, fault: Fault): void {
  const send = unit.send.bind(unit);
  let n = 0;
  unit.send = (b) => (decodeFrame(b).type === type && ++n === nth ? suffer(b, fault, send) : send(b));
}
type At = [type: number, nth: number];
const PHASES: Record<string, At> = {
  "the beginning": [T.UPLOAD_BEGIN, 1],
  "the first data": [T.UPLOAD_DATA, 1],
  "more data": [T.UPLOAD_DATA, 2],
  "the end": [T.UPLOAD_END, 1],
};
const REASON = { refused: "The flash is worn out.", lost: "in time", unanswered: "in time", pulled: "disconnected" };
const ALL = Object.keys(PHASES).flatMap((phase) => (Object.keys(REASON) as Fault[]).map((f) => [f, phase] as const));
describe("an upload", () => {
  // TRLC-LINKS: REQ-SND-734, REQ-SND-737, REQ-SND-739, REQ-SND-755
  async function thatFailsLeavesNothingBehind(fault: Fault, phase: string): Promise<void> {
    breakAt(PHASES[phase], fault);
    await addToUnit(sound);
    expect(texts().join()).toContain(`${sound.info.title} was not added.`);
    expect(texts().join()).toContain(REASON[fault]);
    expect([items.value, jobs.value]).toEqual([[], {}]);
    expect(link.value.state).toBe(fault === "pulled" ? "off" : "on");
    if (fault === "pulled") await connected();
    await addToUnit(sound);
    expect(items.value).toHaveLength(1);
  }
  const failing = ALL.filter(([fault, phase]) => fault !== "unanswered" || phase !== "the end");
  test.each(failing)("%s at %s is told, and works the second time", thatFailsLeavesNothingBehind);
  // TRLC-LINKS: REQ-SND-731, REQ-SND-739
  async function ofWhichOnlyTheLastAnswerIsLostIsThere(): Promise<void> {
    breakAt(PHASES["the end"], "unanswered");
    await addToUnit(sound);
    expect(items.value).toHaveLength(1);
    expect(texts()).toEqual([`Added ${sound.info.title} to the unit`]);
  }
  test("of which only the last answer is lost is there", ofWhichOnlyTheLastAnswerIsLostIsThere);
});
describe("the player is told", () => {
  const say = (type: number, w = new Writer()) =>
    unit.onFrame(encodeFrame({ flags: F_EVENT, type, seq: 0, payload: w.finish() }));
  // TRLC-LINKS: REQ-SND-733
  function ofASoundThatFailsOnTheUnit(): void {
    say(T.TROUBLE, new Writer().u8(3).u8(0).u8(2).str("Big Hall was stopped: it took too long."));
    expect(notices.value.at(-1)).toMatchObject({ text: "Big Hall was stopped: it took too long.", tone: "bad" });
  }
  test("of a sound that fails on the unit", ofASoundThatFailsOnTheUnit);
  // TRLC-LINKS: REQ-SND-733
  async function whatTheUnitHoldsAfterAChangeOnIt(): Promise<void> {
    await addToUnit(sound);
    items.value = [];
    say(T.LIBRARY_CHANGED);
    await vi.waitFor(() => expect(items.value).toHaveLength(1));
  }
  test("what the unit holds after a change on it", whatTheUnitHoldsAfterAChangeOnIt);
  // TRLC-LINKS: REQ-SND-733
  function howBusyTheDspsAre(): void {
    say(T.METER, new Writer().u16(100).u16(200).u16(300).u16(400));
    expect(meter.value?.dsps[1]).toEqual({ load: 300, peak: 400 });
  }
  test("how busy the DSPs are", howBusyTheDspsAre);
  // TRLC-LINKS: REQ-SND-733
  async function ofMoreSoundsThanOneAnswerHolds(): Promise<void> {
    for (let i = 0; i < 65; i++) {
      const data = await writeModule({ ...parts, meta: { ...parts.meta, module: `org.example.n${i}` } }, null);
      await linked().upload({ kind: KIND_MODULE, data, filename: "x.ohx" });
    }
    await refresh();
    expect(new Set(items.value.map((i) => i.sound?.module)).size).toBe(65);
  }
  test("of more sounds than one answer holds", ofMoreSoundsThanOneAnswerHolds);
});
