// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";

export type Args = { page: Page };
export type Upload = { name: string; mimeType: string; buffer: Buffer };
/** A small sound that soundc built, with its source, from clean_boost.dsp beside it. */
export const BOOST = "test/files/clean_boost.ohx";

/** Opens a page of the studio and fails the test on any error in it. */
// TRLC-LINKS: REQ-SND-700
export async function open(page: Page, at = "library"): Promise<void> {
  page.on("pageerror", (e) => expect(e.message, "error in the page").toBe(""));
  await page.goto(`./#/${at}`);
  await expect(page.getByRole("main")).toBeVisible();
  await isThere(page);
}
/** The library has been read; until then the shelves say 0. */
// TRLC-LINKS: REQ-SND-718
export async function isThere(page: Page): Promise<void> {
  await expect(page.locator(".ghost")).toHaveCount(0);
}
// TRLC-LINKS: REQ-SND-726
export async function importFile(page: Page, file: string | Upload): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await (await chooser).setFiles(file);
}
// TRLC-LINKS: REQ-SND-726
export function asUpload(name: string, change: (b: Buffer) => Buffer = (b) => b): Upload {
  return { name, mimeType: "application/octet-stream", buffer: change(Buffer.from(readFileSync(BOOST))) };
}
// TRLC-LINKS: REQ-SND-718
export async function find(page: Page, text: string): Promise<Locator> {
  await page.getByRole("searchbox", { name: "Search sounds" }).fill(text);
  return page
    .locator(".snd")
    .filter({ hasText: new RegExp(text, "i") })
    .first();
}
/** Says yes to a received sound, and takes the program in its file: a build of its source takes much longer. */
// TRLC-LINKS: REQ-SND-657, REQ-SND-731
export async function takeTheReady(page: Page): Promise<void> {
  const ask = page.getByRole("dialog");
  await ask.getByRole("radio", { name: "Take the ready program that came in the file" }).check();
  await ask.getByRole("button", { name: /^(Add to unit$|Replace )/ }).click();
}
/** Imports the small sound and puts it on the unit. */
// TRLC-LINKS: REQ-SND-731
export async function boostOnUnit(page: Page): Promise<void> {
  await importFile(page, BOOST);
  await page.getByRole("button", { name: "Add to unit" }).click();
  await takeTheReady(page);
  await expect(page.getByRole("link", { name: /Trial unit 1 item/ })).toBeVisible();
}
/** The output meter shows a level. */
// TRLC-LINKS: REQ-SND-714
export async function expectSound(page: Page, on: boolean): Promise<void> {
  const level = page.locator(".outmeter .peak");
  if (on) await expect(level).toHaveText(/\d dB/, { timeout: 15000 });
  else await expect(level).toHaveText(/∞/, { timeout: 15000 });
}
/** Adds the first sound that is found to the end of the chain. */
// TRLC-LINKS: REQ-SND-742
export async function add(page: Page, name: string): Promise<void> {
  await page
    .getByRole("button", { name: /^Add a sound at place/ })
    .last()
    .click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("searchbox").fill(name);
  await picker.getByRole("option").or(picker.locator("li .take")).first().click();
}
/** Makes a preset of these sounds. */
// TRLC-LINKS: REQ-SND-742
export async function rig(page: Page, sounds: string[]): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "New preset" }).click();
  for (const name of sounds) await add(page, name);
  await expect(page.locator(".blk")).toHaveCount(sounds.length);
}
/** Imports files on the page of the player's own data. */
// TRLC-LINKS: REQ-SND-728
export async function importOwn(page: Page, files: Upload[]): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: "Impulse responses and models" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import files" }).click();
  await (await chooser).setFiles(files);
}

/** The kinds of sounds to begin with stand behind one line. */
// TRLC-LINKS: REQ-SND-703
export async function beginKind(page: Page, kind: string): Promise<void> {
  await page.getByText("Begin with a sound of a certain kind").click();
  await page.getByRole("button", { name: kind, exact: true }).click();
}

/** Takes the chosen sound to Create and shows its code beside its controls. */
// TRLC-LINKS: REQ-SND-727, REQ-SND-952
export async function editCode(page: Page, button = "Edit a copy"): Promise<void> {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page
    .getByRole("group", { name: "Show", exact: true })
    .getByRole("button", { name: "Code", exact: true })
    .click();
}
