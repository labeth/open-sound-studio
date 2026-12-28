// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { readModule } from "../src/lib/ohx.ts";
import { browser } from "./browsers.ts";
import { fileOf } from "./files.ts";
import {
  type Args,
  asUpload,
  BOOST,
  boostOnUnit,
  editCode,
  expectSound,
  find,
  importFile,
  open,
  takeTheReady,
} from "./helpers.ts";

import { SHIPPED } from "./receivers.ts";
import { test } from "./trace.ts";

/** Presses a button that saves a file, and reads the file. */
// TRLC-LINKS: REQ-SND-726
async function saved(page: Page, button: string): Promise<{ name: string; bytes: Buffer }> {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const d = await download;
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}

// TRLC-LINKS: REQ-SND-718
async function searchClassTagAndOrder({ page }: Args): Promise<void> {
  await open(page);
  const rows = page.locator(".snd");
  await page.getByRole("button", { name: /^Reverb \d/ }).click();
  await expect(rows.first()).toHaveAttribute("data-cls", "reverb");
  await page.getByRole("combobox", { name: "Sort" }).selectOption("By name");
  const names = await rows.locator("b").allTextContents();
  expect(names.length).toBeGreaterThan(1);
  expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
  await page.getByRole("searchbox", { name: "Search sounds" }).fill("no such sound anywhere");
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText(/nothing|no sound/i);
}
test("search, class, tag and order choose what is listed", searchClassTagAndOrder);

// TRLC-LINKS: REQ-SND-711, REQ-SND-714, REQ-SND-719
async function playedSoundMovesTheMeter({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("button", { name: /^Delay \d/ }).click();
  await page.locator(".snd").first().click();
  await expectSound(page, false);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expectSound(page, false);
}
test("a sound that plays moves the level meter until it is stopped", playedSoundMovesTheMeter);

// TRLC-LINKS: REQ-SND-995
async function aControlSaysWhatItDoes({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "Tape Echo")).click();
  const line = page.locator(".tipline");
  await expect(line).toContainText("Point at a control");
  await page.getByRole("slider", { name: "Feedback", exact: true }).hover();
  await expect(line).toHaveText("Feedback Number of repeats");
  await page.getByRole("slider", { name: "Drive", exact: true }).focus();
  await expect(line).toHaveText("Drive Record level");
}
test("a control says what it does when it is pointed at", aControlSaysWhatItDoes);

