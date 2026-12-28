// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// How the page starts and ends: nothing of the player's own is lost when the library comes late or not at all,
// when the page is closed in the middle of a word, or when it is open in two windows.
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { type Args, BOOST, beginKind, importFile, isThere, open, rig } from "./helpers.ts";
import { answerAsUnit } from "./otherunit.ts";
import { test } from "./trace.ts";

const INDEX = "**/library/index.json";
/** Holds the library back until the answer is called, which then waits for the end of the start. */
// TRLC-LINKS: REQ-SND-797
async function lateLibrary(page: Page, end = everythingIsThere): Promise<() => Promise<void>> {
  let deliver = () => {};
  const held = new Promise<void>((done) => {
    deliver = done;
  });
  await page.route(INDEX, (r) => held.then(() => r.continue()));
  return async () => {
    deliver();
    await end(page);
  };
}
/** The last thing at the start is the connection to a unit. */
// TRLC-LINKS: REQ-SND-797
async function everythingIsThere(page: Page): Promise<void> {
  await expect(page.getByRole("link", { name: /^(Trial unit|Simulator|No unit)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^No unit/ })).toHaveCount(0);
}
const text = (page: Page) => page.locator(".cm-content");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const program = (name: string) => `import("stdfaust.lib");
declare name "${name}";
declare author "me";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Half as loud.";
declare helix_class "drive";
declare helix_module "me.half";
process = _*0.5;`;
/** Puts a program in the place of the open one. */
// TRLC-LINKS: REQ-SND-794
async function write(page: Page, name: string): Promise<void> {
  await text(page).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(program(name));
  await expect(page.locator(".dochead")).toContainText(name);
}
/** A window with a new sound of this name in Create. */
// TRLC-LINKS: REQ-SND-794
async function writeNew(page: Page, name: string): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await write(page, name);
}
// TRLC-LINKS: REQ-SND-721
async function save(page: Page): Promise<void> {
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await button(page, "Save").click();
  await expect(page.getByText("Saved to My sounds")).toBeVisible();
}
/** The library shows this many own sounds, and one of this name. */
// TRLC-LINKS: REQ-SND-721
async function mine(page: Page, n: number, name: string): Promise<void> {
  await page.goto("./#/library");
  await isThere(page);
  await page.getByRole("button", { name: `My sounds ${n}` }).click();
  await expect(page.locator(".snd")).toHaveCount(n);
  await expect(page.locator(".snd").filter({ hasText: name })).toBeVisible();
}

