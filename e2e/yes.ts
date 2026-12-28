// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Who is asked before a sound plays on the unit: three sounds of different origin, on any unit that is connected.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { find, importFile, open, takeTheReady } from "./helpers.ts";

/** What went to the unit from elsewhere before: the small sound, Clean Boost. */
const FROM_ELSEWHERE = "Clean Boost";
const OF_THE_LIBRARY = "Noise Gate";
/** A file that the player was given; nobody has signed it. */
const OF_A_STRANGER = { name: "wide.ohx", mimeType: "", buffer: readFileSync("test/files/wide.ohx") };

// TRLC-LINKS: REQ-SND-650, REQ-SND-651
function rowOf(page: Page, name: string): Locator {
  return page.getByRole("row", { name: new RegExp(name) });
}
// TRLC-LINKS: REQ-SND-650
async function libraryIsNotAskedAbout(page: Page): Promise<void> {
  await page.goto("./#/library");
  await (await find(page, OF_THE_LIBRARY)).click();
  await page.getByRole("button", { name: "Add to unit" }).click();
  // Without a ready file in the library it is built first.
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
// TRLC-LINKS: REQ-SND-650, REQ-SND-655
async function strangerIsAskedAboutHere(page: Page): Promise<void> {
  await importFile(page, OF_A_STRANGER);
  await page.getByRole("button", { name: "Add to unit" }).click();
  const asked = page.getByRole("dialog");
  await expect(asked).toContainText("Somebody else made this sound");
  await expect(asked).toContainText("A sound is a program");
  await takeTheReady(page);
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible();
}
// TRLC-LINKS: REQ-SND-651
async function whatWasThereWaits(page: Page): Promise<void> {
  const row = rowOf(page, FROM_ELSEWHERE);
  await expect(row).toContainText("Waiting");
  await row.getByRole("button", { name: "Allow" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Allow", exact: true }).click();
  await expect(row).not.toContainText("Waiting");
}
/** The page is open and the unit is connected; it has the sound from elsewhere. */
// TRLC-LINKS: REQ-SND-650, REQ-SND-651
export async function onlyWhatIsNotOursIsAskedAbout(page: Page): Promise<void> {
  await libraryIsNotAskedAbout(page);
  await strangerIsAskedAboutHere(page);
  await page.goto("./#/unit");
  for (const name of [OF_THE_LIBRARY, "Wide"]) await expect(rowOf(page, name)).not.toContainText("Waiting");
  await whatWasThereWaits(page);
  await expect(page.getByText("Waiting")).toHaveCount(0);
}
/** Opens the page of the unit and connects what answers at the bridge's address. */
// TRLC-LINKS: REQ-SND-738
export async function connectBridge(page: Page): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: /^Simulator/ }).click();
  await expect(page.getByRole("link", { name: /Simulator 1 item/ })).toBeVisible();
}
