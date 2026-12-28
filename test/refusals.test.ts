// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the trial unit refuses, with the code of the protocol and the words that the player reads.
import { beforeEach, describe, expect, test } from "vitest";
import { Reader, Writer } from "../src/lib/bytes.ts";
import { Client } from "../src/lib/client.ts";
import { KIND_IR } from "../src/lib/dataitem.ts";
import { MockUnit } from "../src/lib/mockunit.ts";
import { KIND_MODULE, writeModule } from "../src/lib/ohx.ts";
import { E, T } from "../src/lib/protocol.ts";
import { parts } from "./helpers.ts";

let client: Client;
beforeEach(async () => {
  client = new Client(await new MockUnit(undefined, () => {}).init(), 2000);
});
type Fill = (w: Writer) => Writer;
// TRLC-LINKS: REQ-SND-741
async function refusal([type, fill]: [number, Fill], why: { code: number; message: string }): Promise<void> {
  await expect(client.request(type, fill(new Writer()).finish())).rejects.toMatchObject(why);
}
const NONE = new Uint8Array(16);
const SHA = new Uint8Array(32);
const MB = 1024 * 1024;
const REFUSALS: [string, number, Fill, number, string][] = [
  ["a message of another protocol", 0x7777, (w) => w, E.UNKNOWN_TYPE, "The unit does not know this message"],
  ["an item that it has not", T.ITEM_DELETE, (w) => w.bytes(NONE).u8(0), E.NO_SUCH, "This item is not on the unit"],
  [
    "a file of another kind",
    T.UPLOAD_BEGIN,
    (w) => w.u8(99).u32(10).bytes(SHA).str("x.ohx"),
    E.NOT_SUPPORTED,
    "The unit does not take files of this kind",
  ],
  [
    "a file that is too large",
    T.UPLOAD_BEGIN,
    (w) =>
      w
        .u8(KIND_MODULE)
        .u32(MB + 1)
        .bytes(SHA)
        .str("x.ohx"),
    E.BAD_PAYLOAD,
    "The file is empty or above 1 MB",
  ],
  ["the end of no transfer", T.UPLOAD_END, (w) => w.u32(9), E.TRANSFER, "This transfer is not open"],
  ["a slot that it has not", T.PRESET_SELECT, (w) => w.u16(999), E.NO_SUCH, "There is no such preset"],
  ["an empty slot", T.PRESET_GET, (w) => w.u16(5), E.NO_SUCH, "This place is empty"],
];
describe("the trial unit refuses", () => {
  for (const [what, type, fill, code, message] of REFUSALS) test(what, () => refusal([type, fill], { code, message }));
});

// TRLC-LINKS: REQ-SND-739
async function begin(kind: number, data: Uint8Array, hashed = data): Promise<number> {
  const sha = new Uint8Array(await crypto.subtle.digest("SHA-256", hashed.slice()));
  const what = new Writer().u8(kind).u32(data.length).bytes(sha).str("x.ohx").finish();
  return new Reader(await client.request(T.UPLOAD_BEGIN, what)).u32();
}
describe("of a transfer, the trial unit refuses", () => {
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function dataWithAGap(): Promise<void> {
    const id = await begin(KIND_MODULE, Uint8Array.from([1, 2, 3]));
    const late: Fill = (w) =>
      w
        .u32(id)
        .u32(2)
        .blob(Uint8Array.from([3]));
    await refusal([T.UPLOAD_DATA, late], { code: E.TRANSFER, message: "The data came in the wrong order" });
  }
  test("data that leaves a gap", dataWithAGap);
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function anEndThatIsTooEarly(): Promise<void> {
    const id = await begin(KIND_MODULE, Uint8Array.from([1, 2, 3]));
    await refusal([T.UPLOAD_END, (w) => w.u32(id)], { code: E.TRANSFER, message: "The file is not complete" });
  }
  test("an end before all of it is there", anEndThatIsTooEarly);
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function whatChangedOnTheWay(): Promise<void> {
    const data = Uint8Array.from([1, 2, 3]);
    const id = await begin(KIND_MODULE, data, Uint8Array.from([1, 2, 4]));
    await client.request(T.UPLOAD_DATA, new Writer().u32(id).u32(0).blob(data).finish());
    await refusal([T.UPLOAD_END, (w) => w.u32(id)], {
      code: E.VERIFY_FAILED,
      message: "The file was damaged on the way",
    });
  }
  test("data that changed on the way", whatChangedOnTheWay);
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  async function anotherKind(): Promise<void> {
    const data = await writeModule(parts, null);
    const id = await begin(KIND_IR, data);
    await client.request(T.UPLOAD_DATA, new Writer().u32(id).u32(0).blob(data).finish());
    await refusal([T.UPLOAD_END, (w) => w.u32(id)], {
      code: E.VERIFY_FAILED,
      message: "Damaged file: another kind than announced",
    });
  }
  test("a sound that was announced as something else", anotherKind);
});
// TRLC-LINKS: REQ-SND-732, REQ-SND-741
async function aFullUnitSaysSo(): Promise<void> {
  const files = Object.fromEntries(
    await Promise.all(
      Array.from({ length: 256 }, async (_, n) => {
        const meta = { ...parts.meta, module: `org.example.n${n}` };
        return [String(n), await writeModule({ ...parts, meta }, null)] as const;
      }),
    ),
  );
  client = new Client(
    await new MockUnit({ files, presets: {}, slot: 0, live: null, allowed: [] }, () => {}).init(),
    2000,
  );
  await client.hello();
  expect(await client.library()).toHaveLength(256);
  const one: Fill = (w) => w.u8(KIND_MODULE).u32(10).bytes(SHA).str("x.ohx");
  await refusal([T.UPLOAD_BEGIN, one], { code: E.STORAGE_FULL, message: "The library is full: remove something" });
}
test("a unit with 256 items takes no more", aFullUnitSaysSo);