// TRLC-LINKS: REQ-SND-720
async function favouriteStays({ page }: Args): Promise<void> {
  await open(page);
  await page
    .locator(".snd")
    .first()
    .getByRole("button", { name: /favourite/i })
    .click();
  await expect(page.getByRole("button", { name: "Favourites 1" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Favourites 1" }).click();
  await expect(page.locator(".snd")).toHaveCount(1);
}
test("a favourite is still one after a reload", favouriteStays);

// TRLC-LINKS: REQ-SND-061, REQ-SND-731, REQ-SND-733
async function addedAndRemoved({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  const about = page.getByRole("complementary", { name: "Selected sound" });
  await expect(about.getByRole("heading", { name: "Clean Boost" })).toBeVisible();
  await expect(about).toContainText(/Normal/i);
  await expect(about.getByRole("button", { name: "boost", exact: true })).toBeVisible();
  await expect(about).toContainText(/up to [\d.]+% of what a DSP has/);
  await about.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.getByRole("dialog")).toContainText("Somebody else made this sound");
  await takeTheReady(page);
  await expect(page.getByRole("button", { name: "On the unit 1" })).toBeVisible();
  await about.getByRole("button", { name: "Remove from unit" }).click();
  await expect(page.getByRole("button", { name: "On the unit 0" })).toBeVisible();
}
test("a sound is added to the unit after a warning, and removed again", addedAndRemoved);

// TRLC-LINKS: REQ-SND-731
async function aSoundThatIsThereOnce({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await importFile(page, BOOST);
  await expect(page.getByRole("button", { name: "Received 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "On the unit 1" })).toBeVisible();
}
test("a file taken in twice is one sound", aSoundThatIsThereOnce);

// TRLC-LINKS: REQ-SND-726
async function sharedFileComesBack({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Share as a file" }).click();
  const file = await saved(page, "Save the file");
  expect(file.name).toBe("clean-boost.ohx");
  expect(file.bytes.equals(readFileSync(BOOST))).toBe(true);
}
test("a received sound is shared as the file that it was", sharedFileComesBack);

// TRLC-LINKS: REQ-SND-1005
async function turnedControlsStayHere({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  const share = page.getByRole("button", { name: "Share as a file" });
  const dialog = page.getByRole("dialog");
  const said = dialog.getByText("Your settings of the controls do not go along");
  await share.click();
  await expect(dialog).toContainText("You get one file that ends in .ohx");
  await expect(said).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.locator(".inspect").getByRole("slider").first().press("ArrowUp");
  await share.click();
  await expect(said).toBeVisible();
}
test("a shared sound says that the settings of its controls stay here", turnedControlsStayHere);

/** The library names each unit file by what is in it. */
// TRLC-LINKS: REQ-SND-731
async function idOf(file: Buffer): Promise<string> {
  return (await readModule(new Uint8Array(file))).id;
}
/** A page without a builder, whose sounds all have the unit file `file`, or none. */
// TRLC-LINKS: REQ-SND-726, REQ-SND-731
async function openWithoutBuilder(page: Page, file: string | null): Promise<void> {
  await page.route("**/unit/builder.mjs", (r) => r.fulfill({ status: 404 }));
  const unitId = file && (await idOf(readFileSync(file)));
  const sounds = SHIPPED.sounds.map((s) => ({ ...s, ohx: file && "s/any.ohx", unitId }));
  await page.route("**/library/index.json", (r) => r.fulfill({ json: { ...SHIPPED, sounds } }));
  if (file) await page.route("**/library/s/any.ohx", (r) => r.fulfill({ path: file }));
  await open(page);
}
// TRLC-LINKS: REQ-SND-726, REQ-SND-729
async function onlyTheSource({ page }: Args): Promise<void> {
  await openWithoutBuilder(page, null);
  await (await find(page, "Digital Delay")).click();
  await page.getByRole("button", { name: "Share as a file" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Only the source can be shared from here");
  await expect(dialog).toContainText("This version of the studio cannot build sounds for the unit.");
  expect((await saved(page, "Save the file")).name).toMatch(/\.dsp$/);
}
test("a studio without a builder shares the source, and says why", onlyTheSource);
// TRLC-LINKS: REQ-SND-726, REQ-SND-731
async function theUnitFileWithoutABuilder({ page }: Args): Promise<void> {
  await openWithoutBuilder(page, BOOST);
  await (await find(page, "Digital Delay")).click();
  await page.getByRole("button", { name: "Share as a file" }).click();
  await expect(page.getByRole("dialog")).toContainText("You get one file that ends in .ohx");
  expect((await saved(page, "Save the file")).name).toMatch(/\.ohx$/);
}
test("a studio without a builder shares the unit file that the library has", theUnitFileWithoutABuilder);
/** What the details of a sound say when all sounds have the unit file `ohx`, or none. */
// TRLC-LINKS: REQ-SND-799
async function detailsWith(page: Page, ohx: string | null): Promise<Locator> {
  const sounds = SHIPPED.sounds.map((s) => ({ ...s, ohx }));
  await page.route("**/library/index.json", (r) => r.fulfill({ json: { ...SHIPPED, sounds } }));
  await open(page);
  await (await find(page, "Digital Delay")).click();
  const details = page.locator(".detail");
  await expect(details.getByRole("button", { name: "Add to unit" })).toBeVisible();
  return details;
}
const WAIT = /it is built here\. That takes about 20 seconds to 3 minutes/;
// TRLC-LINKS: REQ-SND-799
async function saysTheWaitBefore({ page }: Args): Promise<void> {
  await expect(await detailsWith(page, null)).toContainText(WAIT);
}
test("a sound without a unit file says how long its build takes", saysTheWaitBefore);
// TRLC-LINKS: REQ-SND-799
async function noWaitWithAFile({ page }: Args): Promise<void> {
  await expect(await detailsWith(page, "s/any.ohx")).not.toContainText(WAIT);
}
test("a sound with a unit file says nothing of a build", noWaitWithAFile);
// TRLC-LINKS: REQ-SND-799
async function noWaitWithoutABuilder({ page }: Args): Promise<void> {
  await page.route("**/unit/builder.mjs", (r) => r.fulfill({ status: 404 }));
  await expect(await detailsWith(page, null)).not.toContainText(WAIT);
}
test("a studio without a builder promises no build", noWaitWithoutABuilder);
// TRLC-LINKS: REQ-SND-775, REQ-SND-792
async function unprovenIsMarkedAndAsks({ page }: Args): Promise<void> {
  const { buffer } = await fileOf("boost-experimental.ohx");
  await page.route("**/library/s/cab-ircab.ohx", (r) => r.fulfill({ body: buffer }));
  const unitId = await idOf(buffer);
  const sounds = SHIPPED.sounds.map((s) => ({ ...s, ohx: `s/${s.slug}.ohx`, unitId }));
  await page.route("**/library/index.json", (r) => r.fulfill({ json: { ...SHIPPED, sounds } }));
  await open(page);
  const row = await find(page, "Your Cabinet");
  await expect(row).toContainText("Experimental");
  await row.click();
  await page.getByRole("button", { name: "Add to unit" }).first().click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("It may use memory that is not its own");
  await ask.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.getByRole("link", { name: /Trial unit 1 item/ })).toBeVisible();
}
test("an unproven sound of the library is marked, and asks before it goes to the unit", unprovenIsMarkedAndAsks);

// TRLC-LINKS: REQ-SND-756
async function withoutSource({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Share as a file" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Include the source code" }).uncheck();
  await expect(dialog).toContainText("GPL-3.0-or-later");
  const file = await saved(page, "Save the file");
  expect(file.bytes.includes("SRCF")).toBe(false);
  expect(file.bytes.includes("DSPX")).toBe(true);
}
test("sharing without the source says what the licence asks for", withoutSource);

// TRLC-LINKS: REQ-SND-724, REQ-SND-755
async function damagedFile({ page }: Args): Promise<void> {
  await open(page);
  const spoil = (b: Buffer) => Buffer.from(b).fill(0xff, b.length - 40);
  await importFile(page, asUpload("broken.ohx", spoil));
  await expect(page.getByRole("alert")).toContainText("broken.ohx");
  await expect(page.getByRole("button", { name: "Received 0" })).toBeVisible();
}
test("a damaged file is refused in words", damagedFile);

// TRLC-LINKS: REQ-SND-727
async function openedSourceIsACopy({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await editCode(page);
  await expect(page.getByRole("heading", { name: "Clean Boost copy" })).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("ba.db2linear");
}
test("the source of a received sound opens as a copy", openedSourceIsACopy);

// TRLC-LINKS: REQ-SND-721, REQ-SND-726
async function deletedStaysAway({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await expect(page.getByRole("heading", { name: "Clean Boost" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Received 1" }).click();
  await page.locator(".snd").click();
  await page.getByRole("button", { name: "Delete Clean Boost" }).click();
  await expect(page.getByRole("button", { name: "Received 0" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Received 0" })).toBeVisible();
}
test("a sound is there after a reload, and a deleted one is not", deletedStaysAway);

// TRLC-LINKS: REQ-SND-719
async function presetTurnsTheControls({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "tape echo")).click();
  const values = () => page.locator(".detail [role=slider]").evaluateAll((l) => l.map((e) => e.ariaValueText));
  const before = await values();
  await page.getByLabel("Ready-made settings").selectOption({ index: 1 });
  await expect.poll(values).not.toEqual(before);
  await page.getByLabel("Ready-made settings").selectOption("Default");
  await expect.poll(values).toEqual(before);
}
test("a preset of a sound turns its controls", presetTurnsTheControls);

// TRLC-LINKS: REQ-SND-756
async function lackingSource({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  const about = page.getByRole("complementary", { name: "Selected sound" });
  await expect(about).toContainText("GPL-3.0-or-later");
  await expect(about).not.toContainText("came without its source");
  await page.getByRole("button", { name: "Share as a file" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Include the source code" }).uncheck();
  const { bytes } = await saved(page, "Save the file");
  await about.getByRole("button", { name: "Delete Clean Boost" }).click();
  await importFile(
    page,
    asUpload("bare.ohx", () => bytes),
  );
  await expect(about).toContainText("came without its source");
}
test("a sound that came without its source says so", lackingSource);

/** Plays a sound on a clock on which the engine's work takes `work` milliseconds of every 100. */
// TRLC-LINKS: REQ-SND-784
async function playOnAClock(page: Page, work: number): Promise<void> {
  await page.addInitScript((ms) => {
    const clock = `Date.now = ((n, t) => () => (t += [${100 - ms}, ${ms}][n++ % 2]))(1, 0);`;
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = async function (url) {
      const program = await (await fetch(url)).text();
      await add.call(this, URL.createObjectURL(new Blob([clock, program], { type: "text/javascript" })));
    };
  }, work);
  await open(page);
  await (await find(page, "tape echo")).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
}
// TRLC-LINKS: REQ-SND-784
async function tooSlowIsStopped({ page }: Args): Promise<void> {
  await playOnAClock(page, 99);
  await expect(
    page.getByRole("alert").getByText("This computer is too slow, or too busy, to play this in the preview."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
}
test("a sound that this computer cannot keep up with is stopped with the reason", tooSlowIsStopped);
// TRLC-LINKS: REQ-SND-784
async function fastEnoughPlaysOn({ page }: Args): Promise<void> {
  await playOnAClock(page, 80);
  await expectSound(page, true);
  await page.waitForTimeout(1500);
  await expectSound(page, true);
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
}
test("a sound that just keeps up plays on", fastEnoughPlaysOn);

// TRLC-LINKS: REQ-SND-062
async function worksWithoutANetwork({ page }: Args): Promise<void> {
  await open(page);
  const row = await find(page, "tape echo");
  await row.click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.context().setOffline(true);
  await importFile(page, BOOST);
  await editCode(page);
  await expect(page.locator(".cm-content")).toContainText("Clean Boost");
}
test.describe("without the internet", () => {
  // (its switch for that takes away what it has loaded and kept as well)
  test.skip(browser === "webkit", "this browser cannot show it here");
  test("the loaded page needs no server to take in and open a sound", worksWithoutANetwork);
});

// TRLC-LINKS: REQ-SND-718, REQ-SND-719, REQ-SND-733
async function detailsOfASound({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  const about = page.getByRole("complementary", { name: "Selected sound" });
  const facts = about.locator(".facts");
  for (const [name, text] of Object.entries({
    Signal: "Mono in, mono out",
    "Made by": "open-helixlt contributors",
    Signature: "Not signed",
    Version: "1.0.0",
  }))
    await expect(facts.locator("div").filter({ hasText: name }).first()).toContainText(text);
  await about.getByRole("button", { name: "Play Clean Boost" }).click();
  await expect(about.getByRole("button", { name: "Stop Clean Boost" })).toBeVisible();
  await facts.getByRole("button", { name: "boost", exact: true }).click();
  const chosen = page.getByRole("group", { name: "Tags" }).getByRole("button", { name: "boost", exact: true });
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
}
test("the details of a sound tell its facts, play it and lead to its tags", detailsOfASound);

// TRLC-LINKS: REQ-SND-718, REQ-SND-755
async function otherKindsAreNamed({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("button", { name: /^Keys \d/ }).click();
  await page.getByRole("searchbox", { name: "Search sounds" }).fill("open crunch");
  await expect(page.getByRole("heading", { name: "Nothing in Keys" })).toBeVisible();
  await page.getByRole("button", { name: /^\d+ in Amp$/ }).click();
  await expect(page.locator(".snd").filter({ hasText: "Open Crunch" })).toBeVisible();
}
test("a search inside a kind leads to the hits in other kinds", otherKindsAreNamed);

// TRLC-LINKS: REQ-SND-679
async function playIsAboutTheChosenSound({ page }: Args): Promise<void> {
  await open(page);
  const bar = page.locator(".what b");
  await (await find(page, "Overdrive")).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const other = await find(page, "Fuzz");
  const title = await other.locator("b").innerText();
  await other.click();
  await expect(bar).toHaveText(title);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await expect(bar).toHaveText(title);
}
test("the play button is about the sound that was chosen last", playIsAboutTheChosenSound);

// TRLC-LINKS: REQ-SND-680, REQ-SND-681
async function settingsStay({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "Overdrive")).click();
  const ready = page.getByLabel("Ready-made settings");
  await ready.selectOption({ index: 1 });
  const named = await ready.inputValue();
  const knob = page.locator(".inspect").getByRole("slider").first();
  await knob.focus();
  await page.keyboard.press("ArrowUp");
  await expect(ready.locator("option:checked")).toHaveText("Changed");
  const set = await knob.getAttribute("aria-valuetext");
  await page.reload();
  await (await find(page, "Overdrive")).click();
  await expect(knob).toHaveAttribute("aria-valuetext", set!);
  await editCode(page);
  await expect(page.locator(".create").or(page.locator("main")).getByRole("slider").first()).toHaveAttribute(
    "aria-valuetext",
    set!,
  );
  await page.getByRole("link", { name: "Library" }).click();
  await ready.selectOption(named);
  await expect(ready).toHaveValue(named);
}
test("settings of a sound survive a reload, and a copy starts with them", settingsStay);

// TRLC-LINKS: REQ-SND-684, REQ-SND-687, REQ-SND-777
async function theSearchForgives({ page }: Args): Promise<void> {
  await open(page);
  await expect(await find(page, "Overdrive")).toBeVisible();
  await expect(page.locator(".listhead")).toContainText("DSP use");
  const words = page.getByRole("searchbox", { name: "Search sounds" });
  await words.fill("overdrve");
  await expect(page.locator(".snd").first()).toBeVisible();
  await words.fill("riff");
  const ready = page.getByRole("region", { name: "Ready presets found" });
  await ready.getByRole("button", { name: "Open Tight Riff" }).click();
  await expect(page.getByRole("textbox", { name: "Preset name" })).toHaveValue("Tight Riff");
}
test("the search finds nearly spelled words and ready presets", theSearchForgives);

// TRLC-LINKS: REQ-SND-685, REQ-SND-688
async function aKeyLeadsToTheSearch({ page }: Args): Promise<void> {
  const words = page.getByRole("searchbox", { name: "Search sounds" });
  for (const key of ["/", "Shift+/", "Control+K"]) {
    await open(page, "unit");
    await page.keyboard.press(key);
    await expect(words).toBeFocused();
    await expect(words).toHaveValue("");
  }
  await page.getByRole("button", { name: "Help and shortcuts" }).click();
  for (const text of ["Search the library", "Move the focused sound in the chain", "Leave the code"])
    await expect(page.getByRole("dialog").getByText(text)).toBeVisible();
}
test("a key leads to the search from every page", aKeyLeadsToTheSearch);
