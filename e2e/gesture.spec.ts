// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Sound in a browser as people have it: it holds an audio device back until the player has clicked or pressed a
// key. The other tests start the browser without this rule.
import { expect, type Page } from "@playwright/test";
import { heldBack } from "./browsers.ts";
import { type Args, expectSound } from "./helpers.ts";
import { test } from "./trace.ts";

// A trace takes pictures of the page by scripts of its own, which count as a click as well.
test.use({ launchOptions: heldBack, trace: "off" });

type Global = typeof globalThis & { made: AudioContext[] };
const HELD = "held back";
/** Presses Play as a script does, which is no click for the browser, and tells when the page has given up on the
 * device. Nothing else may ask the page meanwhile: what a test evaluates in it counts as a click. */
// TRLC-LINKS: REQ-SND-786
async function playedByAScript(page: Page): Promise<void> {
  await page.addInitScript((held) => {
    const made: AudioContext[] = [];
    Object.assign(globalThis, { made });
    globalThis.AudioContext = class extends AudioContext {
      // TRLC-LINKS: REQ-SND-786
      constructor(o?: AudioContextOptions) {
        super(o);
        made.push(this);
      }
    };
    let pressed = false;
    const look = setInterval(() => {
      const play = document.querySelector<HTMLElement>('[aria-label="Play Tape Echo"]');
      if (play && !pressed) play.click();
      pressed ||= !!play;
      const isRunning = made.at(-1)?.state === "running";
      if (!isRunning && !document.querySelector(".notices")?.textContent?.includes("does not start")) return;
      clearInterval(look);
      console.info(held, made.at(-1)?.state);
    }, 100);
  }, HELD);
}
// TRLC-LINKS: REQ-SND-786
async function waitsForTheClick({ page }: Args): Promise<void> {
  await playedByAScript(page);
  const told = page.waitForEvent("console", { predicate: (m) => m.text().startsWith(HELD), timeout: 60_000 });
  await page.goto("#/library");
  expect((await told).text(), "the browser holds the device back").toBe(`${HELD} suspended`);
  const made = () => page.evaluate(() => (globalThis as Global).made.length);
  const before = await made();
  await page.getByRole("button", { name: "Play Tape Echo", exact: true }).first().click();
  await expectSound(page, true);
  expect(await made(), "the device that waited is used, and no new one is made").toBe(before);
}
test("a device that the browser holds back sounds at the player's first click", waitsForTheClick);
