// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, beginKind, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

const PAGES = ["library", "create", "presets", "unit"];

// TRLC-LINKS: REQ-SND-753
async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} ${n.any[0]?.message ?? ""}`));
}
/** Presses the buttons with these names one after the other. */
// TRLC-LINKS: REQ-SND-753
async function press(page: Page, ...names: (string | RegExp)[]): Promise<void> {
  for (const name of names) await page.getByRole("button", { name }).first().click();
}
/** What the pages show once they are in use. */
const VIEWS: Record<string, (page: Page) => Promise<void>> = {
  "library with a sound": (page) => page.locator(".snd").first().click(),
  "create with a program": async (page) => {
    await beginKind(page, "Synth");
    await press(page, "Keyboard");
    await expect(page.getByRole("button", { name: "Add to unit" })).toBeEnabled({ timeout: 20000 });
  },
  "create with a picture": async (page) => {
    await press(page, /^Change the sound of my guitar/, /^Make it rough/, "Darker");
    await expect(page.locator(".wiretap")).toHaveCount(5, { timeout: 20000 });
  },
  "presets with a chain": async (page) => {
    await press(page, "New preset", /^Add a sound at place/);
    await page.getByRole("dialog").locator("li .take").first().click();
  },
  "unit with the update": (page) => press(page, /^Update$/),
  "library with the help": (page) => press(page, /^Help/),
  "unit with the keys": (page) => press(page, /^No name yet/),
};
const WIDTHS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1100 },
  phone: { width: 390, height: 844 },
};
const LOOKS = [
  ["dark", "desktop"],
  ["light", "desktop"],
  ["dark", "tablet"],
  ["light", "phone"],
] as const;
for (const [colorScheme, size] of LOOKS) {
  test.describe(`${colorScheme}, ${size}`, () => {
    test.use({ colorScheme, viewport: WIDTHS[size] });
    // Colours that still move to their value would be measured on the way.
    test.use({ contextOptions: { reducedMotion: "reduce" } });
    for (const name of PAGES)
      test(`${name} meets WCAG AA`, async ({ page }) => {
        await open(page, name);
        expect(await faults(page)).toEqual([]);
      });
    for (const [name, prepare] of Object.entries(VIEWS))
      test(`${name} meets WCAG AA`, async ({ page }) => {
        await open(page, name.split(" ")[0]);
        await prepare(page);
        expect(await faults(page)).toEqual([]);
      });
  });
}

// TRLC-LINKS: REQ-SND-753
async function fitsAPhone({ page }: Args): Promise<void> {
  await page.setViewportSize(WIDTHS.phone);
  for (const name of PAGES) {
    await open(page, name);
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await width(), name).toBeLessThanOrEqual(WIDTHS.phone.width);
  }
  await open(page);
  await page.locator(".snd").first().click();
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByRole("button", { name: "Close details" })).toBeHidden();
}
test("no page is wider than a phone", fitsAPhone);
test.describe("under a finger, where the buttons are larger", () => {
  test.use({ viewport: WIDTHS.phone, isMobile: true, hasTouch: true });
  /** Is the page where it was, and has nothing pushed its beginning out of sight? */
  // TRLC-LINKS: REQ-SND-753
  async function staysInPlace(page: Page): Promise<void> {
    const main = page.locator("#main");
    expect(await main.evaluate((e) => [e.scrollLeft, e.scrollTop])).toEqual([0, 0]);
  }
  // TRLC-LINKS: REQ-SND-753
  async function theUnitDoesNotSlide({ page }: Args): Promise<void> {
    await open(page, "unit");
    for (const name of ["Makers you trust", "Impulse responses and models", "Update", "On the unit"]) {
      const tab = page.getByRole("group", { name: "Show" }).getByRole("button", { name, exact: true });
      await tab.tap();
      await expect(tab, "all of it").toBeInViewport({ ratio: 1 });
      await staysInPlace(page);
    }
  }
  test("the parts of the unit page are all in sight, and it does not slide", theUnitDoesNotSlide);
  // TRLC-LINKS: REQ-SND-753, REQ-SND-953
  async function theNameStays({ page }: Args): Promise<void> {
    await open(page, "create");
    await page.getByRole("button", { name: /^Change the sound of my guitar/ }).tap();
    const name = page.locator(".dochead h2");
    await expect(name).toBeInViewport({ ratio: 1 });
    for (const word of ["Rougher", "Darker"]) {
      await page.getByRole("button", { name: word, exact: true }).tap();
      await page
        .getByRole("button", { name: /^Take it: / })
        .first()
        .tap();
      await expect(page.getByText(/^Taken: /).first()).toBeVisible();
    }
    await staysInPlace(page);
    // (it made room for the picture, and is one movement of the finger away)
    await name.scrollIntoViewIfNeeded();
    await expect(name).toBeInViewport({ ratio: 1 });
    await staysInPlace(page);
  }
  test("the name of a sound stays in reach while parts are put in", theNameStays);
  // TRLC-LINKS: REQ-SND-753
  async function presetsDoNotSlide({ page }: Args): Promise<void> {
    await rig(page, ["chorus", "neural amp", "overdrive"]);
    const pane = page.locator(".rig");
    await expect(page.locator(".blk .face")).toHaveCount(3);
    for (const face of await page.locator(".blk .face").all()) {
      await face.click();
      expect(await pane.evaluate((r) => r.scrollWidth - r.clientWidth), await face.innerText()).toBe(0);
    }
  }
  test("a preset does not slide sideways", presetsDoNotSlide);
});

// TRLC-LINKS: REQ-SND-757
async function aboutNamesThePrograms({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("button", { name: "Help and shortcuts" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /about/i }).click();
  await expect(page.getByRole("dialog")).toContainText("Programs it uses, as separate files");
  await expect(
    page
      .getByRole("dialog")
      .getByRole("listitem")
      .filter({ hasText: /^Faust/ })
      .first(),
  ).toBeVisible();
}
test("About names the programs that the studio uses", aboutNamesThePrograms);

// TRLC-LINKS: REQ-SND-754
async function themeStays({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("button", { name: "Use the light theme" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Use the dark theme" })).toBeVisible();
}
test("the theme is kept over a reload", themeStays);

// TRLC-LINKS: REQ-SND-753
async function reachedWithTab({ page }: Args): Promise<void> {
  await open(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Skip to the page" })).toBeFocused();
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
}
test("the focus starts at the top and is visible", reachedWithTab);

/** The boxes of two elements share no point. */
// TRLC-LINKS: REQ-SND-683
async function apart(a: Locator, b: Locator): Promise<void> {
  const [x, y] = [(await a.boundingBox())!, (await b.boundingBox())!];
  const beside = x.x + x.width <= y.x || y.x + y.width <= x.x;
  expect(beside || x.y + x.height <= y.y || y.y + y.height <= x.y, "side by side").toBe(true);
}
// TRLC-LINKS: REQ-SND-683
async function nothingCoversThePhone({ page }: Args): Promise<void> {
  await page.setViewportSize(WIDTHS.phone);
  await open(page, "presets");
  await page.getByRole("button", { name: "New preset" }).click();
  await apart(page.getByRole("group", { name: "Notes play" }), page.getByRole("combobox", { name: "MIDI out" }));
  await open(page, "create");
  await beginKind(page, "Delay");
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const code = page.getByRole("textbox", { name: "Faust source" });
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await code.press("Control+End");
  await code.pressSequentially("\nnonsense");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  await expect(page.getByText("Last version that worked")).toBeVisible();
  expect(await page.evaluate(() => document.querySelector(".soundpane")!.scrollWidth)).toBeLessThanOrEqual(
    WIDTHS.phone.width,
  );
  const reset = (await page.getByRole("button", { name: "Knobs back to start", exact: true }).boundingBox())!;
  expect(reset.x + reset.width).toBeLessThanOrEqual(WIDTHS.phone.width);
  await page.getByRole("button", { name: "Close this sound" }).click();
  const notice = page.locator(".notice");
  await expect(notice).toBeVisible();
  await apart(notice, page.getByRole("navigation", { name: "Main" }));
  await apart(notice, page.locator("main h2").first());
}
test("on a phone no text lies over another and no notice over the title", nothingCoversThePhone);
