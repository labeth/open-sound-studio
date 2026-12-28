// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whose a sound is, and what the player's key is put to. The files come from somebody else. The store is a map here.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { newSeed, publicKey, readModule, writeModule } from "../src/lib/ohx.ts";
import type { BuildRequest, BuildResult, UnitBuilder } from "../src/lib/unitbuild.ts";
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
vi.mock("../src/lib/faust.ts", () => import("./faustmock.ts"));
const build = vi.hoisted(() => vi.fn<UnitBuilder["build"]>());
vi.mock("../src/lib/unitbuild.ts", () => ({ builder: async () => ({ id: "test", build }) }));
const saved = vi.hoisted(() => [] as Uint8Array[]);
vi.mock("../src/state/files.ts", () => ({
  giveFile: async (b: Uint8Array) => void saved.push(b),
  fileName: (title: string, ext: string) => `${title}.${ext}`,
}));

const { notices } = await import("../src/state/app.ts");
const { findBuilder } = await import("../src/state/build.ts");
const { identity, useSeed } = await import("../src/state/identity.ts");
const { addToUnit, answerInstall, question } = await import("../src/state/install.ts");
const { sounds } = await import("../src/state/library.ts");
const makers = await import("../src/state/makers.ts");
const { loadNotes } = await import("../src/state/notes.ts");
const { exportSound, importFiles } = await import("../src/state/share.ts");
const { asOwn } = await import("../src/pages/create/whose.tsx");
const { connect, items } = await import("../src/state/unit.ts");
type Sound = import("../src/state/library.ts").Sound;

const SOURCE = `declare name "Glass";
declare author "A. Maker";
declare description "Rings";
declare helix_module "org.other.glass";
process = _;
`;
const theirs = newSeed();
/** What the builder makes of any source: a file with that source, which nobody has signed. */
// TRLC-LINKS: REQ-SND-656
async function aBuild({ source }: BuildRequest): Promise<BuildResult> {
  return { ok: true, ohx: await writeModule({ ...parts, source }, null), diagnostics: [] };
}
// TRLC-LINKS: REQ-SND-656
async function aPlayerWithAKey(): Promise<void> {
  stored.clear();
  build.mockReset().mockImplementation(aBuild);
  [sounds.value, notices.value, makers.origins.value, makers.makers.value] = [[], [], {}, {}];
  saved.length = 0;
  await Promise.all([findBuilder(), useSeed(newSeed()), connect("practice")]);
}
beforeEach(aPlayerWithAKey);
// TRLC-LINKS: REQ-SND-656
async function take(name: string, content: Uint8Array | string): Promise<Sound> {
  await importFiles([new File([content as BlobPart], name)]);
  expect(notices.value.filter((n) => n.tone === "bad")).toEqual([]);
  return sounds.value.find((s) => s.info.title === (name.endsWith(".dsp") ? "Glass" : parts.meta.name))!;
}
// TRLC-LINKS: REQ-SND-656
function theFile(version = "1.0.0"): Promise<Uint8Array> {
  return writeModule({ ...parts, source: SOURCE, meta: { ...parts.meta, version } }, theirs);
}
// TRLC-LINKS: REQ-SND-656
function signedOnTheUnit() {
  return items.value.map((i) => i.sound?.signed);
}

