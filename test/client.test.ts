// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the client sends for each request and how it reads the answers (docs/editor-protocol.md §3).
// The unit here answers with bytes of the document, not with the studio's own trial unit.
import { describe, expect, test, vi } from "vitest";
import { fromHex, sha256, Writer } from "../src/lib/bytes.ts";
import { Client, type Transport } from "../src/lib/client.ts";
import { decodeFrame, encodeFrame, F_ERROR, F_EVENT, F_RESPONSE, type Frame, T } from "../src/lib/protocol.ts";
import { type RemoteItem, writeItem } from "../src/lib/records.ts";

const ID = "000102030405060708090a0b0c0d0e0f";
const w = () => new Writer();

/** A client, and a unit that gives these answers in turn; the last one again and again. */
// TRLC-LINKS: REQ-SND-737
function talk(...answers: Uint8Array[]): { client: Client; sent: () => [number, Uint8Array][]; unit: Transport } {
  const sent: Frame[] = [];
  const unit: Transport = {
    name: "test",
    onFrame: () => {},
    onClose: () => {},
    close: async () => {},
    send: async (b) => {
      const f = decodeFrame(b);
      const payload = answers[Math.min(sent.length, answers.length - 1)] ?? new Uint8Array();
      sent.push(f);
      queueMicrotask(() => unit.onFrame(encodeFrame({ ...f, flags: F_RESPONSE, payload })));
    },
  };
  return { client: new Client(unit, 500), sent: () => sent.map((f) => [f.type, f.payload]), unit };
}
interface Case {
  type: number;
  asks?: Writer;
  answer?: Uint8Array;
  run: (c: Client) => Promise<unknown>;
  gives?: unknown;
}
const NAMES = w().u16(2).u16(3).str("Lead").u16(7).str("Clean").finish();
const LIST = [
  { slot: 3, name: "Lead" },
  { slot: 7, name: "Clean" },
];
const LOAD = {
  answer: w().u16(400).u16(250).u16(1).str("too much").finish(),
  gives: { dsp: [400, 250], problems: ["too much"] },
};
const CASES: Record<string, Case> = {
  "asks what presets there are": {
    type: T.PRESET_LIST,
    answer: w().u16(7).u8(1).bytes(NAMES).finish(),
    run: (c) => c.presets(),
    gives: { current: 7, edited: true, list: LIST },
  },
  "reads a preset": {
    type: T.PRESET_GET,
    asks: w().u16(300),
    answer: w().str("{}").finish(),
    run: (c) => c.getPreset(300),
    gives: "{}",
  },
  "stores a preset": { type: T.PRESET_PUT, asks: w().u16(5).str("{}"), run: (c) => c.putPreset(5, "{}"), ...LOAD },
  "plays a preset without storing it": {
    type: T.PRESET_LIVE,
    asks: w().str("{}"),
    run: (c) => c.livePreset("{}"),
    ...LOAD,
  },
  "selects a preset": { type: T.PRESET_SELECT, asks: w().u16(5), run: (c) => c.selectPreset(5), ...LOAD },
  "deletes a preset": { type: T.PRESET_DELETE, asks: w().u16(5), run: (c) => c.deletePreset(5) },
  "keeps an item that presets use": {
    type: T.ITEM_DELETE,
    asks: w().bytes(fromHex(ID)).u8(0),
    answer: w().u8(0).bytes(NAMES).finish(),
    run: (c) => c.deleteItem(ID),
    gives: { deleted: false, usedBy: LIST },
  },
  "deletes an item in any case": {
    type: T.ITEM_DELETE,
    asks: w().bytes(fromHex(ID)).u8(1),
    answer: w().u8(1).u16(0).finish(),
    run: (c) => c.deleteItem(ID, true),
    gives: { deleted: true, usedBy: [] },
  },
  "allows an item": {
    type: T.ITEM_ALLOW,
    asks: w().bytes(fromHex(ID)).u8(0),
    answer: w().u8(1).u8(1).finish(),
    run: (c) => c.allowItem(ID),
    gives: { waits: true, held: true, namesake: false },
  },
  "allows an item that was held back": {
    type: T.ITEM_ALLOW,
    asks: w().bytes(fromHex(ID)).u8(1),
    answer: w().u8(0).u8(2).finish(),
    run: (c) => c.allowItem(ID, true),
    gives: { waits: false, held: false, namesake: true },
  },
  "asks for the files that are not used": {
    type: T.LIBRARY_REFUSED,
    answer: w().u16(1).str("a.ohx").str("damaged").finish(),
    run: (c) => c.refused(),
    gives: [{ file: "a.ohx", reason: "damaged" }],
  },
  "asks for the meters": { type: T.METER_SUBSCRIBE, asks: w().u16(250), run: (c) => c.subscribeMeters(250) },
};
// TRLC-LINKS: REQ-SND-732, REQ-SND-733, REQ-SND-737, REQ-SND-748
async function theClient(_: string, { type, asks = w(), answer = new Uint8Array(), run, gives }: Case): Promise<void> {
  const { client, sent } = talk(answer);
  expect(await run(client)).toEqual(gives);
  expect(sent()).toEqual([[type, asks.finish()]]);
}
test.each(Object.entries(CASES))("the client %s", theClient);

