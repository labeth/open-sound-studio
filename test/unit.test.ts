// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The protocol and the trial unit, together as the page uses them.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { crc32, Reader, Writer } from "../src/lib/bytes.ts";
import { Client, DeviceError } from "../src/lib/client.ts";
import { importData, KIND_MODEL } from "../src/lib/dataitem.ts";
import { permille } from "../src/lib/fit.ts";
import { type MockState, MockUnit } from "../src/lib/mockunit.ts";
import { KIND_MODULE, type ModuleParts, readModule, writeModule } from "../src/lib/ohx.ts";
import { decodeFrame, E, encodeFrame, F_EVENT, F_RESPONSE, T } from "../src/lib/protocol.ts";
import { readRefused, remoteSize } from "../src/lib/records.ts";
import { parts } from "./helpers.ts";

// TRLC-LINKS: REQ-SND-735
function theChecksumIsTheCommonCrc32(): void {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
}
test("the checksum is the common CRC-32", theChecksumIsTheCommonCrc32);
describe("frames", () => {
  const f = { flags: 1, type: 0x21, seq: 77, payload: Uint8Array.from([0, 1, 2, 250, 0]) };
  // TRLC-LINKS: REQ-SND-735
  function surviveTheRoundTrip(): void {
    expect(decodeFrame(encodeFrame(f))).toEqual(f);
  }
  test("survive the round trip", surviveTheRoundTrip);
  // TRLC-LINKS: REQ-SND-736
  function areRefusedWhenAnyByteIsChangedOrMissing(): void {
    const b = encodeFrame(f);
    b.forEach((_, i) => {
      const m = b.slice();
      m[i] ^= 0x10;
      expect(() => decodeFrame(m), `byte ${i}`).toThrow();
    });
    expect(() => decodeFrame(b.subarray(0, -1))).toThrow();
  }
  test("are refused when any byte is changed or missing", areRefusedWhenAnyByteIsChangedOrMissing);
});

let state: MockState | undefined;
let unit: MockUnit;
let client: Client;
const file = async (p: Partial<ModuleParts> = {}) => ({
  kind: KIND_MODULE,
  data: await writeModule({ ...parts, ...p }, null),
  filename: "x.ohx",
});
const named = (module: string, version = "1.0.0") => ({ meta: { ...parts.meta, module, version }, presets: [] });
const preset = (module: string, item?: string) =>
  JSON.stringify({ v: 1, name: "P", parts: { guitar: { blocks: [{ module, version: "1.0.0", item }] } } });
