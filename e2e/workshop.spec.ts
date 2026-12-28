// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What somebody does who has never programmed: each task with the mouse alone, and no more presses than it needs.
import { expect, type Page } from "@playwright/test";
import { type Args, expectSound, open } from "./helpers.ts";
import { test } from "./trace.ts";

const GUITAR = /Change the sound of my guitar/;
const KEYS = /An instrument for the keys/;
const picture = (page: Page) => page.getByRole("region", { name: "Picture of the sound" });
const part = (page: Page, title: string) => page.locator(".partbox").filter({ hasText: title });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
/** The parts in the picture, in the order in which they are read. */
const row = (page: Page) => page.locator(".partbox b").allTextContents();
/** The page counts the presses of the mouse. */
// TRLC-LINKS: REQ-SND-950
async function begin(page: Page, which: RegExp): Promise<void> {
  await page.addInitScript(() => {
    const w = Object.assign(globalThis, { presses: 0 });
    addEventListener("pointerdown", () => w.presses++, true);
  });
  await open(page, "create");
  await button(page, which).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
}
// TRLC-LINKS: REQ-SND-950
async function took(page: Page, most: number): Promise<void> {
  const n = await page.evaluate(() => (globalThis as unknown as { presses: number }).presses);
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(most);
}

// TRLC-LINKS: REQ-SND-950, REQ-SND-953, REQ-SND-954
async function darker({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await expectSound(page, true);
  await button(page, "Darker").click();
  await button(page, /^Hear it: /)
    .first()
    .click();
  await expect(page.getByText("Costs the unit almost nothing.").first()).toBeVisible();
  await expect(picture(page).getByText(/^You hear a trial/)).toBeVisible();
  await button(page, /^Take it: /)
    .first()
    .click();
  await expect(picture(page).getByText(/^Taken: /)).toBeVisible();
  await took(page, 4);
  await picture(page).getByRole("button", { name: "Undo" }).click();
  await expect(picture(page).getByText(/^Taken: /)).toHaveCount(0);
}
test("make this guitar sound darker", darker);

// TRLC-LINKS: REQ-SND-951, REQ-SND-953
async function softerStart({ page }: Args): Promise<void> {
  await begin(page, KEYS);
  await expect(page.locator(".endcard", { hasText: "The key you press" })).toBeVisible();
  await expect(page.locator(".gift")).toHaveText(["pitch", "on / off, strength"]);
  await button(page, "Softer start").click();
  await button(page, /^Hear it: /)
    .first()
    .click();
  await expect(picture(page).getByText(/^You hear a trial/)).toBeVisible();
  await button(page, /^Take it: /)
    .first()
    .click();
  await expect(part(page, "Follow the key")).toHaveAttribute("data-fresh", "true");
  await took(page, 4);
}
test("give the synth a softer start", softerStart);

// TRLC-LINKS: REQ-SND-957, REQ-SND-967, REQ-SND-968
async function whichIsRough({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  const wires = page.locator(".wiretap");
  await expect(wires).toHaveCount(5);
  await wires.nth(1).click();
  await expect(picture(page).getByText("You hear only the sound after “Cut the rumble”")).toBeVisible();
  await wires.nth(2).click();
  await expect(picture(page).getByText("You hear only the sound after “Make it rough”")).toBeVisible();
  await part(page, "Make it rough").click();
  await expect(page.getByRole("region", { name: "Explanation" })).toContainText("rough");
  await button(page, "Hear it without").click();
  await expect(picture(page).getByText("You hear the sound without “Make it rough”")).toBeVisible();
  await took(page, 5);
  expect(await row(page)).toEqual(["Cut the rumble", "Make it rough", "Soften the edge", "Loudness"]);
}
test("find out which part makes it rough", whichIsRough);

// TRLC-LINKS: REQ-SND-953, REQ-SND-955
async function echoWithAKnob({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await button(page, "An echo").click();
  await button(page, /^Take it: /)
    .first()
    .click();
  await expect(picture(page).getByText(/^Taken: /)).toBeVisible();
  const turns = page.getByRole("region", { name: "Turn it" });
  const slider = turns.getByRole("slider").first();
  const before = await slider.getAttribute("aria-valuetext");
  await slider.press("PageUp");
  await expect(slider).not.toHaveAttribute("aria-valuetext", before!);
  await turns
    .getByRole("button", { name: /^Make a knob on the unit: / })
    .first()
    .click();
  await expect(picture(page).getByText(/” is now the knob “/)).toBeVisible();
  await took(page, 4);
  await button(page, "Controls").click();
  await expect(page.locator(".soundpane")).toContainText(/Time\s*[\d.]+ ms/);
}
test("put an echo in, and give it a knob on the unit", echoWithAKnob);

// TRLC-LINKS: REQ-SND-961
async function standsStillAgain({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await button(page, "Moving").click();
  await button(page, "Take it: Automatic wah").click();
  await part(page, "Soften the edge").click();
  const edge = page.getByRole("slider", { name: "Edge", exact: true });
  const was = await edge.getAttribute("aria-valuetext");
  await button(page, "Moved by…: Edge").click();
  await button(page, "Take it: A slow wave for Edge").click();
  await expect(button(page, "Stop moving this: Edge")).toBeInViewport({ ratio: 0.9 });
  await button(page, "Stop moving this: Edge").click();
  await expect(button(page, "Stop moving this: Edge")).toHaveCount(0);
  await expect(edge).toHaveAttribute("aria-valuetext", was!);
  await expect(picture(page).getByRole("status")).toContainText("“Edge” is moved by nothing but its knob again.");
}
test("let a slow wave move a slider, and stop it again", standsStillAgain);

// TRLC-LINKS: REQ-SND-962
async function isTurnedDown({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await part(page, "Loudness").click();
  const strength = page.getByRole("slider", { name: "Strength" });
  await strength.press("End");
  const said = picture(page).getByRole("status");
  await expect(said).toContainText("It is too loud: its tops are cut off.", { timeout: 20_000 });
  await button(page, "Turn it down").click();
  await expect(said).toHaveText(/^Nothing is cut off any more: “Loudness” went from 100 to 0?\.?[\d.]+\.\s*$/);
  await expect(said).not.toContainText("too loud", { timeout: 20_000 });
}
test("a slider that makes the sound too loud says so, and one press turns it down", isTurnedDown);

// TRLC-LINKS: REQ-SND-957
async function otherOrder({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await part(page, "Make it rough").click();
  await button(page, "Move Make it rough one place later").click();
  await expect.poll(() => row(page)).toEqual(["Cut the rumble", "Soften the edge", "Make it rough", "Loudness"]);
  await button(page, "Remove it").click();
  await expect.poll(() => row(page)).toEqual(["Cut the rumble", "Soften the edge", "Loudness"]);
  await took(page, 4);
}
test("put a part in another place, and remove it", otherOrder);

// TRLC-LINKS: REQ-SND-958
async function asLoudAsBefore({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await part(page, "Make it rough").click();
  await button(page, "Remove it").click();
  const said = picture(page).getByRole("status");
  await expect(said).toContainText("The whole sound is quieter now, because “Make it rough” made it louder.");
  await button(page, "Bring the loudness back").click();
  await expect(said).toHaveText(/^As loud as before: “Loudness” went from 0\.3 to [\d.]+\.\s*$/);
  await expect(button(page, "Bring the loudness back")).toHaveCount(0);
  await took(page, 4);
}
test("a part is removed, and the sound is as loud as before in one press", asLoudAsBefore);

// TRLC-LINKS: REQ-SND-952, REQ-SND-956
async function mendsIt({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await button(page, "Picture and code").click();
  const code = page.getByRole("textbox", { name: "Faust source" });
  const text = await code.innerText();
  await code.fill('import("stdfaust.lib"); process = fi.lowpas(1, 900);');
  const mender = page.getByRole("region", { name: "Something is wrong in the code" });
  await mender.getByRole("button", { name: /fi\.lowpass/ }).click({ timeout: 20_000 });
  await expect(code).toContainText("fi.lowpass(1, 900)");
  await expect(mender).toHaveCount(0, { timeout: 20_000 });
  await code.fill("process = _ : nonsense;");
  await mender.getByRole("button", { name: "Go back to what worked" }).click({ timeout: 20_000 });
  await expect(code).toContainText("fi.lowpass(1, 900)");
  expect(text).toContain("process");
  await page.reload();
  await expect(button(page, "Picture and code")).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
}
test("a mistake is mended with one press, and the choice of picture and code is kept", mendsIt);

// TRLC-LINKS: REQ-SND-950, REQ-SND-966
async function looksIntoOne({ page }: Args): Promise<void> {
  await begin(page, /^Fading echoes/);
  expect((await row(page)).length).toBeGreaterThan(1);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
}
test("a small sound is opened to see how it is made", looksIntoOne);
// TRLC-LINKS: REQ-SND-952
async function onAPhone({ page }: Args): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await begin(page, GUITAR);
  await part(page, "Make it rough").click();
  await expect(page.getByRole("region", { name: "Explanation" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Faust source" })).toBeHidden();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
}
test("the picture stands upright on a phone, with its explanation", onAPhone);

// TRLC-LINKS: REQ-SND-959
async function turnIt(page: Page, name: string): Promise<void> {
  await page.getByRole("region", { name: "Turn it" }).getByRole("slider", { name }).press("ArrowRight");
}
const wave = (behind: string) => (page: Page) => button(page, new RegExp(`^Listen after “${behind}”`)).click();
/** A word, and one of its ways. */
const taking = (word: string, way: string) => async (page: Page) => {
  await button(page, word).click();
  await button(page, `Take it: ${way}`).click();
};
type Press = (page: Page) => Promise<void>;
const COURSES: Record<string, Press[]> = {
  "Build a fuzz": [
    wave("Less bass"),
    taking("Rougher", "Cut it off flat"),
    (page) => turnIt(page, "Strength"),
    taking("Darker", "Close a door"),
    (page) => button(page, "Make a knob on the unit: Holds back what is above").click(),
  ],
  "Build an echo": [
    taking("An echo", "Echoes that fade"),
    (page) => turnIt(page, "Comes later by"),
    (page) => turnIt(page, "How much comes back"),
    async (page) => {
      await button(page, "Look inside").click();
      await wave("Delay")(page);
    },
    async (page) => {
      await button(page, "Whole sound").click();
      await part(page, "Echoes that fade").click();
      await button(page, "Make a knob on the unit: Comes later by").click();
    },
  ],
  "Build a voice for the keys": [
    wave("Make the tone"),
    taking("Darker", "Close a door"),
    taking("Softer start", "Give the note more time to get loud"),
    taking("A second voice", "The same tone, a little off"),
    taking("In a room", "A small room"),
  ],
};
for (const [name, presses] of Object.entries(COURSES)) {
  // TRLC-LINKS: REQ-SND-959
  async function toItsEnd({ page }: Args): Promise<void> {
    await open(page, "create");
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    const lesson = page.getByRole("region", { name });
    for (const [i, press] of presses.entries()) {
      await expect(lesson).toContainText(`Step ${i + 1} of ${presses.length}`, { timeout: 20_000 });
      await press(page);
    }
    await expect(lesson).toContainText("You have built", { timeout: 20_000 });
    await button(page, "Close").click();
    await expect(lesson).toHaveCount(0);
  }
  test(`${name}, step by step`, toItsEnd);
}

/** What the course marks now; a part that is chosen already is not to be pressed again. */
const marked = (page: Page) => page.locator('.work [data-next]:not(.partbox[aria-pressed="true"])').first();
/** Presses what is marked, and nothing else, until the course is at its end. */
// TRLC-LINKS: REQ-SND-959
async function byItsMarks(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  const lesson = page.getByRole("region", { name });
  for (let n = 0; n < 14; n++) {
    await expect(marked(page).or(lesson.getByText(/^You have built/))).toBeVisible({ timeout: 20_000 });
    if (await lesson.getByText(/^You have built/).isVisible()) return;
    const mark = marked(page);
    await expect(mark).toBeInViewport({ ratio: 0.9 });
    const [was, onPicture] = [await mark.elementHandle(), await mark.evaluate((e) => !!e.closest(".figure"))];
    if (onPicture) await expect(mark).toHaveCSS("outline-color", "rgb(255, 255, 255)");
    const slides = (await mark.getAttribute("type")) === "range";
    await (slides ? mark.press("ArrowRight") : mark.click());
    await expect
      .poll(() =>
        marked(page)
          .evaluate((e, o) => e === o, was, { timeout: 500 })
          .catch(() => false),
      )
      .toBe(false);
  }
  throw new Error(`${name} did not come to its end`);
}
// TRLC-LINKS: REQ-SND-959
async function allByTheirMarks({ page }: Args): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "create");
  for (const name of Object.keys(COURSES)) {
    await byItsMarks(page, name);
    await button(page, "Controls").click();
    await button(page, "Close this sound").click();
  }
}
test("the three courses, one after the other, by nothing but their marks", allByTheirMarks);
// TRLC-LINKS: REQ-SND-959
async function allOnAPhone({ page }: Args): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await allByTheirMarks({ page } as Args);
}
test("the three courses by their marks on a phone", allOnAPhone);

// TRLC-LINKS: REQ-SND-966, REQ-SND-968
async function largeSound({ page }: Args): Promise<void> {
  await open(page, "library");
  const search = page.getByRole("searchbox", { name: "Search sounds" });
  await search.fill("Open Crunch");
  await search.press("Enter");
  await button(page, "Edit a copy").click();
  await expect(part(page, "First valve")).toContainText("Bends the wave as a valve does");
  const all = button(page, "Show all 4").first();
  await expect(all).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 60_000 });
  const few = await page.locator(".wiretap").count();
  await all.click();
  await expect.poll(() => page.locator(".wiretap").count()).toBeGreaterThan(few);
  await button(page, "As one wire").first().click();
  await expect(page.locator(".wiretap")).toHaveCount(few);
}
test("a large sound says what its parts do, and its many wires are one", largeSound);

// TRLC-LINKS: REQ-SND-966, REQ-SND-967, REQ-SND-968
async function insideAKey({ page }: Args): Promise<void> {
  await open(page, "library");
  const search = page.getByRole("searchbox", { name: "Search sounds" });
  await search.fill("Tine Piano");
  await search.press("Enter");
  await button(page, "Edit a copy").click();
  await part(page, "One key").dblclick();
  await expect(part(page, "Rod and coil")).toContainText("A thin metal rod swings");
  await expect(part(page, "Hammer")).toBeVisible();
  await expect(page.getByText("The waves appear in a moment…")).toBeVisible();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("The waves appear in a moment…")).toHaveCount(0);
}
test("the voice of an instrument opens, and its wires can be heard", insideAKey);

// TRLC-LINKS: REQ-SND-719, REQ-SND-794
async function comesBack({ page }: Args): Promise<void> {
  await begin(page, GUITAR);
  await button(page, "Save").click();
  await expect(page.getByText("Saved to My sounds")).toBeVisible();
  await page.reload();
  const title = await page.locator(".dochead h2").innerText();
  await expect(page.getByText(`You go on with “${title}”`)).toBeVisible();
  await expect(page.getByText("Press play to hear it", { exact: true })).toBeVisible();
  await button(page, "New sound").click();
  await expect(page.getByText("What do you want to make?")).toBeVisible();
  await page.locator(".minelist").getByRole("button", { name: title }).click();
  await expect(button(page, "Stop")).toBeVisible();
  await expect(page.getByText("You go on with")).toHaveCount(0);
}
test("a page that is opened again says what it goes on with, and a saved sound plays when it is opened", comesBack);
