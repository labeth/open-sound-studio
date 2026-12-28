// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Names are given by pressing them and typing.
import { expect } from "@playwright/test";
import { type Args, open } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-1000
async function presetIsNamed({ page }: Args): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "New", exact: true }).click();
  const name = page.getByRole("textbox", { name: "Preset name" });
  await expect(page.getByText("Nothing is in it yet")).toBeVisible();
  await name.click();
  await page.keyboard.type("Barn Dance");
  await page.keyboard.press("Tab");
  await expect(name).toHaveValue("Barn Dance");
  await page.getByRole("button", { name: "Rename this preset" }).click();
  await page.keyboard.type("Late Show");
  await page.keyboard.press("Enter");
  await expect(name).toHaveValue("Late Show");
}
test("a preset is named by a press and typing", presetIsNamed);
// TRLC-LINKS: REQ-SND-1000
async function snapshotIsNamed({ page }: Args): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Rename this snapshot" }).click();
  await page.getByRole("textbox", { name: "Snapshot name" }).click();
  await page.keyboard.type("Verse");
  await page.keyboard.press("Enter");
  const all = page.getByRole("group", { name: "Snapshots" });
  await expect(all.getByRole("button", { name: "1 Verse" })).toHaveAttribute("aria-pressed", "true");
  await expect(all.getByRole("button", { name: "2 Free" })).toBeVisible();
}
test("a snapshot is named by typing, and Enter leaves it the one that is played", snapshotIsNamed);
