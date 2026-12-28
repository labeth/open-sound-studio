// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Nobody comes to a real unit by one press. No device is opened here: the browser's list is a made one, and empty.
import { expect, type Page } from "@playwright/test";
import { type Args, open } from "./helpers.ts";
import { test } from "./trace.ts";

/** A list of devices that is closed without a choice, and how often it was opened. */
// TRLC-LINKS: REQ-SND-1001
async function withAnEmptyList(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const none = () => Promise.reject(new DOMException("No device selected.", "NotFoundError"));
    const requestDevice = () => {
      document.documentElement.dataset.asked = String(Number(document.documentElement.dataset.asked ?? 0) + 1);
      return none();
    };
    const usb = Object.assign(new EventTarget(), { requestDevice, getDevices: async () => [] });
    Object.defineProperty(navigator, "usb", { value: usb });
  });
  return async () => Number((await page.locator("html").getAttribute("data-asked")) ?? 0);
}
// TRLC-LINKS: REQ-SND-1001
async function realUnitIsAskedAbout({ page }: Args): Promise<void> {
  const opened = await withAnEmptyList(page);
  await open(page, "unit");
  const trial = page.getByRole("heading", { name: "Trial unit" });
  await expect(trial).toBeVisible();
  await page.getByRole("button", { name: /^Unit on USB/ }).click();
  const question = page.getByRole("dialog", { name: "Connect a real unit?" });
  await expect(question).toContainText("It may damage it");
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(trial).toBeVisible();
  expect(await opened()).toBe(0);
  await page.getByRole("button", { name: /^Unit on USB/ }).click();
  await question.getByRole("button", { name: "Connect all the same" }).click();
  await expect(page.getByText("so the trial unit is connected again")).toBeVisible();
  await expect(trial).toBeVisible();
  expect(await opened()).toBe(1);
}
test("a real unit is asked about first, and without one the trial unit is there again", realUnitIsAskedAbout);
