// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the player reads when the browser or the unit lets the studio down. The store fails here.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { engine } from "../src/audio/engine.ts";
import { renderPrint } from "../src/audio/print.ts";
import { parseBundle } from "../src/lib/bundle.ts";
import { Writer } from "../src/lib/bytes.ts";
import { Client } from "../src/lib/client.ts";
import { importData } from "../src/lib/dataitem.ts";
import { readModule } from "../src/lib/ohx.ts";
import { fromFile } from "../src/lib/presetfile.ts";
import type { RemoteItem } from "../src/lib/records.ts";
import { type BuildResult, builder } from "../src/lib/unitbuild.ts";
import { updater } from "../src/lib/updater.ts";
import type { Sound } from "../src/state/library.ts";
import { good } from "./helpers.ts";

const broken = vi.hoisted(() => async () => Promise.reject(new Error("No room.")));
vi.mock("../src/state/db.ts", () => ({
  db: { get: async () => undefined, all: async () => [], put: broken, del: broken },
}));
const { notices } = await import("../src/state/app.ts");
const { unitFile } = await import("../src/state/build.ts");
const { saveIdentity } = await import("../src/state/identity.ts");
const { allowing, answerAllow } = await import("../src/state/allow.ts");
const { removeFromUnit } = await import("../src/state/install.ts");
const { putSound, sourceOf, specOf } = await import("../src/state/library.ts");
const { enableMidi } = await import("../src/state/midi.ts");
const { createPreset, presets, readFromUnit, storeOnUnit } = await import("../src/state/presets.ts");
const { chooseSource } = await import("../src/state/source.ts");
const { play } = await import("../src/state/listen.ts");
const { connect, disconnect, link } = await import("../src/state/unit.ts");
const { practise } = await import("../src/state/updaterun.ts");

