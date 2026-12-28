// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The user's work, when the browser stores it, and when it does not.
import { readFileSync } from "node:fs";
import { type Browser, expect, type Page } from "@playwright/test";
import { type Args, BOOST, beginKind, editCode, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

const alert = (page: Page) => page.locator(".keeping");
// TRLC-LINKS: REQ-SND-669
async function savedAll(page: Page) {
  const work = page.getByRole("dialog", { name: "Your work" });
  const download = page.waitForEvent("download");
  await work.getByRole("button", { name: "Save everything to a file" }).click();
  return JSON.parse(readFileSync(await (await download).path(), "utf8"));
}
// TRLC-LINKS: REQ-SND-663, REQ-SND-669
async function withoutAStore({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException("Not allowed.", "SecurityError");
    };
  });
  await open(page);
  await expect(alert(page)).toContainText("This browser does not store your work");
  await importFile(page, BOOST);
  await page.goto("./#/unit");
  await alert(page).getByRole("button", { name: "Save to a file" }).click();
  expect((await savedAll(page)).sounds).toHaveLength(1);
}
test("a browser without a store says so on every page, and gives the work as a file", withoutAStore);

// TRLC-LINKS: REQ-SND-662, REQ-SND-663
async function aFullStore({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    // The browser takes the request and gives up at the end, as it does when the disk is full.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      const r = put.apply(this, a);
      if ("full" in window) this.transaction.abort();
      return r;
    };
    Object.assign(window, { full: true });
  });
  await open(page, "create");
  await beginKind(page, "Drive");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alert(page)).toContainText("The browser has no room left for your work");
  await expect(page.getByText("Saved to My sounds")).toHaveCount(0);
  await expect(page.locator(".dochead")).toContainText("kept here");
  await page.evaluate(() => Reflect.deleteProperty(window, "full"));
  await alert(page).getByRole("button", { name: "Try again" }).click();
  await expect(alert(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to My sounds")).toBeVisible();
}
test("a sound is not saved in a full store, and is when there is room", aFullStore);

// TRLC-LINKS: REQ-SND-669, REQ-SND-670
async function fromOneBrowserToAnother({ page, browser }: Args & { browser: Browser }): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await editCode(page);
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to My sounds")).toBeVisible();
  await page.goto("./#/unit");
  await page.getByRole("button", { name: /Save or restore everything/ }).click();
  const file = JSON.stringify(await savedAll(page));
  const other = await (await browser.newContext()).newPage();
  await open(other, "unit");
  await other.getByRole("button", { name: /Save or restore everything/ }).click();
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Restore from a file" }).click();
  await (await chooser).setFiles({ name: "a.studio", mimeType: "", buffer: Buffer.from(file) });
  await other.getByRole("button", { name: "It is mine" }).click();
  await expect(other.getByText("Restored 2")).toBeVisible();
  await other.reload();
  await other.goto("./#/library");
  await expect(other.getByRole("button", { name: "My sounds 1" })).toBeVisible();
  await expect(other.getByRole("button", { name: "Received 1" })).toBeVisible();
  await other.context().close();
}
test("everything goes from one browser to another", fromOneBrowserToAnother);

// TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
async function withoutTheMakers({ page }: Args): Promise<void> {
  const text = { id: "my:b", lang: "faust", source: "process = _;", ui: null, presets: [], title: "Loud", values: {} };
  const lists = { sounds: [], presets: [], data: [], texts: [text], favourites: [] };
  const file = JSON.stringify({ format: "sound-studio", v: 1, at: 1, notes: {}, author: "", seed: null, ...lists });
  await open(page, "unit");
  await page.getByRole("button", { name: /Save or restore everything/ }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restore from a file" }).click();
  await (await chooser).setFiles({ name: "a.studio", mimeType: "", buffer: Buffer.from(file) });
  await page.getByRole("button", { name: "It is mine" }).click();
  await expect(page.getByRole("button", { name: "These are mine" })).toBeVisible();
  await page.getByRole("button", { name: "I am not sure" }).click();
  await expect(page.getByText("One text is in the list in Create")).toBeVisible();
}
test("a file that does not say who made what asks the player", withoutTheMakers);

// TRLC-LINKS: REQ-SND-668
async function withoutTheSmallStorage({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get: () => {
          throw new DOMException("Not allowed.", "SecurityError");
        },
      });
  });
  await open(page);
  await importFile(page, BOOST);
  await editCode(page);
  await expect(page.getByText("The browser cannot keep the text that is open.")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("process");
}
test("the studio works without the small storage", withoutTheSmallStorage);
