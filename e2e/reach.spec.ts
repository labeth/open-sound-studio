// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every control of every screen can be reached on a phone and with the page zoomed to 200 %: it can be
// scrolled into the window, and nothing lies over it there.
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, beginKind, open } from "./helpers.ts";
import { openScreen, SCREENS, type Screen } from "./promises.ts";
import { test } from "./trace.ts";

/** A zoom of 200 % gives the page half of the window's pixels in each direction. */
const WINDOWS = [
  { name: "on a phone", width: 390, height: 844 },
  { name: "at 200 % zoom", width: 720, height: 450 },
];
type WithFinder = typeof globalThis & { finder: { controls: () => HTMLElement[]; keyOf: (e: Element) => string } };

/** The controls that cannot be pressed where they are. */
// TRLC-LINKS: REQ-SND-779
function outOfReach(page: Page, inside = "body"): Promise<string[]> {
  return page.evaluate((box) => {
    const { finder } = globalThis as WithFinder;
    const pressed = (e: HTMLElement): boolean => {
      e.scrollIntoView({ block: "center", inline: "center" });
      const r = e.getBoundingClientRect();
      // (a point outside the window has no element)
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!top && [top.contains(e), e.contains(top), top.closest("label")?.contains(e)].includes(true);
    };
    return finder
      .controls()
      .filter((e) => e.closest(box) && !e.matches("option,.skip,[data-note]") && !pressed(e))
      .map(finder.keyOf);
  }, inside);
}
/** A notice lies over the page too; it can come while the page is looked at, and has its own button to dismiss it. */
// TRLC-LINKS: REQ-SND-779
async function outOfReachWithoutNotices(page: Page, inside = "body"): Promise<string[]> {
  for (const x of await page.locator(".notices").getByRole("button", { name: "Dismiss" }).all()) await x.click();
  return outOfReach(page, inside);
}
// TRLC-LINKS: REQ-SND-779
async function allInReach(page: Page, s: Screen, size: { width: number; height: number }): Promise<void> {
  await openScreen({ page, keys: false }, { ...s, width: undefined });
  await page.setViewportSize(size);
  // Details that are open lie over the page, and have a button that closes them.
  const close = page.getByRole("button", { name: "Close details" });
  if (s.at === "library" && s.files) await expect(close).toBeVisible(); // (they open when the file is read)
  if (await close.isVisible()) {
    await expect.poll(() => outOfReachWithoutNotices(page, ".inspect"), { message: "cannot be reached" }).toEqual([]);
    await close.click();
  }
  await expect.poll(() => outOfReachWithoutNotices(page), { message: "cannot be reached" }).toEqual([]);
  if (s.at === "practice") return; // it has no listen bar
  if (!(await page.getByRole("dialog").count()))
    await page.getByRole("button", { name: "Tempo, compare, volume" }).click();
  await expect.poll(() => outOfReachWithoutNotices(page), { message: "cannot be reached" }).toEqual([]);
}
for (const { name, ...size } of WINDOWS)
  for (const s of SCREENS.filter((x) => !x.width))
    test(`${s.screen}: everything is in reach ${name}`, ({ page }: Args) => allInReach(page, s, size));

// TRLC-LINKS: REQ-SND-742, REQ-SND-779
async function pickerInReach({ page }: Args): Promise<void> {
  const s = SCREENS.find((x) => x.screen === "presets, chain")!;
  await openScreen({ page, keys: false }, { ...s, open: ["Start / button New preset"] });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Add a sound at place 1" }).click();
  await expect.poll(() => outOfReach(page), { message: "cannot be reached" }).toEqual([]);
}
test("the window for choosing a sound is in reach on a phone", pickerInReach);
// TRLC-LINKS: REQ-SND-779
async function noButtonStandsAlone({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Synth");
  const head = page.locator(".dochead");
  const middle = async (at: Locator) => {
    const box = (await at.boundingBox())!;
    return box.y + box.height / 2;
  };
  for (let width = 380; width <= 900; width += 20) {
    await page.setViewportSize({ width, height: 450 });
    const more = await middle(head.getByRole("button", { name: "More", exact: true }));
    expect(Math.abs(more - (await middle(head.locator(".btn.main")))), `between the two at ${width}`).toBeLessThan(5);
  }
}
test("the menu of an open sound stands beside its main button in a window of any width", noButtonStandsAlone);

// TRLC-LINKS: REQ-SND-742, REQ-SND-779
async function chainComesEarly({ page }: Args): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "presets");
  await page.getByRole("button", { name: "Open Edge of Breakup" }).click();
  await expect(page.getByText("sounds are not on the unit yet")).toBeVisible();
  const { y } = (await page.locator(".chain").boundingBox())!;
  expect(y, "where the chain begins").toBeLessThan((844 - 68) / 2); // (the bar at the bottom has 68)
  const cut = await page.locator(".rig .named input").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(cut, "what is cut from the name of the preset").toBeLessThanOrEqual(1); // (a width is rounded)
}
test("the chain of a preset begins in the upper half of a phone", chainComesEarly);