const FLAGS = {
  experimental: false,
  unfinished: false,
  signed: true,
  waiting: false,
  held: true,
  namesake: true,
  hasSource: false,
  large: true,
  wholeUnit: false,
};
const NUMBERS = {
  nIn: 1,
  nOut: 2,
  nParams: 3,
  events: 4,
  emits: 5,
  cycles: 60_000,
  codeWords48: 700,
  stateInt: 800,
  stateExt: 90_000,
};
const item = (n: number): RemoteItem => ({
  id: ID.replace("0f", `1${n}`),
  kind: 8,
  size: 1000 + n,
  name: `Sound ${n}`,
  redistributable: n === 1,
  uses: n,
  sound: { module: "org.a", version: "2.1.0", cls: "reverb", ...NUMBERS, ...FLAGS },
});
/** The answer with these of three items. */
// TRLC-LINKS: REQ-SND-733
function page(...numbers: number[]): Uint8Array {
  const a = w().u16(3).u16(numbers.length);
  for (const n of numbers) writeItem(a, item(n));
  return a.finish();
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-775
function marksHaveTheBitsOfTheProtocol(): void {
  const flags = (marks: Partial<typeof FLAGS>): number => {
    const { sound, ...rest } = item(1);
    const a = w();
    writeItem(a, { ...rest, redistributable: false, sound: { ...sound!, ...FLAGS, ...marks } });
    // They follow the id, the kind and the size.
    return new DataView(a.finish().buffer).getUint16(21, true);
  };
  const none = flags({});
  expect([flags({ experimental: true }) - none, flags({ unfinished: true }) - none]).toEqual([2, 256]);
}
test("the marks have the bits of the protocol", marksHaveTheBitsOfTheProtocol);
describe("a list or a file in several answers", () => {
  // TRLC-LINKS: REQ-SND-733
  async function eachAnswerContinuesTheList(): Promise<void> {
    const { client, sent } = talk(page(0, 1), page(2));
    expect(await client.library()).toEqual([item(0), item(1), item(2)]);
    expect(sent()).toEqual([0, 2].map((n) => [T.LIBRARY_LIST, w().u16(n).finish()]));
  }
  test("each answer continues the list", eachAnswerContinuesTheList);
  // TRLC-LINKS: REQ-SND-733
  async function aListThatEndsEarlyIsWhatThereIs(): Promise<void> {
    expect(await talk(page(0), page()).client.library()).toEqual([item(0)]);
  }
  test("a list that ends early is what there is", aListThatEndsEarlyIsWhatThereIs);
  // TRLC-LINKS: REQ-SND-733
  async function eachAnswerContinuesTheFile(): Promise<void> {
    const part = (...b: number[]) => w().u32(3).blob(Uint8Array.from(b)).finish();
    const { client, sent } = talk(part(7, 8), part(9));
    expect(await client.readFile(ID)).toEqual(Uint8Array.from([7, 8, 9]));
    const asks = (at: number) => w().bytes(fromHex(ID)).u32(at).u32(4032).finish();
    expect(sent()).toEqual([0, 2].map((at) => [T.ITEM_READ, asks(at)]));
    await expect(talk(part()).client.readFile(ID)).rejects.toThrow(/no data/);
  }
  test("each answer continues the file", eachAnswerContinuesTheFile);
});
// TRLC-LINKS: REQ-SND-739
async function anUploadSaysWhatItSendsAndHowFarItIs(): Promise<void> {
  const data = Uint8Array.from([1, 2, 3, 4, 5]);
  const begun = w().u32(77).u32(2).finish();
  const { client, sent } = talk(begun, begun, begun, begun, w().u16(0).bytes(fromHex(ID)).finish());
  const seen: number[] = [];
  expect(await client.upload({ kind: 4, data, filename: "x.ohi" }, (n) => seen.push(n))).toBe(ID);
  expect(seen).toEqual([2, 4, 5]);
  const piece = (at: number) => [
    T.UPLOAD_DATA,
    w()
      .u32(77)
      .u32(at)
      .blob(data.subarray(at, at + 2))
      .finish(),
  ];
  const begin = w()
    .u8(4)
    .u32(5)
    .bytes(await sha256(data))
    .str("x.ohi")
    .finish();
  expect(sent()).toEqual([[T.UPLOAD_BEGIN, begin], piece(0), piece(2), piece(4), [T.UPLOAD_END, w().u32(77).finish()]]);
}
test("an upload says what it sends and how far it is", anUploadSaysWhatItSendsAndHowFarItIs);

describe("what the unit says by itself", () => {
  const event = (type: number, payload: Uint8Array) => encodeFrame({ flags: F_EVENT, type, seq: 0, payload });
  // TRLC-LINKS: REQ-SND-733
  function troubleIsPassedOnInItsWords(code: number, what: string): void {
    const { client, unit } = talk();
    client.onTrouble = vi.fn();
    unit.onFrame(event(T.TROUBLE, w().u8(code).u8(1).u8(4).str("Big Hall was stopped.").finish()));
    expect(client.onTrouble).toHaveBeenCalledExactlyOnceWith({ what, message: "Big Hall was stopped." });
  }
  test.each([
    [1, "overrun"],
    [2, "refused"],
    [3, "stopped"],
    [9, "stopped"],
  ])("trouble %i is passed on as %s", troubleIsPassedOnInItsWords);
  // TRLC-LINKS: REQ-SND-733
  function theLoadOfBothDspsIsPassedOn(): void {
    const { client, unit } = talk();
    client.onMeter = vi.fn();
    unit.onFrame(event(T.METER, w().u16(100).u16(200).u16(300).u16(400).u16(0).finish()));
    expect(client.onMeter).toHaveBeenCalledExactlyOnceWith({
      dsps: [
        { load: 100, peak: 200 },
        { load: 300, peak: 400 },
      ],
    });
  }
  test("the load of both DSPs is passed on", theLoadOfBothDspsIsPassedOn);
  // TRLC-LINKS: REQ-SND-737
  async function anErrorThatCannotBeReadIsAnErrorAllTheSame(): Promise<void> {
    const { client, unit } = talk();
    unit.send = async (b) => unit.onFrame(encodeFrame({ ...decodeFrame(b), flags: F_ERROR | F_RESPONSE }));
    await expect(client.request(T.PING)).rejects.toMatchObject({
      code: 0,
      message: expect.stringContaining("cannot be read"),
    });
  }
  test("an error that cannot be read is an error all the same", anErrorThatCannotBeReadIsAnErrorAllTheSame);
});
// TRLC-LINKS: REQ-SND-737
async function tooLongIsSaidAtOnce(): Promise<void> {
  const { client, sent } = talk();
  for (const length of [5_000, 70_000])
    await expect(client.putPreset(0, "x".repeat(length))).rejects.toThrow(/too long/);
  expect(sent()).toEqual([]);
}
test("what is too long for the unit is not sent, and said in words", tooLongIsSaidAtOnce);