// TRLC-LINKS: REQ-SND-721, REQ-SND-797
async function takenInStays({ page }: Args): Promise<void> {
  const come = await lateLibrary(page);
  await page.goto("./#/library");
  await importFile(page, BOOST);
  await expect(button(page, "Received 1")).toBeVisible();
  await come();
  await isThere(page);
  await expect(button(page, "Received 1")).toBeVisible();
}
test("a sound that is taken in while the library loads stays", takenInStays);
// TRLC-LINKS: REQ-SND-721, REQ-SND-797
async function newNameStays({ page }: Args): Promise<void> {
  await writeNew(page, "Half");
  await save(page);
  const come = await lateLibrary(page);
  await page.reload();
  await write(page, "Renamed");
  await button(page, "Save").click();
  await come();
  await mine(page, 1, "Renamed");
}
test("a sound that is renamed while the library loads keeps its new name", newNameStays);
// TRLC-LINKS: REQ-SND-721, REQ-SND-797
async function deletedStaysAway({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await expect(button(page, "Received 1")).toBeVisible();
  const come = await lateLibrary(page);
  await page.reload();
  await importFile(page, BOOST);
  await button(page, "Delete Clean Boost").click();
  await come();
  await isThere(page);
  await expect(button(page, "Received 0")).toBeVisible();
}
test("a sound that is deleted while the library loads stays away", deletedStaysAway);

/** What is open in Create after a reload with a library that comes late, or fails and comes when asked again. */
const LIBRARIES: Record<string, (page: Page) => Promise<() => Promise<void>>> = {
  "comes late": lateLibrary,
  "does not load": async (page) => {
    await page.route(INDEX, (r) => r.abort());
    return () => everythingIsThere(page);
  },
};
// TRLC-LINKS: REQ-SND-794, REQ-SND-797
async function openTextStays(page: Page, how: string): Promise<void> {
  await writeNew(page, "Not stored");
  const come = await LIBRARIES[how](page);
  await page.reload();
  await expect(text(page)).toContainText("Not stored");
  await page.waitForTimeout(1500); // longer than the pause after which the text is kept
  await come();
  await page.reload();
  await expect(text(page)).toContainText("Not stored");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
}
for (const how of ["comes late", "does not load"])
  test(`the open text is there again when the library ${how}`, ({ page }) => openTextStays(page, how));

// TRLC-LINKS: REQ-SND-795, REQ-SND-797
async function closedBeforeItRan({ page }: Args): Promise<void> {
  await writeNew(page, "Early");
  const come = await lateLibrary(page);
  await page.reload();
  await button(page, "Close this sound").click();
  await expect(page.getByText("because it has not been compiled yet")).toBeVisible();
  await come();
  await page
    .getByRole("listitem")
    .getByRole("button", { name: /^Early/ })
    .click();
  await expect(text(page)).toContainText("Early");
}
test("a text that is closed while the library loads is offered", closedBeforeItRan);

// TRLC-LINKS: REQ-SND-742, REQ-SND-797
async function openPresetStays({ page }: Args): Promise<void> {
  await open(page, "presets");
  await button(page, "New").click();
  await button(page, "New").click();
  const entries = page.getByRole("complementary", { name: "Presets" }).getByRole("button", { name: /^New preset/ });
  await expect(entries).toHaveCount(2);
  const come = await lateLibrary(page);
  await page.reload();
  await expect(entries).toHaveCount(2);
  const other = entries.and(page.locator("[aria-pressed=false]")).first();
  const name = await other.innerText();
  await other.click();
  await come();
  await isThere(page);
  await expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
}
test("the preset that is chosen while the library loads stays open", openPresetStays);
// TRLC-LINKS: REQ-SND-782, REQ-SND-797
async function nothingIsMissingYet({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  await expect(page.locator(".blk").first()).toBeVisible();
  await page.route(INDEX, (r) => r.abort());
  await page.reload();
  await expect(page.getByText("The library did not load")).toBeVisible();
  await expect(page.getByText(/missing/)).toHaveCount(0);
  await page.unroute(INDEX);
  await button(page, "Try again").click();
  await expect(page.locator(".blk").first()).toBeVisible();
  await expect(page.getByText(/missing/)).toHaveCount(0);
}
test("no sound of a preset is called missing because the library did not load", nothingIsMissingYet);

// TRLC-LINKS: REQ-SND-798
async function stillConnects(page: Page): Promise<void> {
  await page.waitForResponse(INDEX);
  await page.waitForTimeout(1000); // the trial unit answers at once
  await expect(page.getByRole("link", { name: /^Connecting/ })).toBeVisible();
}
// TRLC-LINKS: REQ-SND-798
async function chosenUnitStays({ page }: Args): Promise<void> {
  await answerAsUnit(page, { silent: true });
  const come = await lateLibrary(page, stillConnects);
  await page.goto("./#/unit");
  await page.getByRole("button", { name: /^Simulator/ }).click();
  await expect(page.getByRole("link", { name: /^Connecting/ })).toBeVisible();
  await come();
}
test("the trial unit does not take the place of a unit that is still being connected", chosenUnitStays);

/** Every answer of the browser's storage comes a third of a second late here. */
// TRLC-LINKS: REQ-SND-721, REQ-SND-725
async function firstSeenIsOwn({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("button", { name: /No name yet/ }).click();
  const window = page.getByRole("dialog", { name: "Your name and key" });
  await window.getByLabel("Name on your sounds").fill("Ada");
  await window.getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByRole("button", { name: /^Ada/ })).toBeVisible();
  await page.addInitScript(() => {
    const own = Object.getOwnPropertyDescriptor(IDBRequest.prototype, "onsuccess")!;
    const late = (f: (e: Event) => void) => (e: Event) => setTimeout(() => f(e), 300);
    Object.defineProperty(IDBRequest.prototype, "onsuccess", {
      // TRLC-LINKS: REQ-SND-721
      set(f) {
        own.set!.call(this, late(f));
      },
    });
  });
  await page.reload();
  const signature = page.locator(".ways").filter({ hasText: "Your signature" });
  await signature.waitFor();
  expect(await signature.innerText()).toContain("Ada");
}
test("the page is shown when the player's own things have been read", firstSeenIsOwn);

type Windows = Args & { context: BrowserContext };
// TRLC-LINKS: REQ-SND-721, REQ-SND-794
async function lastPresetIsStored({ page }: Args): Promise<void> {
  await open(page, "presets");
  const entries = page.getByRole("complementary", { name: "Presets" }).getByRole("button", { name: /^New preset/ });
  for (const n of [1, 2, 3, 4, 5]) {
    const again = page.waitForEvent("load");
    await button(page, "New").evaluate((b) => {
      (b as HTMLElement).click();
      location.reload();
    });
    await again;
    await expect(entries).toHaveCount(n);
  }
}
test("a preset is stored when the window goes away in the same moment", lastPresetIsStored);

/** Another window of the studio in the same browser. */
// TRLC-LINKS: REQ-SND-795
async function another(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await open(page, "create");
  return page;
}
/** Closes a window as the player does. */
// TRLC-LINKS: REQ-SND-795
async function shut(page: Page): Promise<void> {
  const gone = page.waitForEvent("close");
  await page.close({ runBeforeUnload: true });
  await gone;
}
// TRLC-LINKS: REQ-SND-794
async function closedInTheMiddle({ page, context }: Windows): Promise<void> {
  await writeNew(page, "Whole");
  await page.keyboard.type(" // the last wor");
  await shut(page);
  await expect(text(await another(context))).toContainText("the last wor");
}
test("a text is there to the last letter when its window was closed while it was typed", closedInTheMiddle);
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
async function eachWindowItsText({ page, context }: Windows): Promise<void> {
  await writeNew(page, "First");
  const second = await another(context);
  await writeNew(second, "Second");
  await page.reload();
  await expect(text(page)).toContainText("First");
  await second.reload();
  await expect(text(second)).toContainText("Second");
}
test("two windows keep a text each", eachWindowItsText);
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
async function bothAreOffered({ page, context }: Windows): Promise<void> {
  await writeNew(page, "First");
  const second = await another(context);
  await writeNew(second, "Second");
  const third = await another(context);
  await expect(third.getByText("Not stored yet")).toBeHidden();
  await page.reload();
  await expect(text(page)).toContainText("First");
  await page.waitForTimeout(1000); // longer than the pause after which a text is kept
  await shut(second); // the first is closed last, and "Second" is still the text that was changed last
  await shut(page);
  await third.reload();
  await expect(text(third)).toContainText("Second");
  await button(third, "Close this sound").click();
  await third
    .getByRole("listitem")
    .getByRole("button", { name: /^First/ })
    .click();
  await expect(text(third)).toContainText("First");
}
test("the texts of two windows that were closed are both offered", bothAreOffered);
// TRLC-LINKS: REQ-SND-722, REQ-SND-795
async function whatDoesNotCompileStays({ page }: Args): Promise<void> {
  await writeNew(page, "Broken");
  await page.keyboard.type("\nx = ;");
  await expect(page.getByRole("button", { name: /Line \d+/ })).toBeVisible({ timeout: 20_000 });
  await button(page, "Close this sound").click();
  await page.reload();
  const row = page.getByRole("listitem").getByRole("button", { name: /^Broken/ });
  await expect(row).toBeVisible();
  await button(page, "Delete the text of Broken").click();
  await expect(row).toBeHidden();
  await page.getByRole("button", { name: /^Undo/ }).click();
  await row.click();
  await expect(text(page)).toContainText("x = ;");
  await button(page, "Close this sound").click();
  await expect(row).toHaveCount(1);
}
test("a text that does not compile is offered until it is deleted", whatDoesNotCompileStays);
// TRLC-LINKS: REQ-SND-755, REQ-SND-795
async function fitsAPhone({ page }: Args): Promise<void> {
  await writeNew(page, "A name that is longer than a phone is wide, and then a little longer");
  await page.keyboard.type("\nx = ;");
  await expect(page.getByRole("button", { name: /Line \d+/ })).toBeVisible({ timeout: 20_000 });
  await button(page, "Close this sound").click();
  await page.setViewportSize({ width: 390, height: 800 });
  const name = await page
    .getByRole("listitem")
    .getByText(/^A name/)
    .boundingBox();
  expect(name!.width, "enough of the name to know the text by it").toBeGreaterThan(150);
  const bin = await page.getByRole("button", { name: /^Delete the text/ }).boundingBox();
  expect(bin!.x + bin!.width).toBeLessThanOrEqual(390);
}
test("the texts that are not stored fit a phone", fitsAPhone);
// TRLC-LINKS: REQ-SND-721, REQ-SND-796
async function neitherReplacesTheOther({ page, context }: Windows): Promise<void> {
  await writeNew(page, "Half");
  await save(page);
  const second = await another(context);
  await second.getByRole("listitem").getByRole("button", { name: /^Half/ }).click();
  await expect(second.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await write(second, "Half of the second");
  await save(second);
  await write(page, "Half of the first");
  await button(page, "Save").click();
  await expect(page.getByText("was changed in another window. Yours is saved beside it, as")).toBeVisible();
  await mine(page, 2, "Half of the second");
  await mine(second, 2, "Half of the first");
}
test("a sound that was changed in two windows is kept in both forms", neitherReplacesTheOther);
// TRLC-LINKS: REQ-SND-742, REQ-SND-796
async function presetsInBoth({ page, context }: Windows): Promise<void> {
  await open(page, "presets");
  const second = await context.newPage();
  await open(second, "presets");
  await button(page, "New").click();
  const entry = second.getByRole("complementary", { name: "Presets" }).getByRole("button", { name: /New preset/ });
  await expect(entry).toBeVisible();
  await entry.click();
  await button(page, "Undo: New preset")
    .or(page.getByRole("button", { name: /^Undo/ }))
    .first()
    .click();
  await expect(entry).toBeHidden();
}
test("a preset that is made or removed in one window is so in the other", presetsInBoth);
