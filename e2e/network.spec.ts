// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page asks nobody but itself: each worker that was built, the sound's own thread, and the texts of received files.
import { readdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { Other, tryAll, tryIn, WAYS, WORKER_FILE } from "../tools/ways.mjs";
import { type Args, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

const FILES = readdirSync("dist/assets").filter((f) => WORKER_FILE.test(f));
let other: Other;
// TRLC-LINKS: REQ-SND-694
async function begin(): Promise<void> {
  other = new Other();
  await other.begin();
}
test.beforeEach(begin);
test.afterEach(() => other.end());
// TRLC-LINKS: REQ-SND-694
function fromText(page: Page, file: string | null): Promise<number> {
  return page.evaluate(tryIn, [file, tryAll.toString(), other.address] as const);
}
/** Tries each way in a worker that begins from the file itself: the rule of the page does not hold there. */
// TRLC-LINKS: REQ-SND-694
async function fromFile(page: Page, file: string): Promise<number> {
  const comes = page.waitForEvent("worker");
  await page.evaluate((f) => {
    Object.assign(window, { kept: new Worker(new URL(f, document.baseURI).href, { type: "module" }) });
  }, file);
  return (await comes).evaluate(tryAll, other.address);
}
const CHROMIUM = (process.env.STUDIO_BROWSER ?? "chromium") === "chromium";
/** Without this the other tests could pass because nothing was tried. */
// TRLC-LINKS: REQ-SND-694
async function anOpenWorkerGetsThrough({ page }: Args): Promise<void> {
  await open(page);
  expect(await fromText(page, null)).toBe(WAYS.length);
  expect(other.seen()).toContain("WebSocket"); // the page itself may reach a simulator on this computer
  if (!CHROMIUM) return; // (nothing can be run in a worker from a file there)
  await fromFile(page, "unit/builder.mjs"); // one of the page that closes nothing
  // (a worker that is a module has no importScripts by nature)
  expect(other.seen()).toEqual(WAYS.filter((w) => w !== "importScripts").toSorted());
}
test("a worker that nobody has closed reaches another address", anOpenWorkerGetsThrough);

// TRLC-LINKS: REQ-SND-694
async function everyBuiltWorkerIsClosed({ page }: Args): Promise<void> {
  expect(FILES.length).toBeGreaterThanOrEqual(4);
  await open(page);
  for (const file of FILES) {
    expect(await fromText(page, `assets/${file}`)).toBe(WAYS.length);
    expect(other.seen(), file).toEqual([]);
    if (!CHROMIUM) continue;
    await fromFile(page, `assets/${file}`); // only what the worker has taken away from itself
    expect(other.seen(), file).toEqual(["import"]);
    other.asked = [];
  }
}
test("no worker of the page reaches another address", everyBuiltWorkerIsClosed);

// TRLC-LINKS: REQ-SND-694
async function theThreadOfTheSoundHasNoWay({ page }: Args): Promise<void> {
  await open(page);
  const there = await page.evaluate(async (names) => {
    const text = `registerProcessor("probe", class extends AudioWorkletProcessor {
      constructor() { super(); this.port.postMessage(${JSON.stringify(names)}.filter((n) => n in globalThis)); }
      process() { return false; } });`;
    const ctx = new OfflineAudioContext(1, 128, 48000);
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([text], { type: "text/javascript" })));
    const node = new AudioWorkletNode(ctx, "probe");
    return new Promise((done) => (node.port.onmessage = (e) => done(e.data)));
  }, WAYS);
  expect(there).toEqual([]);
}
test("the thread that plays the sound has no way to an address", theThreadOfTheSoundHasNoWay);

/** Everything in it that a page could take for a picture, a link or a style. */
// TRLC-LINKS: REQ-SND-694, REQ-SND-657
async function textsStayTexts({ page }: Args): Promise<void> {
  const to = other.address;
  const bait = (n: string) => `<img src='${to}/${n}'><style>@import '${to}/${n}';</style>`;
  const text = `declare name "${bait("name")}"; declare author "${bait("author")}"; declare license "GPL-3.0-or-later";
declare version "1.0.0"; declare description "${bait("description")}"; declare helix_module "org.other.bait";
declare helix_class "utility"; declare helix_tags "url(${to}/tag)";
process = _ * hslider("Level[tooltip:${bait("tooltip").replaceAll("[", "(")}]", 1, 0, 1, 0.1);`;
  await open(page);
  await importFile(page, { name: "bait.dsp", mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator(".snd[aria-selected=true]")).toContainText("<img src=");
  await page.getByRole("button", { name: "Edit" }).first().click();
  await expect(page.locator(".dochead")).toContainText("<img src=");
  await page.goto("./#/presets");
  const block = { module: "org.other.bait", version: "1.0.0", on: true, values: [] };
  const preset = { v: 1, name: bait("p").slice(0, 60), parts: { guitar: { blocks: [block] } } };
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import a preset file" }).click();
  const buffer = Buffer.from(JSON.stringify(preset));
  await (await chooser).setFiles({ name: "bait.json", mimeType: "application/json", buffer });
  await expect(page.getByRole("main")).toContainText("img src=");
  await page.waitForTimeout(500);
  expect(other.seen()).toEqual([]);
}
test("names and texts of received files make the page load nothing", textsStayTexts);

/** The words of a part from a file are on the shelf, and in the text of the sound that takes it. */
// TRLC-LINKS: REQ-SND-694, REQ-SND-991
async function aPartsTextsStayTexts({ page }: Args): Promise<void> {
  const to = other.address;
  const bait = (n: string) => `<img src='${to}/${n}'>`;
  const words = {
    title: bait("t"),
    says: `${bait("s")}<a href='${to}/a'>x</a><style>@import '${to}/i'; b { background: url(${to}/u); }</style>`,
    author: `${bait("m")}<link rel=stylesheet href='${to}/l'>`.slice(0, 80),
    license: bait("c"),
  };
  const text = "borrowed = *(0.5);";
  const part = { kind: "sound-studio-part", v: 1, ...words, text, files: [] };
  await open(page, "create");
  await page.getByRole("button", { name: /Change the sound of my guitar/ }).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Borrow a part from another sound" }).click();
  await page.getByRole("button", { name: "Yours", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open a part from a file" }).click();
  const buffer = Buffer.from(JSON.stringify(part));
  await (await chooser).setFiles({ name: "bait.part.json", mimeType: "application/json", buffer });
  const kept = page.getByRole("list", { name: "Your own parts" });
  await expect(kept).toContainText("<img src=");
  await expect(kept).toContainText("Somebody else made this part");
  const before = await page.locator(".partbox").count();
  await page.getByRole("button", { name: /^Take it: / }).click();
  await expect(page.locator(".partbox")).toHaveCount(before + 1);
  await page.waitForTimeout(500);
  expect(other.seen()).toEqual([]);
}
test("names and texts of a received part make the page load nothing", aPartsTextsStayTexts);
