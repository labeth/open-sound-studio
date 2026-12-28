// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a player sets around the sounds of a preset: mix, pattern, pedals, and the slot on the unit.
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, boostOnUnit, expectSound, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-742
async function slide(el: Locator, to: number): Promise<void> {
  await el.evaluate((e: HTMLInputElement, v) => {
    e.value = String(v);
    e.dispatchEvent(new Event("input", { bubbles: true }));
  }, to);
}
// TRLC-LINKS: REQ-SND-742
function part(page: Page, name: string): Locator {
  return page.locator(".partbar .seg button, .partbar [role=radio], .partbar [role=tab]").filter({ hasText: name });
}

// TRLC-LINKS: REQ-SND-742, REQ-SND-749
async function mixIsHeard({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const bar = page.locator(".partbar");
  await slide(bar.getByLabel("Pan"), -0.5);
  await expect(bar.getByText("50% left")).toBeVisible();
  await slide(bar.getByLabel("Pan"), 1);
  await expect(bar.getByText("100% right")).toBeVisible();
  await slide(bar.getByLabel("Level"), -6);
  await expect(bar.getByText("-6.0 dB")).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await bar.getByRole("button", { name: "Mute" }).click();
  await expectSound(page, false);
}
test("a part has its place and level, and is silent when it is muted", mixIsHeard);

// TRLC-LINKS: REQ-SND-747, REQ-SND-753
async function patternIsDrawn({ page }: Args): Promise<void> {
  await rig(page, []);
  await part(page, "Drums").click();
  const kick = page.locator('[data-at="0:0"]');
  const states = ["on", "accent", "off"];
  for (const state of states) {
    await kick.click();
    await expect(kick).toHaveAttribute("aria-label", new RegExp(`step 1: ${state}$`));
  }
  await kick.press("ArrowDown");
  await expect(page.locator('[data-at="1:0"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-at="1:1"]')).toBeFocused();
}
test("a step is off, on or accented, and the arrow keys move in the grid", patternIsDrawn);

// TRLC-LINKS: REQ-SND-747
async function patternsFollowEachOther({ page }: Args): Promise<void> {
  await rig(page, []);
  await part(page, "Drums").click();
  await page.getByRole("button", { name: "New pattern" }).click();
  await page.locator('[data-at="0:3"]').click();
  await page.getByRole("button", { name: "Add the shown pattern" }).click();
  const order = page.locator(".order .chip");
  await expect(order).toHaveText(["1", "2"]);
  await order.first().click();
  await expect(order).toHaveText(["2"]);
  await expect(order).toBeDisabled();
}
test("patterns are put in an order, and one stays", patternsFollowEachOther);

// TRLC-LINKS: REQ-SND-746
async function pedalHasTwoEnds({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const box = page.locator(".pedalbox");
  const moves = box.getByRole("combobox");
  await moves.selectOption({ index: 1 });
  const [heel, toe] = [box.getByLabel("Heel down"), box.getByLabel("Toe down")];
  await expect(heel).toHaveValue("0");
  await expect(toe).toHaveValue("1");
  await slide(toe, 0.5);
  await expect(toe).toHaveValue("0.5");
  await box.getByText("Pedal 2").click();
  await expect(moves).toHaveValue("");
  await box.getByText("Pedal 1").click();
  await expect(toe).toHaveValue("0.5");
}
test("a pedal goes from the least at the heel to the most at the toe", pedalHasTwoEnds);

// TRLC-LINKS: REQ-SND-748
async function storedInTheSlot({ page }: Args): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await rig(page, ["plain gain"]);
  const store = page.getByRole("button", { name: "Store on unit" });
  await store.click();
  await page.getByRole("spinbutton", { name: "Slot" }).fill("7");
  await page.getByRole("spinbutton", { name: "Slot" }).press("Tab");
  await expect(page.getByText("This slot is empty.")).toBeVisible();
  await page.getByRole("button", { name: "Store in slot 7" }).click();
  await store.click();
  await page.getByRole("spinbutton", { name: "Slot" }).fill("7");
  await page.getByRole("spinbutton", { name: "Slot" }).press("Tab");
  await expect(page.getByText(/^Replaces “/)).toBeVisible();
}
test("a preset goes into the slot that is chosen, and what it replaces is said", storedInTheSlot);

// TRLC-LINKS: REQ-SND-744, REQ-SND-753
async function snapshotIsNamed({ page }: Args): Promise<void> {
  await rig(page, []);
  const snapshots = page.getByRole("group", { name: "Snapshots" });
  const rename = async (text: string, key: string) => {
    await snapshots.getByRole("button", { name: "Rename this snapshot" }).click();
    await snapshots.getByRole("textbox").fill(text);
    await snapshots.getByRole("textbox").press(key);
    await expect(snapshots.getByRole("textbox")).toHaveCount(0);
  };
  await rename("Verse", "Enter");
  await rename("Mistake", "Escape");
  await expect(snapshots.getByRole("button", { name: "Verse" })).toBeVisible();
}
test("a snapshot is named, and Escape leaves the name", snapshotIsNamed);

// TRLC-LINKS: REQ-SND-733, REQ-SND-748
async function storingSaysWhatIsMissing({ page }: Args): Promise<void> {
  await rig(page, []);
  const store = page.getByRole("button", { name: "Store on unit" });
  await expect(store).toBeDisabled();
  await expect(store).toHaveAttribute("title", /first$/);
}
test("a preset that cannot be stored says what to do first", storingSaysWhatIsMissing);

// TRLC-LINKS: REQ-SND-722, REQ-SND-743
async function menuOfAPreset({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const more = page.getByRole("button", { name: "More for this preset" });
  await more.click();
  const saved = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Save as a file" }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.json$/);
  await more.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(more).toBeFocused();
  await page.locator(".blk .face").press("Delete");
  await expect(page.locator(".blk")).toHaveCount(0);
}
test("the menu of a preset saves it as a file and closes with Escape", menuOfAPreset);