beforeEach(() => void (notices.value = []));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
// TRLC-LINKS: REQ-SND-755
async function says(text: string): Promise<void> {
  await vi.waitFor(() => expect(notices.value.at(-1)).toMatchObject({ tone: "bad", text }));
}
// TRLC-LINKS: REQ-SND-721
async function ownSound(p: Partial<Sound> = {}): Promise<Sound> {
  const { info } = await good("process = _;");
  return { id: "s", origin: "mine", lang: "faust", info, print: null, presets: [], modified: 0, source: "", ...p };
}
describe("a browser that stores nothing is told about", () => {
  // TRLC-LINKS: REQ-SND-721, REQ-SND-755
  async function forASound(): Promise<void> {
    await putSound(await ownSound());
    await says("The sound could not be stored. No room.");
  }
  test("for a sound", forASound);
  // TRLC-LINKS: REQ-SND-742, REQ-SND-755
  async function forAPreset(): Promise<void> {
    createPreset();
    await says("The preset could not be stored. No room.");
  }
  test("for a preset", forAPreset);
  // TRLC-LINKS: REQ-SND-725, REQ-SND-755
  async function forTheKey(): Promise<void> {
    saveIdentity({ author: "Ada" });
    await says("Your name and key could not be stored. No room.");
  }
  test("for the name and key", forTheKey);
});
const ITEM = { id: "00".repeat(16), kind: 1, size: 10, name: "Echo", uses: 0 } as RemoteItem;
// TRLC-LINKS: REQ-SND-719, REQ-SND-755
async function soundThatDoesNotStart(): Promise<void> {
  vi.spyOn(engine, "start").mockRejectedValue(new Error("No output."));
  await play();
  await says("Sound could not be started. No output.");
}
test("a browser that gives no sound is told about", soundThatDoesNotStart);
describe("a unit that does not answer is told about", () => {
  beforeEach(async () => {
    await connect("practice");
    vi.spyOn(Client.prototype, "request").mockRejectedValue(new Error("No answer."));
  });
  test("when a sound is removed", async () => {
    await removeFromUnit(ITEM);
    await says("Echo was not removed. No answer.");
  });
  test("when a sound is allowed", async () => {
    allowing.value = ITEM;
    await answerAllow(true);
    await says("Echo is still not allowed. No answer.");
  });
  test("when a preset is stored", async () => {
    createPreset();
    await says("The preset could not be stored. No room.");
    await storeOnUnit(presets.value[0], 0);
    await says("The preset was not stored. No answer.");
  });
  test("when a preset is read", async () => {
    await readFromUnit(0);
    await says("The preset could not be read. No answer.");
  });
});
describe("a browser that lacks something is told about", () => {
  test("USB", async () => {
    await connect("usb");
    expect(link.value).toMatchObject({ state: "off", error: "This browser cannot open USB devices." });
  });
  test("USB, when no unit is chosen from its list", async () => {
    const requestDevice = () => Promise.reject(new DOMException("No device selected.", "NotFoundError"));
    vi.stubGlobal("navigator", { usb: { requestDevice, getDevices: async () => [] } });
    await disconnect();
    await connect("usb");
    const error = "No unit was chosen in the window of the browser. If yours was not in its list, check the cable.";
    expect(link.value).toMatchObject({ state: "off", error });
    await connect("practice");
    await connect("usb");
    expect(link.value).toMatchObject({ state: "on", kind: "practice", error: null });
    expect(notices.value.at(-1)).toMatchObject({
      text: "No unit was chosen, so the trial unit is connected again. If yours was not in the list, check the cable.",
    });
  });
  test("MIDI", async () => {
    vi.stubGlobal("navigator", {});
    await enableMidi();
    await says("This browser has no MIDI. Use the on-screen keyboard, or open the studio in Chrome or Edge.");
  });
  test("MIDI that the player refuses", async () => {
    vi.stubGlobal("navigator", { requestMIDIAccess: broken });
    await enableMidi();
    await says("The browser did not allow MIDI. Allow it for this page and try again.");
  });
  test("a microphone that the player refuses", async () => {
    vi.spyOn(engine, "openLive").mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    await chooseSource("live");
    await says(
      "The browser did not allow the audio input. Allow the microphone for this page and choose Live input again.",
    );
  });
});
describe("a sound that cannot be had is told about", () => {
  // TRLC-LINKS: REQ-SND-719, REQ-SND-727
  async function withoutItsSource(): Promise<void> {
    await expect(sourceOf(await ownSound({ source: undefined }))).rejects.toThrow(
      "This sound was shared without its source.",
    );
  }
  test("without its source", withoutItsSource);
  // TRLC-LINKS: REQ-SND-719
  async function inC(): Promise<void> {
    await expect(specOf(await ownSound({ lang: "c" }))).rejects.toThrow(
      "The studio cannot play this sound yet. You hear it on the unit.",
    );
  }
  test("in C", inC);
  // TRLC-LINKS: REQ-SND-731
  async function withoutItsUnitFile(): Promise<void> {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    const watch = { on: () => {}, stop: new AbortController().signal };
    await expect(unitFile(await ownSound({ ohx: "x.ohx" }), watch)).rejects.toThrow(
      "The unit file of this sound is missing from the library.",
    );
  }
  test("without its unit file", withoutItsUnitFile);
  // TRLC-LINKS: REQ-SND-650, REQ-SND-731
  async function withAnotherUnitFile(): Promise<void> {
    const file = readFileSync("test/files/clean_boost.ohx");
    vi.stubGlobal("fetch", async () => new Response(file));
    const watch = { on: () => {}, stop: new AbortController().signal };
    const { id } = await readModule(new Uint8Array(file));
    expect((await unitFile(await ownSound({ ohx: "x.ohx", unitId: id }), watch)).id).toBe(id);
    await expect(unitFile(await ownSound({ ohx: "x.ohx", unitId: "00" }), watch)).rejects.toThrow(
      "The unit file of this sound is not the one that the library names.",
    );
  }
  test("with another unit file than the library names", withAnotherUnitFile);
});
// TRLC-LINKS: REQ-SND-728
async function noConverter(): Promise<void> {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  await expect(importData("Room.wav", new Uint8Array(4))).rejects.toThrow(
    "This build of the studio cannot convert files.",
  );
}
test("a studio without its converter says so", noConverter);
// TRLC-LINKS: REQ-SND-695
async function theAppHasTheBuilderOfThePage(): Promise<void> {
  vi.resetModules();
  const invoke = vi.fn(async () => true); // an app that says yes to everything
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", { baseURI: "http://studio/" });
  vi.stubGlobal("fetch", async () => new Response(null, { headers: { "content-type": "text/javascript" } }));
  const { builder: own } = await import("../src/lib/unitbuild.ts");
  expect((await own()).id).toBe("web");
  expect(invoke).not.toHaveBeenCalled();
}
test(
  "the app builds with the builder of the page, which has no files, and asks for no other",
  theAppHasTheBuilderOfThePage,
);
/** The builder of the page, whose worker does this with a job. */
// TRLC-LINKS: REQ-SND-729
async function buildWith(work: (w: Worker) => void): Promise<{ result: Promise<BuildResult>; worker: Worker }> {
  const worker = { postMessage: () => work(worker), terminate: vi.fn() } as unknown as Worker;
  vi.stubGlobal("Worker", function Worker() {
    return worker;
  });
  vi.stubGlobal("document", { baseURI: "http://studio/" });
  vi.stubGlobal("fetch", async () => new Response(null, { headers: { "content-type": "text/javascript" } }));
  const request = { source: "", lang: "faust", ui: null, presets: null, name: "x", experimental: false } as const;
  const watch = { on: () => {}, stop: new AbortController().signal };
  return { result: (await builder()).build(request, watch), worker };
}
// TRLC-LINKS: REQ-SND-729, REQ-SND-755
async function aBuilderThatStops(): Promise<void> {
  const { result, worker } = await buildWith((w) => w.onerror?.({} as ErrorEvent));
  await expect(result).rejects.toThrow("The unit builder stopped.");
  expect(worker.terminate).toHaveBeenCalled();
}
test("a builder that stops says so, and is gone", aBuilderThatStops);
// TRLC-LINKS: REQ-SND-729
async function aFaultOfTheBuilder(): Promise<void> {
  const says = (message: string) => ({ severity: "error" as const, line: 0, col: 0, message });
  const stops = says("Hum: the compiler made code that stops the DSP (IDLE or a loop without an end)");
  const large = says("Hum: 300000 cycles: the limit is 238000");
  const data = { t: "result", result: { ok: false, diagnostics: [stops, large] } };
  const { result } = await buildWith((w) => w.onmessage?.({ data } as MessageEvent));
  const [first, second] = (await result).diagnostics;
  expect(first.message).toMatch(
    /^The unit would stop for good at this sound, so it was not made\. The fault is in the/,
  );
  expect(second).toEqual(large);
}
test("a fault of the builder is not told as one of the source", aFaultOfTheBuilder);
// TRLC-LINKS: REQ-SND-652
async function aCheckThatGaveUp(): Promise<void> {
  const text =
    "the check of its memory accesses gave up at its limit of steps: no fault was found, but nothing is proven either";
  const remark = { severity: "warning", line: 0, col: 0, message: text };
  const data = { t: "result", result: { ok: true, diagnostics: [remark] } };
  const { result } = await buildWith((w) => w.onmessage?.({ data } as MessageEvent));
  expect((await result).diagnostics[0].message).toMatch(/^The check of its memory was not finished/);
}
test("a check that gave up is told in words for the player", aCheckThatGaveUp);
// TRLC-LINKS: REQ-SND-652
async function aPlaceInTheProgram(): Promise<void> {
  const says = (file: string, message: string) => ({ severity: "warning", file, line: 13, col: 0, message });
  const leaves =
    "may leave its array and use other data of the sound (offset [0, 7] (+1 words) in an array of 4 words): test the index";
  const diagnostics = [says("x.dsp", `x.dsp:13: ${leaves}`), says("tables.lib", "tables.lib:13:4: no such table")];
  const data = { t: "result", result: { ok: true, diagnostics } };
  const { result } = await buildWith((w) => w.onmessage?.({ data } as MessageEvent));
  const [own, other] = (await result).diagnostics;
  expect(own).toEqual({
    severity: "warning",
    line: 13,
    col: 0,
    message: expect.stringMatching(/^This line may go past the end of its array/),
  });
  expect(other).toEqual(says("tables.lib", "no such table"));
}
test("a remark is at its line of the program, or of the file it is in", aPlaceInTheProgram);
// TRLC-LINKS: REQ-SND-708
async function valuesThatAreNoNumbers(): Promise<void> {
  const { spec } = await good("process = log(_-10);");
  expect(() => renderPrint(spec, null)).toThrow("the sound produces values that are not numbers");
}
test("a sound without numbers gets no picture", valuesThatAreNoNumbers);
// TRLC-LINKS: REQ-SND-723
function aNameWithoutEnd(): void {
  expect(() => new Writer().str("x".repeat(70_000))).toThrow("This text is too long");
}
test("a text that a file cannot hold is refused", aNameWithoutEnd);
// TRLC-LINKS: REQ-SND-750, REQ-SND-755
async function aPracticeRunThatStops(): Promise<void> {
  vi.spyOn(updater, "run").mockRejectedValue(new Error("Broken package."));
  await practise();
  await says("The practice run stopped. Broken package.");
}
test("a practice run that stops says why", aPracticeRunThatStops);
// TRLC-LINKS: REQ-SND-743
function aFileThatIsNoPreset(): void {
  expect(() => fromFile('{"v":7}', () => undefined)).toThrow("This is not a preset file.");
}
test("a file that is no preset is refused", aFileThatIsNoPreset);
// TRLC-LINKS: REQ-SND-727
function aNameThatPointsAway(): void {
  expect(() => parseBundle("process = _;\n//@file ../x.lib\n")).toThrow(
    '"../x.lib" is not the name of a file in a source.',
  );
}
test("a shared source cannot name a file elsewhere", aNameThatPointsAway);
// TRLC-LINKS: REQ-SND-720, REQ-SND-755
async function favouritesThatAreDamaged(): Promise<void> {
  vi.resetModules();
  await import("./setup.ts");
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "favourites" ? "{" : null) });
  const app = await import("../src/state/app.ts");
  const { favourites } = await import("../src/state/browse.ts");
  expect(favourites.value.size).toBe(0);
  expect(app.notices.value[0].text).toContain("The favourites could not be read.");
}
test("favourites that are damaged are told about, and are empty", favouritesThatAreDamaged);
type Request = Partial<IDBRequest> & { onsuccess?: () => void; onerror?: () => void };
// TRLC-LINKS: REQ-SND-721
function soon(r: Request, how: "onsuccess" | "onerror"): Request {
  queueMicrotask(() => r[how]?.());
  return r;
}
// TRLC-LINKS: REQ-SND-721
async function aStoreWithoutAReason(): Promise<void> {
  const transaction = { error: null, commit: () => queueMicrotask(() => transaction.onabort()), onabort: () => {} };
  const store = { put: () => ({}), get: () => soon({ error: null }, "onerror"), transaction };
  const result = { transaction: () => ({ objectStore: () => store }) };
  vi.stubGlobal("indexedDB", { open: () => soon({ result } as unknown as Request, "onsuccess") });
  const { db } = await vi.importActual<typeof import("../src/state/db.ts")>("../src/state/db.ts");
  await expect(db.put("kv", "a", 1)).rejects.toThrow("The browser could not store this.");
  await expect(db.get("kv", "a")).rejects.toThrow("The browser could not read its store.");
}
test("a store that fails without a reason says so", aStoreWithoutAReason);
