// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a player finds on the page: every control with its place, kind, name and state, and every
// number, sign and message. The table of promises (test/promises) is held against this.
import type { ElementHandle, Page } from "@playwright/test";
import { FINDER } from "./finder.ts";

export interface Found {
  /** Place / kind name: "Listen bar / button Play". */
  key: string;
  /** What it tells of itself: "pressed", "70", "off". */
  state: string[];
}
export interface Sight {
  controls: Found[];
  /** Every text outside of the controls. */
  texts: string[];
  /** Those of the texts that carry a number, or that are a sign or a message. */
  telling: string[];
}
interface Finder {
  look: () => Sight;
  find: (key: string) => Element[];
}

type WithFinder = typeof globalThis & { finder: Finder };

/** To be called before the page is opened. */
// TRLC-LINKS: REQ-SND-776
export async function withFinder(page: Page): Promise<void> {
  await page.addInitScript({ content: FINDER });
}
// TRLC-LINKS: REQ-SND-776
export function look(page: Page): Promise<Sight> {
  return page.evaluate(() => (globalThis as WithFinder).finder.look());
}
// TRLC-LINKS: REQ-SND-776
async function notOnce(page: Page, key: string): Promise<never> {
  const names = (await look(page)).controls.map((c) => c.key).filter((n) => !n.includes(" / option "));
  throw new Error(`Not once on the page: ${key}\n${names.join("\n")}`);
}
/** The one control with this key; waits for it. */
// TRLC-LINKS: REQ-SND-776
export async function control(page: Page, key: string): Promise<ElementHandle<HTMLElement>> {
  const one = page.waitForFunction(
    (k) => {
      const l = (globalThis as WithFinder).finder.find(k);
      return l.length === 1 && l[0];
    },
    key,
    { timeout: 20_000 },
  );
  return (await one.catch(() => notOnce(page, key))) as ElementHandle<HTMLElement>;
}
