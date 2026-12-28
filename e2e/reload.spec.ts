// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every page is also where a player begins: it is loaded again on the page itself, while the library comes late, and
// then the thing that the page is for is done. A test that comes from the start page does not see such faults.
import { expect, type Page } from "@playwright/test";
import { type Args, beginKind, boostOnUnit, expectSound, find, isThere, open } from "./helpers.ts";
import { test } from "./trace.ts";

const LATE = 1000; // ms
/** Loads the page again; nothing is waited for but the page itself. */
// TRLC-LINKS: REQ-SND-797
async function again(page: Page): Promise<void> {
  await page.route("**/library/index.json", async (route) => {
    await new Promise((done) => setTimeout(done, LATE));
    await route.continue();
  });
  await page.reload();
  await expect(page.getByRole("main")).toBeVisible();
}
const play = (page: Page) => page.getByRole("button", { name: "Play", exact: true }).click();

// TRLC-LINKS: REQ-SND-719, REQ-SND-797
async function library({ page }: Args): Promise<void> {
  await open(page);
  await again(page);
  await isThere(page);
  await (await find(page, "tape echo")).click();
  await play(page);
  await expectSound(page, true);
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-797
async function create({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Delay");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await again(page);
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await play(page);
  await expectSound(page, true);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to My sounds")).toBeVisible();
}
// TRLC-LINKS: REQ-SND-732, REQ-SND-797
async function unit({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.goto("./#/unit");
  const row = page.getByRole("row", { name: /Clean Boost/ });
  await expect(row).toBeVisible();
  await again(page);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Remove Clean Boost" }).click();
  await expect(row).toHaveCount(0);
}
for (const [name, works] of Object.entries({ library, create, unit }))
  test(`the page ${name} works when it is loaded again there and the library comes late`, works);
