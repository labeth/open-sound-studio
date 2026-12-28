// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The ready presets: heard first, taken by a step of their own, and always within reach.
import { expect } from "@playwright/test";
import { type Args, expectSound, find, open } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-777
async function hearingStoresNothing({ page }: Args): Promise<void> {
  await open(page);
  for (const name of ["Edge of Breakup", "Late Night Keys", "Club Pulse"]) {
    await page
      .getByRole("complementary", { name: "Selected sound" })
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .click();
    await expect(page.getByRole("contentinfo")).toContainText(name);
    await expectSound(page, true);
    await expect(page).toHaveURL(/#\/library$/);
  }
  await page.getByRole("link", { name: "Presets", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Build a rig" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Presets" }).getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Build a rig" })).toBeVisible();
}
test("listening to ready presets stores none of them and stays on the page", hearingStoresNothing);

/** The controls that are shown belong to this sound. */
// TRLC-LINKS: REQ-SND-777
async function opensWithControls({ page }: Args): Promise<void> {
  await open(page, "presets");
  for (const [name, sound] of [
    ["Edge of Breakup", "Open Crunch"],
    ["Late Night Keys", "Tine Piano"],
    ["Club Pulse", "Club Analog"],
  ]) {
    await page.getByRole("button", { name: `Open ${name}`, exact: true }).click();
    await expect(page.locator(".platehead")).toContainText(sound);
    expect(await page.locator(".plate").getByRole("slider").count()).toBeGreaterThan(2);
    await page.getByRole("button", { name: "Ready presets", exact: true }).click();
  }
}
test("a ready preset opens with the controls of its amp or instrument", opensWithControls);

// TRLC-LINKS: REQ-SND-777
async function stayInReach({ page }: Args): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "Open Chime Clean", exact: true }).click();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await (await find(page, "tape echo")).locator(".who").click();
  await page.getByRole("button", { name: "Ready presets 6" }).click();
  await expect(page.getByRole("button", { name: "Open Tight Riff", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.getByRole("combobox", { name: "Show" }).selectOption("Ready presets");
  await expect(page.getByRole("button", { name: "Open Tight Riff", exact: true })).toBeVisible();
}
test("the ready presets are in reach with a sound chosen and a preset stored", stayInReach);

/** The library was built without the unit's builder: no sound has a measured size. */
// TRLC-LINKS: REQ-SND-978
async function aGuessIsNoFact({ page }: Args): Promise<void> {
  await page.route("**/library/index.json", async (r) => {
    const all = await (await r.fetch()).json();
    await r.fulfill({
      json: { ...all, sounds: all.sounds.map((s: object) => ({ ...s, ohx: null, measured: undefined })) },
    });
  });
  await open(page, "presets");
  await page.getByRole("button", { name: "Open Edge of Breakup", exact: true }).click();
  await expect(page.getByText("It is not known yet whether these sounds fit into the unit together")).toBeVisible();
  await expect(page.getByText("5 sounds have no measured size.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Take out/ })).toHaveCount(0);
}
test("a guess of the size is not told as a fact", aGuessIsNoFact);
