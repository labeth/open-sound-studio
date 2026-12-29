// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { readModule, writeModule } from "../src/lib/ohx.ts";
import { imageOf } from "../test/helpers.ts";
import { fileOf } from "./files.ts";
import {
  type Args,
  BOOST,
  boostOnUnit,
  importFile,
  importOwn,
  open,
  rig,
  takeTheReady,
  type Upload,
} from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-733, REQ-SND-740
async function whatIsOnTheUnit({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.goto("./#/unit");
  await expect(page.getByRole("main")).toContainText("Clean Boost");
  await expect(page.getByRole("main")).toContainText("1 of 256 places");
}
test("the unit page lists what is on the unit", whatIsOnTheUnit);

// TRLC-LINKS: REQ-SND-750, REQ-SND-751
async function practiceRun({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.getByText("Practice only: this page does not update a real unit")).toBeVisible();
  await expect(page.locator(".pkg")).toContainText("Practice package");
  await expect(page.getByRole("button", { name: "Choose a file" })).toHaveCount(0); // it could not check one
  const unit = page.getByRole("complementary", { name: "Connection" });
  await expect(unit).toContainText("DSP 2");
  const before = await unit.innerText();
  await page.getByRole("button", { name: "Start a practice run" }).click();
  await expect(page.getByRole("dialog")).toContainText("No USB device is opened");
  await page.getByRole("dialog").getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText("Done. Every part of the simulated unit is valid.")).toBeVisible({ timeout: 25000 });
  expect(await unit.innerText()).toBe(before);
}
test("a practice update says that it is one and changes nothing about the unit", practiceRun);