describe("the source of somebody else", () => {
  // TRLC-LINKS: REQ-SND-656
  async function isAskedAboutBeforeItIsBuilt(): Promise<void> {
    const s = await take("glass.dsp", SOURCE);
    await addToUnit(s);
    expect(question.value).toMatchObject({ file: null, stranger: { title: "Glass", author: "A. Maker" } });
    await answerInstall(false);
    expect([build.mock.calls.length, items.value]).toEqual([0, []]);
    await addToUnit(s);
    await answerInstall(true);
    expect([build.mock.calls.length, signedOnTheUnit()]).toEqual([1, [false]]);
    await addToUnit(s);
    expect(question.value).toBeNull(); // the player has agreed to this one
  }
  test("is asked about before it is built, and does not get the player's signature", isAskedAboutBeforeItIsBuilt);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-721
  async function staysSoAfterTheNextStart(): Promise<void> {
    const s = await take("glass.dsp", SOURCE);
    makers.origins.value = {};
    await loadNotes();
    expect([makers.isForeign(s), makers.seedFor(s)]).toEqual([true, null]);
  }
  test("stays so after the next start", staysSoAfterTheNextStart);
  // TRLC-LINKS: REQ-SND-656
  async function staysSoInACopy(): Promise<void> {
    const file = await take("glass.ohx", await theFile());
    const copy: Sound = { ...file, id: "my:copy", origin: "mine", file: undefined };
    await makers.descend(copy.id, file);
    makers.allowHere(copy);
    const second: Sound = { ...copy, id: "my:second" };
    await makers.descend(second.id, copy.id);
    expect([copy, second].map((s) => [makers.isForeign(s), makers.seedFor(s)])).toEqual([
      [true, null],
      [true, null],
    ]);
    expect(makers.originOf(second)?.signer).toBe(await publicKey(theirs));
    expect(makers.originOf(second)?.allowed).toBeUndefined(); // it is another program by now
  }
  test("stays so in a copy that is edited, and in a copy of that", staysSoInACopy);
  // TRLC-LINKS: REQ-SND-656
  async function isSignedAfterItWasTakenOver(): Promise<void> {
    const s = await take("glass.dsp", SOURCE);
    makers.takeOver(s.id);
    await exportSound(s, true);
    expect((await readModule(saved[0])).signer).toBe(identity.value.pub);
    expect(makers.originOf(s)).toMatchObject({ author: "A. Maker" });
  }
  test("is signed when the player has taken it over, and its first maker stays known", isSignedAfterItWasTakenOver);
  // TRLC-LINKS: REQ-SND-656
  function namesItsFirstMaker(): void {
    const from = { title: "Glass", author: "A. Maker", signer: null };
    const mine = asOwn(SOURCE, from, "Me");
    expect(mine).toContain('declare author "Me";');
    expect(mine).toContain('declare description "Rings (after Glass by A. Maker)";');
    expect(asOwn(mine, from, "Me")).toBe(mine);
    expect(asOwn("process = _;", { ...from, author: "" }, "")).toContain("(after Glass by somebody who gave no name)");
  }
  test("names its first maker when it is taken over", namesItsFirstMaker);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-725
  async function ofThePlayerIsSigned(): Promise<void> {
    const own = { ...(await take("glass.dsp", SOURCE)), id: "my:own" };
    await exportSound(own, true);
    expect((await readModule(saved[0])).signer).toBe(identity.value.pub);
    const library: Sound = { ...own, id: "lib:own", origin: "library" };
    expect([makers.seedFor(library), makers.originOf(library)]).toEqual([null, undefined]);
  }
  test("is told from the player's own, which is signed, and from the library, which is not", ofThePlayerIsSigned);
});

describe("the file of somebody else", () => {
  // TRLC-LINKS: REQ-SND-656
  async function isNotSignedAnewWithoutItsSource(): Promise<void> {
    await exportSound(await take("glass.ohx", await theFile()), false);
    const f = await readModule(saved[0]);
    expect([f.source, f.signer]).toEqual([null, null]);
  }
  test("does not get the player's signature when it is passed on without its source", isNotSignedAnewWithoutItsSource);
  // TRLC-LINKS: REQ-SND-656, REQ-SND-726
  async function isPassedOnAsItCame(): Promise<void> {
    const came = await theFile();
    await exportSound(await take("glass.ohx", came), true);
    expect(saved).toEqual([came]);
  }
  test("is passed on as it came, with its maker's signature", isPassedOnAsItCame);
  // TRLC-LINKS: REQ-SND-657
  async function isBuiltFromItsSource(): Promise<void> {
    await addToUnit(await take("glass.ohx", await theFile()));
    await answerInstall(true, { fromSource: true });
    expect(build.mock.calls[0][0]).toMatchObject({ source: SOURCE, experimental: false });
    expect(signedOnTheUnit()).toEqual([false]);
  }
  test("is built here from its source when the player says so", isBuiltFromItsSource);
  // TRLC-LINKS: REQ-SND-657
  async function goesAsItIs(): Promise<void> {
    await addToUnit(await take("glass.ohx", await theFile()));
    await answerInstall(true);
    expect([build.mock.calls.length, signedOnTheUnit()]).toEqual([0, [true]]);
  }
  test("goes as it is when the player takes the ready program", goesAsItIs);
});

describe("a maker", () => {
  /** Is a second sound with the same key asked about because of who made it? */
  // TRLC-LINKS: REQ-SND-659
  async function another(version: string): Promise<boolean> {
    sounds.value = [];
    await addToUnit(await take("later.ohx", await theFile(version)));
    const asked = !!question.value?.stranger;
    if (question.value) await answerInstall(false);
    return asked;
  }
  // TRLC-LINKS: REQ-SND-659
  async function isNotTrustedInPassing(): Promise<void> {
    await addToUnit(await take("glass.ohx", await theFile()));
    await answerInstall(true);
    expect([makers.makers.value, await another("1.1.0")]).toEqual([{}, true]);
  }
  test("is not trusted because one sound was added", isNotTrustedInPassing);
  // TRLC-LINKS: REQ-SND-659
  async function isTrustedUntilThePlayerEndsIt(): Promise<void> {
    await addToUnit(await take("glass.ohx", await theFile()));
    await answerInstall(true, { trustMaker: true });
    makers.makers.value = {};
    await loadNotes();
    expect(await another("1.1.0")).toBe(false);
    const key = await publicKey(theirs);
    makers.distrust(key);
    expect([await another("1.2.0"), stored.get("kv/makers")]).toEqual([true, {}]);
    makers.trust(key, "A");
    makers.distrustAll();
    expect([key, null, identity.value.pub].map((k) => makers.isKnown(k))).toEqual([false, false, true]);
  }
  test("is trusted when the player says so, until the player ends it", isTrustedUntilThePlayerEndsIt);
});
