// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What is there on every page: shortcuts, windows, notices, the player's name, and the listen bar.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { readModule } from "../src/lib/ohx.ts";
import { type Args, BOOST, expectSound, find, importFile, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-753
async function placesByKey({ page }: Args): Promise<void> {
  await open(page);
  const names = ["Library", "Create", "Presets", "Practice", "Unit"];
  for (const [i, name] of names.entries()) {
    await page.keyboard.press(`Alt+${i + 1}`);
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveTitle(`${name} – Sound Studio`);
  }
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search sounds" })).toBeVisible();
}
test("Alt and a number go to the five places", placesByKey);

// TRLC-LINKS: REQ-SND-722, REQ-SND-753
async function historyByKey({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const blocks = page.locator(".blk");
  await page.keyboard.press("Control+z");
  await expect(blocks).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(blocks).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: Add/ }).click();
  await expect(blocks).toHaveCount(0);
  await page.getByRole("button", { name: /^Redo: Add/ }).click();
  await expect(blocks).toHaveCount(1);
}
test("undo and redo have keys and buttons that name the step", historyByKey);

// TRLC-LINKS: REQ-SND-719, REQ-SND-753
async function spacePlays({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "tape echo")).click();
  const search = page.getByRole("searchbox", { name: "Search sounds" });
  await search.press("Space");
  await expect(search).not.toHaveValue("tape echo"); // (the space went into the field)
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.getByRole("grid").press("Space");
  await expectSound(page, true);
  await expect(page.locator(".what")).toContainText("Playing");
  await page.getByRole("grid").press("Space");
  await expect(page.locator(".what")).toContainText("Stopped");
}
test("Space plays and stops, but not while the user types", spacePlays);

// TRLC-LINKS: REQ-SND-753
async function windowsClose({ page }: Args): Promise<void> {
  await open(page);
  const help = page.getByRole("button", { name: "Help and shortcuts" });
  const window = page.getByRole("dialog", { name: "Help" });
  await help.click();
  await expect(window).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(window).toHaveCount(0);
  await expect(help).toBeFocused();
  await help.click();
  await window.getByRole("button", { name: "Close" }).click();
  await expect(window).toHaveCount(0);
  await help.click();
  await expect(window).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(window).toHaveCount(0);
}
test("a window closes with Escape, its button and a click beside it, and gives the focus back", windowsClose);

// TRLC-LINKS: REQ-SND-722, REQ-SND-755
async function deletionIsTakenBack({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Delete Clean Boost", exact: true }).click();
  const notice = page.locator(".notice").filter({ hasText: "Deleted Clean Boost" });
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Received 1" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.getByRole("button", { name: "Received 1" }).click();
  await page.locator(".snd").click();
  await page.getByRole("button", { name: "Delete Clean Boost", exact: true }).click();
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Received 0" })).toBeVisible();
}
test("a deletion is taken back from its notice, and stays when the notice is dismissed", deletionIsTakenBack);

// TRLC-LINKS: REQ-SND-753
async function skipsToTheSounds({ page }: Args): Promise<void> {
  await open(page);
  const press = async (...keys: string[]) => {
    for (const k of keys) await page.keyboard.press(k);
  };
  await press("Tab", "Enter");
  await expect(page.getByRole("grid"), "on a first visit").toBeFocused();
  await (await find(page, "tape echo")).locator(".who").click();
  await page.getByRole("button", { name: "Skip to the page" }).focus();
  await press("Enter");
  await expect(page.getByRole("grid"), "with a sound open").toBeFocused();
}
test("the link at the start leads past the filters, to the sounds", skipsToTheSounds);

// TRLC-LINKS: REQ-SND-753, REQ-SND-755
async function noticeLeavesTheKeys({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
  await page.getByRole("button", { name: "Delete Clean Boost", exact: true }).click();
  const box = async (at: string) => (await page.locator(at).boundingBox())!;
  await expect(async () => {
    const [notice, keys] = [await box(".notice"), await box(".keys")];
    expect(notice.y + notice.height, "the notice ends above the keys").toBeLessThanOrEqual(keys.y);
  }).toPass({ timeout: 3000 });
}
test("a notice does not cover the keys of the keyboard", noticeLeavesTheKeys);

// TRLC-LINKS: REQ-SND-725
async function nameAndKey({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: /No name yet/ }).click();
  const window = page.getByRole("dialog", { name: "Your name and key" });
  await window.getByLabel("Name on your sounds").fill("Ada");
  await window.getByRole("button", { name: "Make a key" }).click();
  const key = await window.locator(".keytext").innerText();
  const download = page.waitForEvent("download");
  await window.getByRole("button", { name: "Save a copy" }).click();
  expect(readFileSync(await (await download).path(), "utf8")).toMatch(/^[0-9a-f]{64}$/);
  await window.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /^Ada/ })).toContainText(key);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Ada/ })).toContainText(key);
}
test("a name and a key are made, saved as a file and kept", nameAndKey);

