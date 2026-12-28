// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The first things that a player does on a page that was just opened, by keyboard.
import { expect, type Page } from "@playwright/test";
import { type Args, expectSound, find, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

/** Chooses a sound by its name and opens the keyboard; nothing was played before. */
// TRLC-LINKS: REQ-SND-713
async function keysFor(page: Page, name: string): Promise<void> {
  await open(page);
  await (await find(page, name)).locator(".who").click();
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
}
const player = (page: Page) => page.getByRole("contentinfo");

// TRLC-LINKS: REQ-SND-713, REQ-SND-714
async function firstLetterSounds({ page }: Args): Promise<void> {
  await keysFor(page, "Marimba");
  await page.keyboard.down("d");
  await expectSound(page, true);
  await page.keyboard.up("d");
  await expect(player(page)).toContainText("Marimba");
}
test("the first key on a new page sounds", firstLetterSounds);
// TRLC-LINKS: REQ-SND-713
async function noNoteHangs({ page }: Args): Promise<void> {
  await keysFor(page, "Drawbar Organ");
  await page.keyboard.down("d");
  await expect(page.locator('[data-note="52"]')).toHaveClass(/down/);
  await expectSound(page, true);
  await page.evaluate(() => dispatchEvent(new Event("blur")));
  await expect(page.locator(".keys .down")).toHaveCount(0);
  await expectSound(page, false);
}
test("a note that is held when another window takes the focus ends", noNoteHangs);

// TRLC-LINKS: REQ-SND-713
async function keysFollowTheChoice({ page }: Args): Promise<void> {
  await keysFor(page, "Marimba");
  await page.keyboard.press("d");
  await expect(player(page)).toContainText("Marimba");
  await (await find(page, "Drawbar Organ")).locator(".who").click();
  await expect(player(page)).toContainText("Drawbar Organ");
  await (await find(page, "Buzz Distortion")).locator(".who").click();
  await expect(page.getByText("Choose a keyboard, synth or drum sound to play it here.")).toBeVisible();
}
test("the keys play the sound that is chosen", keysFollowTheChoice);

// TRLC-LINKS: REQ-SND-713
async function ownNoteStopsThePhrase({ page }: Args): Promise<void> {
  await keysFor(page, "Marimba");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await page.locator('[data-note="60"]').click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(player(page)).toContainText("You play. The tune has stopped");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player(page)).toContainText("Playing");
}
test("a phrase stops when the player plays", ownNoteStopsThePhrase);

// TRLC-LINKS: REQ-SND-742, REQ-SND-753
async function enterAddsAndCloses({ page }: Args): Promise<void> {
  await rig(page, []);
  await page.getByRole("button", { name: "Add a sound at place 1" }).press("Enter");
  const search = page.getByRole("dialog").getByRole("searchbox");
  await search.fill("overdrive");
  await search.press("Enter");
  await expect(page.locator(".blk")).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
test("Enter adds the first sound that is found, and the window stays closed", enterAddsAndCloses);

// TRLC-LINKS: REQ-SND-742, REQ-SND-753
async function deleteGoesOn({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  await page.locator(".blk .face").first().press("Delete");
  await expect(page.locator(".blk .face")).toBeFocused();
}
test("after a sound is deleted, the next one has the focus", deleteGoesOn);

// TRLC-LINKS: REQ-SND-753
async function switchedOffGoesOn({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  await page.locator(".blk .face").click();
  await page.locator(".plate").getByRole("slider").first().press("End");
  await page.getByRole("button", { name: /undo/i }).first().click();
  const redo = page.getByRole("button", { name: /redo/i }).first();
  await redo.press("Enter");
  await expect(redo).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("BUTTON");
  expect(await redo.evaluate((e) => e === document.activeElement)).toBe(false);
}
test("a control that is switched off hands its focus on", switchedOffGoesOn);