/** Starts a practice run; `cut` switches the power off in it. */
// TRLC-LINKS: REQ-SND-751
async function startRun(page: Page, cut: boolean): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Switch the power off/ }).setChecked(cut);
  await page.getByRole("button", { name: "Start a practice run" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start", exact: true }).click();
}
// TRLC-LINKS: REQ-SND-751
async function powerCut({ page }: Args): Promise<void> {
  await startRun(page, true);
  await expect(page.getByRole("main")).toContainText("Power off in the middle of a part", { timeout: 25000 });
  await expect(page.getByText("Done. Every part of the simulated unit is valid.")).toBeVisible({ timeout: 25000 });
}
test("a practice update recovers from a power cut", powerCut);
// TRLC-LINKS: REQ-SND-751
async function runIsStopped({ page }: Args): Promise<void> {
  await startRun(page, false);
  await page.getByRole("main").getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start a practice run" })).toBeVisible();
  await expect(page.getByText("The parts appear here during a run.")).toBeVisible();
}
test("a practice update can be stopped", runIsStopped);

// TRLC-LINKS: REQ-SND-734, REQ-SND-755
async function noBridge({ page }: Args): Promise<void> {
  await page.routeWebSocket(/ohep/, (ws) => ws.close());
  await open(page, "unit");
  await page.getByRole("button", { name: /^Simulator/ }).click();
  const unit = page.getByRole("complementary", { name: "Connection" });
  await expect(unit).toContainText("Start the simulator bridge first.");
  await expect(page.getByRole("link", { name: /^No unit/ })).toBeVisible();
}
test("a unit that cannot be reached is not shown as connected", noBridge);

/** 16-bit mono at 48 kHz: a click and its decay. */
// TRLC-LINKS: REQ-SND-728
function click(): Buffer {
  const b = Buffer.alloc(44 + 960);
  b.write("RIFF\0\0\0\0WAVEfmt ", "latin1");
  b.writeUInt32LE(b.length - 8, 4);
  for (const [i, v] of [16, 0x10001, 48000, 96000, 0x100002].entries()) b.writeUInt32LE(v, 16 + 4 * i);
  b.write("data", 36, "latin1");
  b.writeUInt32LE(960, 40);
  for (let i = 0; i < 480; i++) b.writeInt16LE(Math.round(20000 * Math.exp(-i / 200)), 44 + 2 * i);
  return b;
}
const nano = () => readFileSync("../open-sharc-sounds/crates/sound-bench/models/clean-amp-nano.nam", "utf8");
// TRLC-LINKS: REQ-SND-728
function modelFile(name: string, text: string): Upload {
  return { name, mimeType: "application/json", buffer: Buffer.from(text) };
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-768, REQ-SND-770
async function ownFiles({ page }: Args): Promise<void> {
  const wav = { name: "My Cab.wav", mimeType: "audio/wav", buffer: click() };
  // It goes away by itself, so the test looks for it from the start.
  const said = page.getByText(/^Added My Cab to your impulse responses: 10 ms, [\d.]+% of a DSP$/);
  await Promise.all([
    expect(said).toBeVisible({ timeout: 30_000 }),
    importOwn(page, [wav, modelFile("Clean Nano.nam", nano())]),
  ]);
  await expect(page.getByRole("row", { name: /My Cab.*Impulse response 10 ms [\d.]+%/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Clean Nano.*Amp model.*[\d.]+%/ })).toBeVisible();
}
test("a WAV file and a .nam file become data of the player, each with its share of a DSP", ownFiles);

// TRLC-LINKS: REQ-SND-769
async function anotherShape({ page }: Args): Promise<void> {
  const file = JSON.parse(nano()) as { config: { layers: { dilations: number[] }[] } };
  const [first] = file.config.layers;
  first.dilations = first.dilations.map((d) => (d === 2 ? 3 : d));
  await importOwn(page, [modelFile("Odd.nam", JSON.stringify(file))]);
  await expect(page.getByText(/Choose the nano or the feather version/)).toBeVisible();
  await expect(page.getByText("No impulse responses or models yet")).toBeVisible();
}
test("a model that the unit cannot play is refused with what to do", anotherShape);

// TRLC-LINKS: REQ-SND-768
async function modelInAPreset({ page }: Args): Promise<void> {
  await importOwn(page, [modelFile("Clean Nano.nam", nano())]);
  await expect(page.getByRole("row", { name: /Clean Nano/ })).toBeVisible();
  await rig(page, ["neural amp"]);
  const load = page.getByRole("group", { name: "Use of the two DSPs" });
  const before = await load.innerText();
  const chooser = page.getByRole("combobox", { name: "Model" });
  const option = chooser.getByRole("option", { name: /^Clean Nano \([\d.]+%\)$/ });
  await chooser.selectOption(await option.getAttribute("value"));
  await expect(load).not.toHaveText(before);
  await expect(load).toContainText("1 of 2 amp models");
}
test("the model that a sound plays counts in what the preset needs", modelInAPreset);

// TRLC-LINKS: REQ-SND-733, REQ-SND-768
async function moreModelsThanTheDspsPlay({ page }: Args): Promise<void> {
  await importOwn(page, [modelFile("Clean Nano.nam", nano())]);
  await expect(page.getByRole("row", { name: /Clean Nano/ })).toBeVisible();
  await rig(page, ["neural amp", "neural amp", "neural amp"]);
  for (const face of await page.locator(".blk .face").all()) {
    await face.click();
    await page.getByRole("combobox", { name: "Model" }).selectOption({ index: 1 });
  }
  await expect(page.getByText("Each DSP plays 1 amp model, and these sounds play 3.")).toBeVisible();
  const ways = page.getByRole("button", { name: /^Take out/ });
  await expect(ways).toHaveText([/ 1$/, / 2$/, / 3$/]);
  await page.setViewportSize({ width: 390, height: 844 });
  const right = await ways.evaluateAll((l) => l.map((b) => b.getBoundingClientRect().right));
  expect(Math.max(...right), "on a phone").toBeLessThanOrEqual(390);
  expect(await page.locator(".rig").evaluate((r) => r.scrollWidth - r.clientWidth), "slides sideways").toBe(0);
  await ways.first().click();
  await expect(page.getByText("These sounds do not fit into the unit together")).toHaveCount(0);
}
test("more amp models than the DSPs play are too much", moreModelsThanTheDspsPlay);

/** The small sound as a cabinet that plays 5 ms of an impulse response. */
// TRLC-LINKS: REQ-SND-770
async function cabinet(): Promise<Upload> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  const params = m.params.map((q) => ({ ...q, integer: true, smooth: false, resource: "ir" as const }));
  const all = { ...m, params, images: [imageOf(params)], header: { ...m.header, irSamples: 240 } };
  const file = await writeModule(all, null);
  return { name: "cab.ohx", mimeType: "application/octet-stream", buffer: Buffer.from(file) };
}
// TRLC-LINKS: REQ-SND-770
async function usedLength({ page }: Args): Promise<void> {
  await importOwn(page, [{ name: "My Cab.wav", mimeType: "audio/wav", buffer: click() }]);
  await expect(page.getByRole("row", { name: /My Cab/ })).toBeVisible();
  await page.goto("./#/library");
  await importFile(page, await cabinet());
  await expect(page.getByRole("heading", { name: "Clean Boost" })).toBeVisible();
  await rig(page, ["plain gain"]);
  await expect(page.getByRole("option", { name: /^My Cab \(5 of 10 ms used, [\d.]+%\)$/ })).toBeAttached();
}
test("the chooser says how much of a response the sound uses", usedLength);

// TRLC-LINKS: REQ-SND-734, REQ-SND-738, REQ-SND-754
async function disconnected({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.goto("./#/unit");
  const unit = page.getByRole("complementary", { name: "Connection" });
  await expect(unit).toContainText("1 of 256 places");
  await expect(unit.getByRole("button", { name: /^Trial unit/ })).toHaveAttribute("aria-pressed", "true");
  await unit.getByRole("button", { name: "Disconnect" }).click();
  await expect(unit).toContainText("No unit is connected");
  await expect(page.getByRole("button", { name: "Remove Clean Boost" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: /^No unit/ })).toBeVisible();
  await unit.getByRole("button", { name: /^Trial unit/ }).click();
  await expect(unit.getByRole("button", { name: "Disconnect" })).toBeVisible();
}
test("a unit that was disconnected stays away until it is chosen again", disconnected);

// TRLC-LINKS: REQ-SND-732, REQ-SND-733
async function listOfTheUnit({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.goto("./#/unit");
  // (WebKit can still show the library, which has a row of that name)
  const row = page.locator(".unitpage").getByRole("row", { name: /Clean Boost/ });
  await expect(row).toContainText(/1\.0\.0/);
  await expect(row).toContainText(/\d%/);
  await expect(row).toContainText("Not signed");
  await row.getByRole("button", { name: "Clean Boost", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Clean Boost" })).toBeVisible();
  await page.goto("./#/unit");
  await row.getByRole("button", { name: "Remove Clean Boost" }).click();
  await expect(row).toHaveCount(0);
}
test("the list of the unit leads to the sound and removes it", listOfTheUnit);

// TRLC-LINKS: REQ-SND-722, REQ-SND-728, REQ-SND-731
async function ownFileOnTheUnit({ page }: Args): Promise<void> {
  await importOwn(page, [modelFile("Clean Nano.nam", nano())]);
  const row = page.getByRole("row", { name: /Clean Nano/ });
  await row.getByRole("button", { name: "Add to unit" }).click();
  await expect(row).toContainText("On unit");
  await page.getByRole("button", { name: "On the unit", exact: true }).click();
  await expect(row).toContainText("Amp model");
  await page.getByRole("button", { name: "Impulse responses and models" }).click();
  await row.getByRole("button", { name: "Delete Clean Nano" }).click();
  await expect(row).toHaveCount(0);
  const notice = page.locator(".notice").filter({ hasText: "Deleted Clean Nano" });
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(row).toHaveCount(1);
}
test("an own file goes to the unit, and a deleted one comes back", ownFileOnTheUnit);

/** The native program checks a package with the real update program, so there one can be chosen. */
// TRLC-LINKS: REQ-SND-750, REQ-SND-1006
async function packageOfTheUpdate({ page }: Args): Promise<void> {
  await page.addInitScript(() => Object.assign(window, { __TAURI_INTERNALS__: { invoke: async () => null } }));
  await open(page, "unit");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.getByText("Practice only: this page does not update a real unit")).toBeVisible();
  await expect(page.getByText("USB audio, headphones and S/PDIF are off on the unit for now")).toBeVisible();
  const box = page.locator(".pkg");
  const chooser = page.waitForEvent("filechooser");
  await box.getByRole("button", { name: "Choose a file" }).click();
  await (await chooser).setFiles({ name: "new.hxf", mimeType: "", buffer: Buffer.from("not a package") });
  await expect(box).toContainText("new.hxf");
  await box.getByRole("button", { name: "Use the practice package" }).click();
  await expect(box).toContainText("Practice package");
}
test("the update of the native program says that it is practice, and takes another package", packageOfTheUpdate);

// TRLC-LINKS: REQ-SND-725, REQ-SND-731
async function strangerIsAskedAbout({ page }: Args): Promise<void> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  const file = await writeModule({ ...m, header: { ...m.header, experimental: true } }, new Uint8Array(32).fill(9));
  await open(page);
  await importFile(page, { name: "a.ohx", mimeType: "", buffer: Buffer.from(file) });
  await page.getByRole("button", { name: "Add to unit" }).click();
  const ask = page.getByRole("dialog", { name: "Add Clean Boost?" });
  await expect(ask).toContainText("You have not trusted this maker so far");
  await expect(ask).toContainText("It may use memory that is not its own");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Add to unit" })).toBeEnabled();
  await page.getByRole("button", { name: "Add to unit" }).click();
  await takeTheReady(page);
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible();
  await page.goto("./#/unit");
  await expect(page.getByRole("row", { name: /Clean Boost/ })).toContainText("Experimental");
}
test("a sound of a stranger, built without limits, is asked about first", strangerIsAskedAbout);
// TRLC-LINKS: REQ-SND-775
async function eachMarkHasItsName({ page }: Args): Promise<void> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  const header = { ...m.header, experimental: true, unfinished: true };
  const meta = { ...m.meta, name: "Half Done", description: "The low notes are late" };
  await open(page);
  await importFile(page, {
    ...{ name: "a.ohx", mimeType: "" },
    buffer: Buffer.from(
      await writeModule(
        { ...m, header, meta, ui: { ...m.ui, name: meta.name }, licence: { ...m.licence, title: meta.name } },
        null,
      ),
    ),
  });
  await page.getByRole("searchbox").fill("Half Done");
  await expect(page.getByRole("row", { name: /Half Done/ }).locator(".flag")).toHaveText([
    "Unfinished",
    "Experimental",
  ]);
  await page.getByRole("button", { name: "Add to unit" }).click();
  const ask = page.getByRole("dialog", { name: "Add Half Done?" });
  await expect(ask).toContainText(/This sound is unfinished.*The low notes are late/s);
  await expect(ask).toContainText("Experimental build");
  await expect(ask).toContainText("A sound is a program. On the unit it can do anything");
  await expect(ask).toContainText("The unit looks at the form of a file, not at what the program in it does.");
  await expect(ask).not.toContainText("found no fault in it");
  await takeTheReady(page);
  await page.goto("./#/unit");
  await expect(page.getByRole("row", { name: /Half Done/ })).toContainText("UnfinishedExperimental");
}
test("an unfinished and an experimental sound have marks of their own, and reasons", eachMarkHasItsName);

// TRLC-LINKS: REQ-SND-734, REQ-SND-755
async function bridgeOfAnotherAddress({ page }: Args): Promise<void> {
  let asked = "";
  await page.routeWebSocket(/other/, (ws) => {
    asked = ws.url();
    void ws.close();
  });
  await open(page, "unit");
  await page.getByRole("textbox", { name: "Address of the simulator" }).fill("ws://127.0.0.1:9/other");
  await page.getByRole("button", { name: /^Simulator/ }).click();
  await expect(page.getByRole("complementary", { name: "Connection" }).getByText("No connection")).toBeVisible();
  expect(asked).toBe("ws://127.0.0.1:9/other");
}
test("the simulator is looked for at the address that was typed", bridgeOfAnotherAddress);

// TRLC-LINKS: REQ-SND-686
async function storedPresetsAreListed({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.getByRole("button", { name: "Add to preset" }).click();
  await page.goto("./#/presets");
  await page.getByRole("textbox", { name: "Preset name" }).fill("Garage");
  await page.getByRole("textbox", { name: "Preset name" }).press("Enter");
  const store = page.getByRole("button", { name: "Store on unit" });
  await store.click();
  await page.getByRole("button", { name: "Store in slot 1", exact: true }).click();
  await expect(page.getByText("Stored Garage in slot 1")).toBeVisible();
  const older = page.getByText("Unit has an older version");
  await expect(older).toHaveCount(0);
  await page.locator(".plate").getByRole("slider").first().press("ArrowUp");
  await expect(older).toBeVisible();
  await store.click();
  await page.getByRole("button", { name: "Store in slot 1", exact: true }).click();
  await expect(older).toHaveCount(0);
  await page.goto("./#/unit");
  const there = page.getByRole("table", { name: "Presets on the unit" });
  await expect(there.getByRole("row", { name: /Garage 1/ })).toBeVisible();
  await there.getByRole("button", { name: "Open a copy of Garage" }).click();
  await expect(page.getByRole("textbox", { name: "Preset name" })).toHaveValue(/Garage/);
}
test("presets on the unit are listed, and a later change here is told", storedPresetsAreListed);

/** The text and the button follow each key, before the field is left. */
// TRLC-LINKS: REQ-SND-748, REQ-SND-1004
async function typedSlotCountsAtOnce({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.getByRole("button", { name: "Add to preset" }).click();
  await page.goto("./#/presets");
  const name = page.getByRole("textbox", { name: "Preset name" });
  await name.fill("Garage");
  await name.press("Enter");
  await page.getByRole("button", { name: "Store on unit" }).click();
  await page.getByRole("button", { name: "Store in slot 1", exact: true }).click();
  await expect(page.getByText("Stored Garage in slot 1")).toBeVisible();
  await page.getByRole("button", { name: "Store on unit" }).click();
  const slot = page.getByRole("spinbutton", { name: "Slot" });
  await slot.fill("2");
  await expect(page.getByText("This slot is empty.")).toBeVisible();
  await slot.fill("1");
  await expect(page.getByText("Replaces “Garage”.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Store in slot 1", exact: true })).toBeEnabled();
  await slot.fill("");
  await expect(page.getByRole("button", { name: "Store", exact: true })).toBeDisabled();
}
test("the slot that is typed is named at once, with the preset it would replace", typedSlotCountsAtOnce);

const BESIDE =
  /Beside it there is room for the tuner, the looper, the metronome and effects that take up to \d\d% of a DSP\./;
/** Said in the library, in the preset and on the unit: before a sound is added, and before a preset is stored. */
// TRLC-LINKS: REQ-SND-998
async function saysWhatFitsBeside({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, await fileOf("Whale.ohx"));
  const about = page.getByRole("complementary", { name: "Selected sound" });
  await expect(about).toContainText("Needs one of the two DSPs for itself");
  await expect(about).toContainText(BESIDE);
  await about.getByRole("button", { name: "Add to unit" }).click();
  await takeTheReady(page);
  await expect(about.getByRole("button", { name: "Remove from unit" })).toBeVisible();
  await page.goto("./#/unit");
  await expect(page.getByRole("row", { name: /Whale/ })).toContainText(BESIDE);
  await page.goto("./#/presets");
  await rig(page, ["Whale"]);
  await expect(page.getByText("This preset fills one of the two DSPs")).toBeVisible();
  await expect(page.locator(".rignotes.lasting")).toContainText(BESIDE);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator(".rig").evaluate((r) => r.scrollWidth - r.clientWidth), "slides sideways").toBe(0);
}
test("a sound that takes a DSP says what still fits beside it", saysWhatFitsBeside);
