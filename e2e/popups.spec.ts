// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whatever opens over the page is seen whole, in every size of the window: no menu and no help is cut off by
// what it opens from, and nothing lies over it.
import { expect, type Page } from "@playwright/test";
import { type Args, BOOST, boostOnUnit, editCode, find, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 720, height: 450 },
];
/** The points of a popup at which something else is seen; "nothing to see" for one that is empty or not there. */
// TRLC-LINKS: REQ-SND-785
function covered(page: Page, popup: string): Promise<string[]> {
  return page.evaluate((css) => {
    const found = [...document.querySelectorAll<HTMLElement>(css)].filter((e) => e.checkVisibility());
    if (!found.length || found.some((e) => !e.textContent.trim())) return ["nothing to see"];
    const INSET = 5; // inside a round corner
    return found.flatMap((e) => {
      const { left, right, top, bottom } = e.getBoundingClientRect();
      const xs = [left + INSET, (left + right) / 2, right - INSET];
      const ys = [top + INSET, (top + bottom) / 2, bottom - INSET];
      return xs
        .flatMap((x) => ys.map((y) => [x, y]))
        .filter(([x, y]) => !e.contains(document.elementFromPoint(x, y)))
        .map(([x, y]) => `${css} at ${Math.round(x)}, ${Math.round(y)}`);
    });
  }, popup);
}
// TRLC-LINKS: REQ-SND-785
async function seenWhole(page: Page, popup: string): Promise<void> {
  await expect.poll(() => covered(page, popup), { message: "cannot be seen" }).toEqual([]);
}
/** Opens every menu of the page, one after the other. */
// TRLC-LINKS: REQ-SND-785
async function eachMenu(page: Page, names: string[]): Promise<void> {
  const main = page.getByRole("main");
  for (const name of names) {
    const button = main.getByRole("button", { name, exact: true });
    await button.click();
    await seenWhole(page, ".menu-pop");
    await page.keyboard.press("Escape");
    await expect(page.locator(".menu-pop")).toHaveCount(0);
    await expect(button).toBeFocused();
  }
}
// TRLC-LINKS: REQ-SND-785
async function menusOfTheRig(page: Page): Promise<void> {
  await open(page);
  await boostOnUnit(page);
  await page.getByRole("button", { name: "Add to preset" }).click(); // (there is none yet: a new one is made)
  await page.getByRole("status").getByText("Added Clean Boost to New preset").waitFor();
  await eachMenu(page, ["Add to preset"]);
  await page.goto("./#/presets");
  await eachMenu(page, ["More for this preset", "More for this sound", "Store on unit"]);
}
// TRLC-LINKS: REQ-SND-758, REQ-SND-785
async function helpOfTheEditor(page: Page): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await editCode(page);
  await eachMenu(page, ["More"]);
  const editor = page.getByRole("textbox", { name: "Faust source" });
  await editor.press("Control+End");
  await editor.pressSequentially("\nfi.lowp");
  await seenWhole(page, ".cm-tooltip-autocomplete");
  await seenWhole(page, ".cm-completionInfo");
  await page.keyboard.press("Escape");
  await editor.pressSequentially("ass(1,900)");
  await page.keyboard.press("Escape");
  await expect(page.locator(".problems.bad")).toBeVisible(); // it takes room, and moves the line
  // (the line is as wide as the editor; its words begin on the left)
  await page
    .locator(".cm-line")
    .last()
    .hover({ position: { x: 60, y: 8 } });
  await seenWhole(page, ".cm-tooltip-hover");
}
for (const size of SIZES) {
  const at = `at ${size.width} by ${size.height}`;
  test.describe(at, () => {
    test.use({ viewport: size });
    test("the menus of the library and of a preset are seen whole", ({ page }: Args) => menusOfTheRig(page));
    test("the menu and the help of the editor are seen whole", ({ page }: Args) => helpOfTheEditor(page));
  });
}

/** The keyboard, opened while a sound of the library is open. */
// TRLC-LINKS: REQ-SND-713, REQ-SND-779
async function keyboardBesideASound(page: Page): Promise<void> {
  await open(page);
  await (await find(page, "Marimba")).locator(".who").click();
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
  await seenWhole(page, ".kbd");
  await expect(page.getByRole("button", { name: "Close details" })).toBeVisible();
}
for (const size of SIZES.slice(2))
  test.describe(`at ${size.width} by ${size.height}`, () => {
    test.use({ viewport: size });
    test("the keyboard is seen while a sound is open", ({ page }: Args) => keyboardBesideASound(page));
  });