// TRLC-LINKS: REQ-SND-725
async function savedKeyIsUsed({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: /No name yet/ }).click();
  const window = page.getByRole("dialog", { name: "Your name and key" });
  const chooser = page.waitForEvent("filechooser");
  await window.getByRole("button", { name: "Use a saved key" }).click();
  await (await chooser).setFiles({ name: "a.key", mimeType: "", buffer: Buffer.from("07".repeat(32)) });
  const key = window.locator(".keytext");
  await expect(key).toBeVisible();
  const first = await key.innerText();
  const other = page.waitForEvent("filechooser");
  await window.getByRole("button", { name: "Use another key" }).click();
  await (await other).setFiles({ name: "b.key", mimeType: "", buffer: Buffer.from("08".repeat(32)) });
  await expect(key.first()).toHaveText(first);
  await page.getByRole("button", { name: "Replace the key" }).click();
  await expect(key).not.toHaveText(first);
}
test("a saved key is used, and changed for another", savedKeyIsUsed);

// TRLC-LINKS: REQ-SND-725, REQ-SND-726
async function sharedWithSignature({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: /No name yet/ }).click();
  await page.getByRole("button", { name: "Make a key" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.goto("./#/library");
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Edit a copy" }).click();
  await page.getByRole("button", { name: "Take it over" }).click(); // before that it is somebody else's
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Share as a file" }).click();
  const download = page.waitForEvent("download", { timeout: 100_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Save the file" }).click();
  const file = await readModule(new Uint8Array(readFileSync(await (await download).path())));
  expect(file.signer).toMatch(/^[0-9a-f]{64}$/);
  expect(file.source).toContain("process");
}
test("an own sound is shared with its source and the player's signature", sharedWithSignature);

// TRLC-LINKS: REQ-SND-711, REQ-SND-713, REQ-SND-715
async function listenBar({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "tape echo")).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const source = page.getByRole("combobox", { name: "Source" });
  await source.selectOption("Pink noise");
  await expect(source.locator("option:checked")).toHaveText("Pink noise");
  await expectSound(page, true);
  const dry = page.getByRole("button", { name: "Without the effect", exact: true });
  await dry.click();
  await expect(dry).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(dry).toHaveAttribute("aria-pressed", "false");
}
test("the source is chosen, and heard without the effect", listenBar);

// TRLC-LINKS: REQ-SND-757
async function licencesAreNamed({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("button", { name: "Help" }).click();
  await page.getByRole("button", { name: "About and licences" }).click();
  const about = page.getByRole("dialog", { name: "About Sound Studio" });
  await expect(about).toContainText("GNU General Public License, version 3 or later");
  const faust = about.getByRole("listitem").filter({ hasText: "Faust" }).first();
  const source = await page.request.get((await faust.getByRole("link", { name: "Source" }).getAttribute("href"))!);
  expect(await source.text()).toContain("https://");
}
test("the licences of what the studio uses are shown, with the way to the source", licencesAreNamed);
