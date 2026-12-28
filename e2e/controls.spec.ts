// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Each kind of control does what its picture says, by mouse and from the keyboard.
import { expect, type Locator, type Page } from "@playwright/test";
import { mayUseTheClipboard } from "./browsers.ts";
import { type Args, beginKind, open } from "./helpers.ts";
import { test } from "./trace.ts";

const EVERY = `import("stdfaust.lib");
declare name "Every Control";
g = hslider("Gain[style:knob][unit:dB]", 0, -20, 20, 1);
w = vslider("Width[unit:%]", 50, 0, 100, 1);
c = nentry("Count", 3, 1, 8, 1);
m = nentry("Shape[style:menu{'Sine':0;'Square':1;'Saw':2}]", 0, 0, 2, 1);
r = nentry("Range[style:radio{'Low':0;'Mid':1;'High':2}]", 0, 0, 2, 1);
s = checkbox("Bright");
b = button("Freeze");
process = _*(g+w+c+m+r+s+b);`;
/** The sound with every control, open and compiled. */
// TRLC-LINKS: REQ-SND-704, REQ-SND-705
async function every(page: Page): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20000 });
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.evaluate((text) => navigator.clipboard.writeText(text), EVERY);
  await page.keyboard.press("Control+V");
  await expect(page.getByRole("slider", { name: "Gain" })).toBeVisible({ timeout: 20000 });
}
test.use({ permissions: mayUseTheClipboard });
// TRLC-LINKS: REQ-SND-705
async function drag(page: Page, el: Locator, [dx, dy]: [number, number]): Promise<void> {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}
// TRLC-LINKS: REQ-SND-705
async function now(el: Locator): Promise<number> {
  return Number(await el.getAttribute("aria-valuenow"));
}

// TRLC-LINKS: REQ-SND-705, REQ-SND-753
async function knobTurns({ page }: Args): Promise<void> {
  await every(page);
  const gain = page.getByRole("slider", { name: "Gain" });
  await drag(page, gain, [0, -40]);
  expect(await now(gain)).toBeGreaterThan(0);
  await gain.dblclick();
  await expect(gain).toHaveAttribute("aria-valuenow", "0");
  await expect(gain.locator("path.val"), "the ring begins at 0 dB").toHaveAttribute("d", "");
  await drag(page, gain, [0, 40]);
  expect(await now(gain)).toBeLessThan(0);
  await gain.press("Delete");
  await drag(page, gain, [40, 0]);
  expect(await now(gain), "to the right").toBeGreaterThan(0);
  await gain.press("Delete");
  await drag(page, gain, [-40, 0]);
  expect(await now(gain), "to the left").toBeLessThan(0);
  await gain.press("Delete");
  await gain.press("ArrowUp");
  await expect(gain).toHaveAttribute("aria-valuetext", /^\+?1(\.0)? dB$/);
  await gain.hover();
  await page.mouse.wheel(0, 100);
  await expect(gain).toHaveAttribute("aria-valuenow", "0");
}
test("a knob goes up when it is dragged up or to the right, and back with a double click", knobTurns);

// TRLC-LINKS: REQ-SND-705
async function sliderSlides({ page }: Args): Promise<void> {
  await every(page);
  const width = page.getByRole("slider", { name: "Width" });
  await drag(page, width, [30, 0]);
  expect(await now(width)).toBeGreaterThan(50);
  await width.press("Home");
  await expect(width).toHaveAttribute("aria-valuenow", "0");
  await width.press("End");
  await expect(width).toHaveAttribute("aria-valuenow", "100");
}
test("a slider goes up to the right", sliderSlides);

// TRLC-LINKS: REQ-SND-705, REQ-SND-706
async function valueIsTyped({ page }: Args): Promise<void> {
  await every(page);
  const gain = page.getByRole("slider", { name: "Gain" });
  const knob = page.locator(".ctl.knob").filter({ hasText: "Gain" });
  await knob.getByRole("button").click();
  await knob.getByRole("textbox").fill("-12");
  await knob.getByRole("textbox").press("Enter");
  await expect(gain).toHaveAttribute("aria-valuenow", "-12");
  await knob.getByRole("button").click();
  await knob.getByRole("textbox").fill("7");
  await knob.getByRole("textbox").press("Escape");
  await expect(gain).toHaveAttribute("aria-valuenow", "-12");
}
test("a value is typed, and Escape leaves it as it was", valueIsTyped);

// TRLC-LINKS: REQ-SND-705
async function numberSteps({ page }: Args): Promise<void> {
  await every(page);
  const count = page.getByRole("textbox", { name: "Count" });
  await page.getByRole("button", { name: "More Count" }).click();
  await expect(count).toHaveValue("4");
  await page.getByRole("button", { name: "Less Count" }).click();
  await page.getByRole("button", { name: "Less Count" }).click();
  await expect(count).toHaveValue("2");
  await count.fill("99");
  await count.press("Tab");
  await expect(count).toHaveValue("8");
}
test("a number has a button for more and one for less, and ends at its range", numberSteps);

// TRLC-LINKS: REQ-SND-705, REQ-SND-753
async function choicesAreMade({ page }: Args): Promise<void> {
  await every(page);
  const shape = page.getByRole("combobox", { name: "Shape" });
  await expect(shape.getByRole("option")).toHaveText(["Sine", "Square", "Saw"]);
  await shape.selectOption("Saw");
  // The panel is drawn anew from the value of the sound.
  await page.getByRole("button", { name: "Unit screen" }).click();
  await expect(page.getByRole("slider", { name: /Shape$/ })).toHaveAttribute("aria-valuetext", "Saw");
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await expect(shape.locator("option:checked")).toHaveText("Saw");
  const range = page.getByRole("radiogroup", { name: "Range" });
  await range.getByRole("radio", { name: "Mid" }).click();
  await expect(range.getByRole("radio", { name: "Mid" })).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(range.getByRole("radio", { name: "High" })).toBeChecked();
  await expect(range.getByRole("radio", { name: "High" })).toBeFocused();
}
test("a menu and a row of choices take the one that is chosen", choicesAreMade);

// TRLC-LINKS: REQ-SND-705
async function switchesSwitch({ page }: Args): Promise<void> {
  await every(page);
  const bright = page.getByRole("switch", { name: "Bright" });
  await expect(bright).not.toBeChecked();
  await bright.click();
  await expect(bright).toBeChecked();
  await expect(page.locator(".ctl.switch .readout")).toHaveText("On");
  await bright.click();
  await expect(bright).not.toBeChecked();
}
test("a switch goes on and off, and says which", switchesSwitch);

/** Nine knobs: two pages of the screen. */
const NINE = `import("stdfaust.lib");
process = _ * (1 + sum(i, 9, hslider("Knob %i", 0, 0, 1, 0.01)));`;
// TRLC-LINKS: REQ-SND-707
async function screenHasPages({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await page.locator(".cm-content").fill(NINE);
  await page.getByRole("button", { name: "Unit screen" }).click();
  await expect(page.getByText(/^Page 1 of 2$/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Page back" })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Knob 1: Knob 0" })).toBeVisible();
  await page.getByRole("button", { name: "Page on" }).click();
  await expect(page.getByRole("img", { name: "Unit screen, page 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Page on" })).toBeDisabled();
  await expect(page.locator(".uknob:not(.idle)")).toHaveCount(3);
  await page.getByRole("button", { name: "Page back" }).click();
  await expect(page.getByText(/^Page 1 of 2$/)).toBeVisible();
}
test("the screen of the unit turns its pages", screenHasPages);
