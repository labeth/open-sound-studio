// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The list of the library: its shelves and filters, its keys, and what it says of the unit.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, BOOST, beginKind, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-718
function shelf(page: Page, name: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^${name} \\d+$`) });
}
/** How many sounds a shelf says it has, when the library has been read and the list shows that many. */
// TRLC-LINKS: REQ-SND-718
async function filled(page: Page, name: string): Promise<number> {
  await expect(shelf(page, name)).toHaveText(/[1-9]\d*$/); // while it loads, the list has empty rows and the shelf a 0
  const n = Number(/\d+$/.exec(await shelf(page, name).innerText())?.[0]);
  await expect(page.locator(".snd")).toHaveCount(n);
  return n;
}
/** The rows of one kind of sound. */
// TRLC-LINKS: REQ-SND-718
async function delays(page: Page): Promise<Locator> {
  await open(page);
  await shelf(page, "Delay").click();
  await filled(page, "Delay");
  return page.locator(".snd");
}

// TRLC-LINKS: REQ-SND-718, REQ-SND-755
async function shelves({ page }: Args): Promise<void> {
  await open(page);
  const rows = page.locator(".snd");
  const all = await filled(page, "Everything");
  await rows
    .nth(1)
    .getByRole("button", { name: /^Favourite/ })
    .click();
  await importFile(page, BOOST);
  await shelf(page, "Favourites").click();
  await expect(rows).toHaveCount(1);
  await shelf(page, "Received").click();
  await expect(rows.locator("b")).toHaveText(["Clean Boost"]);
  await shelf(page, "Everything").click();
  await expect(rows).toHaveCount(all + 1);
  await shelf(page, "On the unit").click();
  await expect(page.getByRole("main")).toContainText("The unit has no added sounds");
}
test("a shelf shows what belongs on it", shelves);

// TRLC-LINKS: REQ-SND-718
async function filtersGoAgain({ page }: Args): Promise<void> {
  const rows = await delays(page);
  const some = await rows.count();
  const tags = page.getByRole("group", { name: "Tags" }).getByRole("button");
  const tag = tags.and(page.getByRole("button", { name: await tags.last().innerText(), exact: true }));
  await tag.click();
  await expect(tag).toHaveAttribute("aria-pressed", "true");
  expect(await rows.count()).toBeLessThan(some);
  await tag.click();
  await expect(rows).toHaveCount(some);
  await shelf(page, "Delay").click();
  await expect.poll(() => rows.count()).toBeGreaterThan(some);
}
test("a filter goes away when it is chosen again", filtersGoAgain);

// TRLC-LINKS: REQ-SND-718, REQ-SND-755
async function allFiltersGo({ page }: Args): Promise<void> {
  const rows = await delays(page);
  const some = await rows.count();
  await page.getByRole("searchbox", { name: "Search sounds" }).fill("no such sound");
  await page.getByRole("button", { name: "Clear the filters" }).click();
  await expect.poll(() => rows.count()).toBeGreaterThan(some);
  await expect(page.getByRole("searchbox", { name: "Search sounds" })).toHaveValue("");
}
test("one button clears the filters when nothing is found", allFiltersGo);

// TRLC-LINKS: REQ-SND-719, REQ-SND-720, REQ-SND-753
async function keysOfTheList({ page }: Args): Promise<void> {
  const second = (await delays(page)).nth(1);
  const grid = page.getByRole("grid");
  await grid.press("Home");
  await grid.press("ArrowDown");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await grid.press("f");
  await expect(shelf(page, "Favourites")).toHaveText(/1$/);
  await grid.press("Enter");
  await expect(second.getByRole("button", { name: /^Stop / })).toBeVisible();
  await grid.press("Enter");
  await expect(second.getByRole("button", { name: /^Play / })).toBeVisible();
}
test("the keys of the list choose, play and mark", keysOfTheList);

// TRLC-LINKS: REQ-SND-719
async function playInTheRow({ page }: Args): Promise<void> {
  const rows = await delays(page);
  const shape = (n: number) => rows.nth(n).locator(".rowplay svg").innerHTML();
  const stop = rows.first().getByRole("button", { name: /^Stop / });
  await rows
    .first()
    .getByRole("button", { name: /^Play / })
    .click();
  await expect(stop).toBeVisible();
  expect(await shape(0)).not.toBe(await shape(1));
  await stop.click();
  await expect(stop).toHaveCount(0);
  expect(await shape(0)).toBe(await shape(1));
}
test("the button of a row plays and then stops, and looks like it", playInTheRow);

/** A name proves nothing, so the row goes by the sound that was sent from here. */
// TRLC-LINKS: REQ-SND-658, REQ-SND-733
async function versionsOnTheUnit({ page }: Args): Promise<void> {
  const state = page.locator(".snd .state");
  await open(page, "create");
  await beginKind(page, "Drive");
  await page.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.getByRole("button", { name: "Update on unit" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "Library" }).click(); // what is added is saved too
  await expect(state.filter({ hasText: "On unit" })).toHaveCount(1);
  await page.getByRole("link", { name: "Create" }).click();
  await page.getByRole("button", { name: "New Drive", exact: true }).click();
  const form = page.getByRole("dialog", { name: "About this sound" });
  await form.getByText("For sharing:").click();
  await form.getByLabel("Version", { exact: true }).fill("2.0.0");
  await form.getByRole("button", { name: "Apply" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("link", { name: "Library" }).click();
  await expect(state.filter({ hasText: "Other version" })).toHaveCount(1);
  await expect(state.filter({ hasText: "On unit" })).toHaveCount(0);
  await page.locator(".snd").filter({ hasText: "Other version" }).click();
  await expect(page.getByText(/2\.0\.0 \(unit has \d+\.\d+\.\d+\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Update on unit" })).toBeVisible();
}
test("a row says whether the unit has this version of the sound", versionsOnTheUnit);

// TRLC-LINKS: REQ-SND-718, REQ-SND-755
async function libraryDoesNotLoad({ page }: Args): Promise<void> {
  await page.route("**/library/**", (r) => r.abort());
  await page.goto("./#/library");
  await expect(page.getByText("The library did not load")).toBeVisible();
  await page.unroute("**/library/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".snd").first()).toBeVisible();
}
test("a library that does not load says so and is tried again", libraryDoesNotLoad);

// TRLC-LINKS: REQ-SND-726
async function fileIsDropped({ page }: Args): Promise<void> {
  await open(page);
  const bytes = [...readFileSync(BOOST)];
  const files = await page.evaluateHandle((b) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(b)], "a.ohx"));
    return d;
  }, bytes);
  await page.locator(".lib").dispatchEvent("drop", { dataTransfer: files });
  await expect(page.getByRole("heading", { name: "Clean Boost" })).toBeVisible();
}
test("a file that is dropped on the library is taken in", fileIsDropped);
