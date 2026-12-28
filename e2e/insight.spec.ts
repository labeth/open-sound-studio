// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// "Hear it" and "Take it" are in sight as soon as something is offered, whatever else is open, in windows of any size.
import { expect, type Page } from "@playwright/test";
import { type Args, open } from "./helpers.ts";
import { test } from "./trace.ts";

const WINDOWS = [
  { name: "in a wide window", width: 1440, height: 900 },
  { name: "in a low window", width: 1280, height: 720 },
  { name: "on a phone", width: 390, height: 844 },
];
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).first();

/** Whether both buttons of an offer can be pressed where they are, without scrolling. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-954
function isInSight(page: Page, name: string): Promise<string[]> {
  return page.evaluate((what) => {
    const hidden = (label: string): boolean => {
      const all = [...document.querySelectorAll<HTMLElement>("button")];
      const e = all.find((x) => x.ariaLabel?.startsWith(`${label}: ${what}`));
      if (!e) return true;
      const r = e.getBoundingClientRect();
      const corners = [r.top + 3, r.bottom - 3].map((y) => document.elementFromPoint(r.x + r.width / 2, y));
      return corners.some((x) => !x || !e.contains(x));
    };
    return ["Hear it", "Take it"].filter(hidden);
  }, name);
}
/** The offers whose buttons lie over something else of them, wherever the pane is scrolled to. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-954
async function covered(page: Page): Promise<string[]> {
  const isCovered = (name: HTMLElement) => {
    name.scrollIntoView({ block: "end" });
    const own = name.parentElement!.querySelector(".try")!;
    const row = own.getBoundingClientRect();
    const others = [...name.parentElement!.children].filter((e) => e !== own).map((e) => e.getBoundingClientRect());
    return others.some((r) => row.top < r.bottom - 1 && r.top < row.bottom - 1);
  };
  const found: string[] = [];
  for (const b of await page.locator(".ways:not(.movers) > li:has(.try) > b").all())
    if (await b.evaluate(isCovered)) found.push(await b.innerText());
  return found;
}
// TRLC-LINKS: REQ-SND-953, REQ-SND-954
async function offered(page: Page, name: string, where: string): Promise<void> {
  await expect.poll(() => isInSight(page, name), { message: `out of sight, ${where}`, timeout: 10_000 }).toEqual([]);
  // (also when the waves have come and the picture has its height)
  await page.waitForTimeout(1200);
  expect(await isInSight(page, name), `out of sight later, ${where}`).toEqual([]);
}
// TRLC-LINKS: REQ-SND-953
async function begin(page: Page): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
}
// TRLC-LINKS: REQ-SND-953, REQ-SND-988
async function wordsAndEcho(page: Page): Promise<void> {
  await begin(page);
  await button(page, "Darker").click();
  await offered(page, "", "for a word");
  await button(page, "An echo").click();
  await offered(page, "Echoes that fade", "for another word");
  await button(page, "Take it: Echoes that fade").click();
  await button(page, "Look inside").click();
  await page.locator(".partbox", { hasText: "Delay" }).click();
  await button(page, "Rougher").click();
  await offered(page, "Press it softly", "inside of an echo");
  await button(page, "Take it: Press it softly").click();
  await expect(button(page, "Let it fade")).toBeVisible({ timeout: 20_000 });
  await button(page, "Brighter").click();
  await offered(page, "", "with the word that the sound does not die away");
}
// TRLC-LINKS: REQ-SND-981, REQ-SND-985, REQ-SND-990
async function shelfAndMore(page: Page): Promise<void> {
  await begin(page);
  await page.locator(".partbox", { hasText: "Make it rough" }).click();
  await button(page, "Keep it for other sounds").click();
  await page.getByText("More ways to build").click();
  await offered(page, "Side by side", "for a shape");
  await button(page, "Borrow a part from another sound").click();
  for (const group of ["Rough", "Speaker"]) {
    await button(page, group).click();
    await offered(page, "", `on the shelf under ${group}`);
  }
  expect(await covered(page), "buttons over something of their offer").toEqual([]);
  await button(page, "Yours").click();
  await offered(page, "Make it rough", "for an own part");
  await page.getByRole("searchbox", { name: "Look for a part" }).fill("valve");
  await offered(page, "", "for a word that was typed");
  await button(page, "Close the shelf").click();
  await button(page, /^Moved by…/).click();
  await offered(page, "", "for what moves a slider");
}
/** What the player works on stands in the picture where it can be seen, and so does the place of the next change. */
// TRLC-LINKS: REQ-SND-965
async function newPartSeen(page: Page): Promise<void> {
  await begin(page);
  for (const [word, name] of [
    ["In a room", "A small room"],
    ["Rougher", "Press it softly"],
  ]) {
    await button(page, word).click();
    await button(page, `Take it: ${name}`).click();
    const part = page.locator(".partbox", { hasText: name });
    await expect(part).toHaveAttribute("aria-pressed", "true");
    await expect(part).toBeInViewport({ ratio: 0.95 });
    await expect(page.getByText("changes go here")).toBeInViewport({ ratio: 0.95 });
    await expect(page.getByRole("heading", { name, exact: true })).toBeInViewport();
  }
}
for (const { name, ...size } of WINDOWS) {
  test.describe(name, () => {
    test.use({ viewport: size });
    test("an offer for a word is in sight with its buttons", ({ page }: Args) => wordsAndEcho(page));
    test("a new part and the place of the next change are in sight", ({ page }: Args) => newPartSeen(page));
    test("an offer of the shelf is in sight with its buttons", ({ page }: Args) => shelfAndMore(page));
  });
}