const DELAY = parts.meta.module;
beforeEach(async () => {
  state = undefined;
  unit = await new MockUnit(undefined, (s) => (state = s)).init();
  client = new Client(unit, 200);
  await client.hello();
});
describe("the library of the unit", () => {
  // TRLC-LINKS: REQ-SND-733, REQ-SND-739, REQ-SND-741
  async function anUploadedSoundIsListedWithItsSizeAndReadBackUnchanged(): Promise<void> {
    const f = await file({ header: { ...parts.header, size: "large" } });
    const seen: number[] = [];
    const id = await client.upload(f, (n) => seen.push(n));
    const [it] = await client.library();
    expect(it).toMatchObject({ id, name: "Écho", sound: { module: DELAY, cycles: 5000, large: true } });
    expect(remoteSize(it.sound)).toBe("large");
    expect(await client.readFile(id)).toEqual(f.data);
    expect(seen.at(-1)).toBe(f.data.length);
  }
  test(
    "an uploaded sound is listed with its size and read back unchanged",
    anUploadedSoundIsListedWithItsSizeAndReadBackUnchanged,
  );
  // TRLC-LINKS: REQ-SND-731
  async function twoVersionsAreThereSideBySide(): Promise<void> {
    await client.upload(await file(named("org.a")));
    await client.upload(await file(named("org.a", "1.1.0")));
    expect((await client.library()).map((i) => i.sound?.version)).toEqual(["1.0.0", "1.1.0"]);
  }
  test("two versions of a sound are there side by side", twoVersionsAreThereSideBySide);
  // TRLC-LINKS: REQ-SND-737, REQ-SND-739
  async function aDamagedFileIsRefusedByItsChecksumInWords(): Promise<void> {
    const f = await file();
    f.data[f.data.length - 1] ^= 1;
    await expect(client.upload(f)).rejects.toThrow("Chunk SRCF is damaged (checksum).");
    expect(await client.library()).toEqual([]);
  }
  test("a damaged file is refused by its checksum, in words", aDamagedFileIsRefusedByItsChecksumInWords);
  // TRLC-LINKS: REQ-SND-737
  async function anErrorOfTheUnitKeepsItsCode(): Promise<void> {
    await expect(client.request(0x7777)).rejects.toMatchObject({ code: E.UNKNOWN_TYPE });
    await expect(client.request(T.UPLOAD_END, new Writer().u32(9).finish())).rejects.toBeInstanceOf(DeviceError);
  }
  test("an error of the unit keeps its code", anErrorOfTheUnitKeepsItsCode);
  // TRLC-LINKS: REQ-SND-732
  async function aSoundThatAPresetUsesGoesOnlyWhenItIsForced(): Promise<void> {
    const id = await client.upload(await file());
    await client.putPreset(3, preset(DELAY, id));
    expect(await client.deleteItem(id)).toEqual({ deleted: false, usedBy: [{ slot: 3, name: "P" }] });
    expect((await client.deleteItem(id, true)).deleted).toBe(true);
    expect(await client.library()).toEqual([]);
  }
  test("a sound that a preset uses goes only when it is forced", aSoundThatAPresetUsesGoesOnlyWhenItIsForced);
  // TRLC-LINKS: REQ-SND-741
  async function whatItHoldsIsThereAgainAfterAReload(): Promise<void> {
    await client.upload(await file());
    const again = new Client(await new MockUnit(state, () => {}).init());
    expect(await again.library()).toHaveLength(1);
  }
  test("what it holds is there again after a reload", whatItHoldsIsThereAgainAfterAReload);
});
describe("presets on the unit", () => {
  // TRLC-LINKS: REQ-SND-748
  async function areStoredListedReadAndDeleted(): Promise<void> {
    await client.upload(await file());
    await client.putPreset(3, preset(DELAY));
    expect((await client.presets()).list).toEqual([{ slot: 3, name: "P" }]);
    expect(JSON.parse(await client.getPreset(3))).toMatchObject(JSON.parse(preset(DELAY)));
    await client.deletePreset(3);
    await expect(client.getPreset(3)).rejects.toThrow(/empty/);
  }
  test("are stored, listed, read and deleted", areStoredListedReadAndDeleted);
  // TRLC-LINKS: REQ-SND-748
  async function aMissingSoundIsNamed(): Promise<void> {
    expect((await client.putPreset(0, preset("org.gone"))).problems).toEqual(["org.gone: Not in the library"]);
  }
  test("a missing sound is named", aMissingSoundIsNamed);
  // TRLC-LINKS: REQ-SND-741, REQ-SND-748
  async function oneThatDoesNotFitIsNotPlayed(): Promise<void> {
    const it = await client.upload(await file({ header: { ...parts.header, cycles: 290_000 } }));
    await client.allowItem(it);
    await client.putPreset(0, preset(DELAY, it));
    await expect(client.selectPreset(0)).rejects.toMatchObject({
      code: E.OVERLOAD,
      message: expect.stringMatching(/^Too much processor time \(\d+ %\): remove a sound$/),
    });
  }
  test("one that does not fit is not played", oneThatDoesNotFitIsNotPlayed);
});
describe("the unit refuses", () => {
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function aFileWhenItIsFull(): Promise<void> {
    const { items } = unit as unknown as { items: Map<string, { size: number }> };
    items.set("big", { size: 1 << 30 });
    await expect(client.upload(await file())).rejects.toThrow("The unit is full: remove something");
    for (let i = 0; i < 256; i++) items.set(`${i}`, { size: 1 });
    await expect(client.upload(await file())).rejects.toThrow("The library is full: remove something");
  }
  test("a file when it is full", aFileWhenItIsFull);
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function aFileThatIsNotWhatItSays(): Promise<void> {
    const f = await file();
    await expect(client.upload({ ...f, kind: KIND_MODEL })).rejects.toThrow(
      "Damaged file: another kind than announced",
    );
    const short = { ...f, data: f.data.slice(0, -9) };
    await expect(client.upload(short)).rejects.toThrow(/^Damaged file: ./);
  }
  test("a file that is not what it says", aFileThatIsNotWhatItSays);
  // TRLC-LINKS: REQ-SND-741
  async function anAnswerThatIsTooLong(): Promise<void> {
    const { state } = unit as unknown as { state: MockState };
    state.presets[0] = "x".repeat(30_000);
    await expect(client.getPreset(0)).rejects.toThrow("Too long for one message");
  }
  test("an answer that is too long", anAnswerThatIsTooLong);
});
/** An amp model in our own form, and the studio's converter without a server. */
// TRLC-LINKS: REQ-SND-728, REQ-SND-741
async function nano(): Promise<Uint8Array> {
  const wasm = readFileSync(new URL("../public/tools/convert.wasm", import.meta.url));
  vi.stubGlobal("fetch", async () => new Response(wasm));
  const nam = readFileSync(
    new URL("../../open-sharc-sounds/crates/sound-bench/models/clean-amp-nano.nam", import.meta.url),
  );
  return (await importData("Nano.nam", new Uint8Array(nam))).bytes;
}
// TRLC-LINKS: REQ-SND-741, REQ-SND-768
async function anAmpModelIsListedWithItsCostAndCounted(): Promise<void> {
  const id = await client.upload(await file());
  await client.allowItem(id);
  const item = await client.upload({ kind: KIND_MODEL, data: await nano(), filename: "Nano.ohm" });
  const listed = (await client.library()).find((i) => i.id === item);
  expect(listed).toMatchObject({ kind: KIND_MODEL, name: "Nano", cycles: expect.any(Number) });
  const block = { module: DELAY, version: "1.0.0", item: id, data: [{ param: 0, item, name: "Nano" }] };
  const amps = (count: number) =>
    JSON.stringify({ v: 1, name: "P", parts: { guitar: { blocks: Array.from({ length: count }, () => block) } } });
  const [with1, without] = [await client.livePreset(amps(1)), await client.livePreset(preset(DELAY, id))];
  expect(Math.max(...with1.dsp)).toBeGreaterThan(Math.max(...without.dsp));
  await expect(client.livePreset(amps(3))).rejects.toMatchObject({ code: E.OVERLOAD });
}
test("an amp model is listed with its cost, and counts in a preset", anAmpModelIsListedWithItsCostAndCounted);
/** Types of the frames that the studio sends from now on. */
// TRLC-LINKS: REQ-SND-739
function listen(): number[] {
  const seen: number[] = [];
  const send = unit.send.bind(unit);
  vi.spyOn(unit, "send").mockImplementation((b) => {
    seen.push(decodeFrame(b).type);
    return send(b);
  });
  return seen;
}
describe("the link", () => {
  // TRLC-LINKS: REQ-SND-739
  async function aFailedUploadIsCalledOff(): Promise<void> {
    const f = await file();
    const seen = listen();
    await client.upload(f);
    expect(seen).not.toContain(T.UPLOAD_ABORT);
    f.data[f.data.length - 1] ^= 1;
    await expect(client.upload(f)).rejects.toThrow("Chunk SRCF is damaged (checksum).");
    expect(seen.at(-1)).toBe(T.UPLOAD_ABORT);
  }
  test("a failed upload is called off on the unit", aFailedUploadIsCalledOff);
  // TRLC-LINKS: REQ-SND-740
  async function framesAreAsSmallAsTheUnitWants(): Promise<void> {
    const f = { ...(await file()), data: new Uint8Array(9000) };
    const send = vi.spyOn(unit, "send").mockImplementation(async (b) => {
      const { type, seq } = decodeFrame(b);
      const hello = new Writer().u16(1).u32(1024).str("U").str("1").str("S").u32(0).u8(2).u32(1).u16(256);
      const answers: Record<number, Writer> = { [T.HELLO]: hello, [T.UPLOAD_BEGIN]: new Writer().u32(1).u32(65536) };
      const w = answers[type] ?? new Writer().u16(0).bytes(new Uint8Array(16));
      unit.onFrame(encodeFrame({ flags: F_RESPONSE, type, seq, payload: w.finish() }));
    });
    await client.hello();
    await client.upload(f);
    expect(Math.max(...send.mock.calls.map(([b]) => b.length))).toBeLessThanOrEqual(1024);
  }
  test("frames are as small as the unit wants them", framesAreAsSmallAsTheUnitWants);
  // TRLC-LINKS: REQ-SND-740
  async function beginsWithWhatTheUnitSaysOfItself(): Promise<void> {
    expect(await client.hello()).toMatchObject({ device: "Trial unit", dspCount: 2, moduleAbi: 1, itemsMax: 256 });
  }
  test("begins with what the unit says of itself", beginsWithWhatTheUnitSaysOfItself);
  // TRLC-LINKS: REQ-SND-736, REQ-SND-737
  async function aUnitThatAnswersDamageOrNothingIsATimeout(): Promise<void> {
    vi.spyOn(unit, "send").mockImplementation(async () => unit.onFrame(Uint8Array.from([1, 2, 3])));
    await expect(client.request(T.PING)).rejects.toThrow("The unit did not answer in time.");
  }
  test("a unit that answers damage or nothing is a timeout", aUnitThatAnswersDamageOrNothingIsATimeout);
  // TRLC-LINKS: REQ-SND-735
  async function aRequestWaitsForTheAnswerToTheOneBefore(): Promise<void> {
    const send = vi.spyOn(unit, "send").mockImplementation(async () => {});
    const both = Promise.allSettled([client.request(T.PING), client.request(T.PING)]);
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    expect(send).toHaveBeenCalledTimes(1);
    unit.onFrame(encodeFrame({ ...decodeFrame(send.mock.calls[0][0]), flags: F_RESPONSE }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    unit.onClose();
    expect((await both).map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    await expect(client.request(T.PING)).rejects.toThrow("The unit was disconnected.");
  }
  test("a request waits for the answer to the one before", aRequestWaitsForTheAnswerToTheOneBefore);
  // TRLC-LINKS: REQ-SND-733
  function theFilesTheUnitDoesNotUseAreReadWithTheReason(): void {
    const b = new Writer().u16(1).str("a.ohx").str("damaged").finish();
    expect(readRefused(new Reader(b))).toEqual([{ file: "a.ohx", reason: "damaged" }]);
  }
  test("the files the unit does not use are read with the reason", theFilesTheUnitDoesNotUseAreReadWithTheReason);
  // TRLC-LINKS: REQ-SND-734
  async function aCableThatIsPulledEndsTheWaitingRequests(): Promise<void> {
    const send = vi.spyOn(unit, "send").mockImplementation(async () => {});
    const waiting = new Client(unit, 60_000).request(T.PING); // (so long that no timeout can end it)
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    unit.onClose();
    await expect(waiting).rejects.toThrow("The unit was disconnected.");
  }
  test("a cable that is pulled ends the waiting requests", aCableThatIsPulledEndsTheWaitingRequests);
  // TRLC-LINKS: REQ-SND-733
  async function theLoadIsToldWhileThePlayerAsksForIt(): Promise<void> {
    const seen = new Promise((ok) => (client.onMeter = ok));
    await client.subscribeMeters(10);
    expect(await seen).toMatchObject({ dsps: permille([0, 0]).map((load) => ({ load })) });
    await client.close();
  }
  test("the load is told while the player asks for it", theLoadIsToldWhileThePlayerAsksForIt);
  // TRLC-LINKS: REQ-SND-733
  async function aChangeOfTheLibraryIsTold(): Promise<void> {
    const told = vi.fn();
    client.onLibraryChanged = told;
    unit.onFrame(encodeFrame({ flags: F_EVENT, type: T.LIBRARY_CHANGED, seq: 0, payload: new Uint8Array() }));
    expect(told).toHaveBeenCalledOnce();
  }
  test("a change of the unit's library is told", aChangeOfTheLibraryIsTold);
});
// TRLC-LINKS: REQ-SND-723
async function theFileOfTheTestsIsOneThatTheStudioReads(): Promise<void> {
  expect((await readModule((await file()).data)).meta.module).toBe(DELAY);
}
test("the file of the tests is one that the studio reads", theFileOfTheTestsIsOneThatTheStudioReads);
