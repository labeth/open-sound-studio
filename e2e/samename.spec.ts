// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A file on the unit that has only the name of the preset's sound is not taken for it.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { readModule, writeModule } from "../src/lib/ohx.ts";
import { type Args, add, BOOST, importFile, open, takeTheReady } from "./helpers.ts";
import { test } from "./trace.ts";

const QUESTION = "Is Clean Boost on the unit the sound of this preset?";
/** A sound of somebody else with the module name of the library's Clean Boost. */
// TRLC-LINKS: REQ-SND-658
async function namesake(name = "Clean Boost"): Promise<Buffer> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  const meta = { ...m.meta, name, module: "org.openhelix.drive.cleanboost" };
  return Buffer.from(await writeModule({ ...m, meta, licence: { ...m.licence, title: name } }, null));
}
/** Puts it on the unit, deletes it here, and has the library's in a preset. */
// TRLC-LINKS: REQ-SND-658
async function twoOfOneName({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, { name: "same.ohx", mimeType: "", buffer: await namesake() });
  await page.getByRole("button", { name: "Add to unit" }).click();
  await takeTheReady(page);
  await expect(page.getByRole("link", { name: /Trial unit 1 item/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete Clean Boost" }).click();
  await page.getByRole("link", { name: "Presets" }).click();
  await page.getByRole("button", { name: "New preset" }).click();
  await add(page, "Clean Boost");
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(page.getByRole("button", { name: "Store on unit" })).toBeDisabled();
}
// TRLC-LINKS: REQ-SND-658
async function theOneThereIsTaken({ page }: Args): Promise<void> {
  await twoOfOneName({ page });
  await page.getByRole("button", { name: "Use it", exact: true }).click();
  await expect(page.getByText(QUESTION)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Store on unit" })).toBeEnabled();
  await page.reload();
  await expect(page.locator(".blk")).toHaveCount(1);
  await expect(page.getByText(QUESTION)).toHaveCount(0);
}
test("a file of the same name on the unit is used when the player says so", theOneThereIsTaken);
// TRLC-LINKS: REQ-SND-658
async function theOneFromHereIsOffered({ page }: Args): Promise<void> {
  await twoOfOneName({ page });
  await expect(page.getByRole("button", { name: "Add Clean Boost from here" })).toBeEnabled();
}
test("or the sound from here can be added", theOneFromHereIsOffered);

// TRLC-LINKS: REQ-SND-676
async function replacingIsAsked({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, { name: "same.ohx", mimeType: "", buffer: await namesake() });
  const add = page.getByRole("button", { name: "Add to unit" });
  await add.click();
  await takeTheReady(page);
  await expect(page.getByRole("link", { name: /Trial unit 1 item/ })).toBeVisible();
  await importFile(page, { name: "again.ohx", mimeType: "", buffer: await namesake("Other Boost") });
  await add.click();
  const asked = page.getByRole("dialog");
  await expect(asked.getByText("Clean Boost is on the unit already")).toBeVisible();
  await takeTheReady(page);
  await expect(page.getByText("The new Clean Boost is on the unit")).toBeVisible();
  await expect(page.getByRole("link", { name: /Trial unit 1 item/ })).toBeVisible();
}
test("a sound that takes the place of another one on the unit is asked about", replacingIsAsked);
