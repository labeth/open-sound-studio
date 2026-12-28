// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { readContainer, writeContainer } from "../src/lib/container.ts";
import { type ModuleParts, measuredOf, newSeed, publicKey, readModule, writeModule } from "../src/lib/ohx.ts";
import { parts, partsWith } from "./helpers.ts";

const written = async (p: Partial<ModuleParts>) => readModule(await writeModule(partsWith(p), null));
const sized = (size: "large" | "unit", images: number) => ({
  header: { ...parts.header, size },
  images: Array.from({ length: images }, () => parts.images[0]),
});
// TRLC-LINKS: REQ-SND-723
async function aModuleSurvivesTheRoundTrip(): Promise<void> {
  expect(await written({})).toMatchObject({ ...parts, signer: null });
}
test("a module survives the round trip", aModuleSurvivesTheRoundTrip);
// TRLC-LINKS: REQ-SND-723, REQ-SND-733, REQ-SND-775
async function sizeAndMarksAreKeptInTheHeader(): Promise<void> {
  expect(
    (await written({ ...sized("large", 1), header: { ...parts.header, size: "large", experimental: true } })).header,
  ).toMatchObject({ size: "large", experimental: true });
  expect((await written(sized("unit", 2))).images).toHaveLength(2);
  const { header } = await written({ header: { ...parts.header, unfinished: true } });
  expect(header).toMatchObject({ size: "normal", experimental: false, unfinished: true });
}
test("size and marks are kept in the header", sizeAndMarksAreKeptInTheHeader);
// TRLC-LINKS: REQ-SND-725
async function aSignatureNamesItsKey(): Promise<void> {
  const seed = newSeed();
  expect((await readModule(await writeModule(parts, seed))).signer).toBe(await publicKey(seed));
}
test("a signature names its key", aSignatureNamesItsKey);
// TRLC-LINKS: REQ-SND-724, REQ-SND-725
async function everyChangedByteOutsidePaddingIsRefused(): Promise<void> {
  const b = await writeModule(parts, newSeed());
  const same = await readModule(b);
  for (let i = 0; i < b.length; i += 7) {
    const c = b.slice();
    c[i] ^= 0x40;
    const r = await readModule(c).catch(() => null);
    // Only alignment bytes are outside every checksum; they change the id and nothing else.
    if (r) expect({ ...r, id: 0, bytes: 0 }).toEqual({ ...same, id: 0, bytes: 0 });
  }
}
test("every changed byte outside padding is refused", everyChangedByteOutsidePaddingIsRefused);
// TRLC-LINKS: REQ-SND-725
async function aChunkBehindTheSignatureIsRefused(): Promise<void> {
  const chunks = readContainer(await writeModule(parts, newSeed()), "OHSX");
  await expect(
    readModule(writeContainer("OHSX", [...chunks, { tag: "XTRA", data: new Uint8Array(4) }], true)),
  ).rejects.toThrow(/not the last part/);
}
test("a chunk behind the signature is refused", aChunkBehindTheSignatureIsRefused);
// TRLC-LINKS: REQ-SND-067, REQ-SND-724
async function aWholeUnitSoundHasTwoPrograms(): Promise<void> {
  const [image] = parts.images;
  const header = { ...parts.header, size: "unit" as const };
  expect((await written({ header, images: [image, image] })).images).toHaveLength(2);
  await expect(written({ header, images: [image] })).rejects.toThrow(/wrong number of DSP/);
  await expect(written({ images: [image, image] })).rejects.toThrow(/wrong number of DSP/);
}
test("a sound for the whole unit has a program for each DSP, others have one", aWholeUnitSoundHasTwoPrograms);
const CAB = { ...parts.params[0], integer: true, smooth: false, resource: "ir" as const };
// TRLC-LINKS: REQ-SND-723, REQ-SND-724, REQ-SND-770
async function whatASoundPlaysOfAResponseIsInItsHeader(): Promise<void> {
  const header = { ...parts.header, irSamples: 1920 };
  expect((await written({ header, params: [CAB] })).header.irSamples).toBe(1920);
  await expect(written({ header })).rejects.toThrow(/more of an impulse response/);
  const more = { ...header, irSamples: 144_001 };
  await expect(written({ header: more, params: [CAB] })).rejects.toThrow(/more of an impulse response/);
}
test("what a sound plays of a response is in its header", whatASoundPlaysOfAResponseIsInItsHeader);
// TRLC-LINKS: REQ-SND-723, REQ-SND-724, REQ-SND-977
async function aSwitchThatHoldsTheLevelIsKept(): Promise<void> {
  const freeze = {
    ...parts.params[0],
    integer: true,
    smooth: false,
    min: 0,
    max: 1,
    def: 0,
    step: 1,
    hold: true as const,
  };
  expect((await written({ params: [freeze], presets: [] })).params).toEqual([freeze]);
}
test("a switch that holds the level is kept", aSwitchThatHoldsTheLevelIsKept);
// TRLC-LINKS: REQ-SND-733
function whatASoundTakesIsReadFromItsFile(): void {
  const image = new Uint8Array(64);
  const v = new DataView(image.buffer);
  v.setUint32(20, 100, true);
  v.setUint32(24, 23, true);
  const { header } = parts;
  const all = { code: 321, state: 100, data: 123 };
  expect(measuredOf({ header, images: [parts.images[0], image] })).toEqual({ cycles: 4200, ...all });
  expect(measuredOf({ header: { ...header, cycles: 0 }, images: [image] })).toEqual({ cycles: 5000, ...all });
}
test("what a sound takes is read from its file", whatASoundTakesIsReadFromItsFile);
describe("a file is refused", () => {
  // TRLC-LINKS: REQ-SND-724
  async function ofAnotherFormatVersion(): Promise<void> {
    const b = await writeModule(parts, null);
    b[4] = 2;
    await expect(readModule(b)).rejects.toThrow(/newer version of the format/);
  }
  test("of another format version", ofAnotherFormatVersion);
  // TRLC-LINKS: REQ-SND-724
  async function ofAnotherKind(): Promise<void> {
    const image = writeContainer("OHSI", readContainer(await writeModule(parts, null), "OHSX"), true);
    await expect(readModule(image)).rejects.toThrow(/not a sound file \(\.ohx\)/);
  }
  test("of another kind", ofAnotherKind);
});
describe("a file with the wrong parts is refused", () => {
  // TRLC-LINKS: REQ-SND-724
  async function wrongNumberOfPrograms(_: string, p: Partial<ModuleParts>): Promise<void> {
    await expect(written(p)).rejects.toThrow(/number of DSP programs/);
  }
  test.each<[string, Partial<ModuleParts>]>([
    ["no program", { images: [] }],
    ["two programs in a normal sound", { images: [parts.images[0], parts.images[0]] }],
    ["one program in a whole-unit sound", sized("unit", 1)],
    ["three in a whole-unit sound", sized("unit", 3)],
  ])("%s", wrongNumberOfPrograms);
  // TRLC-LINKS: REQ-SND-724
  async function aPartTwice(): Promise<void> {
    const chunks = readContainer(await writeModule(parts, null), "OHSX");
    await expect(
      readModule(writeContainer("OHSX", [...chunks, chunks.find((c) => c.tag === "META")!], true)),
    ).rejects.toThrow(/twice/);
  }
  test("a part twice", aPartTwice);
  // TRLC-LINKS: REQ-SND-724
  async function flagsThatNobodyKnows(): Promise<void> {
    const chunks = readContainer(await writeModule(parts, null), "OHSX");
    for (const f of [6, 16]) {
      const head = chunks[0].data.slice();
      head[48] = f;
      await expect(
        readModule(writeContainer("OHSX", [{ tag: "MXHD", data: head }, ...chunks.slice(1)], true)),
      ).rejects.toThrow(/flags/);
    }
  }
  test("flags that nobody knows", flagsThatNobodyKnows);
  // TRLC-LINKS: REQ-SND-724
  async function anotherHeader(_: string, word: number, says: RegExp): Promise<void> {
    const [first, ...rest] = readContainer(await writeModule(parts, null), "OHSX");
    const data = first.data.slice();
    new DataView(data.buffer).setUint32(4 * word, 7, true);
    await expect(readModule(writeContainer("OHSX", [{ tag: "MXHD", data }, ...rest], true))).rejects.toThrow(says);
  }
  test.each([
    ["another engine version", 0, /another engine version/],
    ["another number of parameters", 3, /another number of parameters/],
  ])("%s", anotherHeader);
  // TRLC-LINKS: REQ-SND-725
  async function aSignatureOfAnotherContent(): Promise<void> {
    // Whole and in order, every checksum right: only the signature can tell.
    const chunks = readContainer(await writeModule(parts, newSeed()), "OHSX");
    const other = readContainer(await writeModule({ ...parts, source: "process = _*2;" }, null), "OHSX");
    const mixed = chunks.map((c) => other.find((o) => o.tag === c.tag) ?? c);
    await expect(readModule(writeContainer("OHSX", mixed, true))).rejects.toThrow(/changed after it was signed/);
  }
  test("a signature of another content", aSignatureOfAnotherContent);
  // TRLC-LINKS: REQ-SND-724
  async function aMissingPart(): Promise<void> {
    const chunks = readContainer(await writeModule(parts, null), "OHSX").filter((c) => c.tag !== "PARM");
    await expect(readModule(writeContainer("OHSX", chunks, true))).rejects.toThrow(/PARM/);
  }
  test("a missing part", aMissingPart);
});
