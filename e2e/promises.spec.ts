// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every control of the studio does what the table of promises says of it.
import { expect, type Page } from "@playwright/test";
import { withMicrophone } from "./browsers.ts";
import type { Args } from "./helpers.ts";
import { keepsPromise, type Line, openScreen, type Player, SCREENS, type Screen, strangers } from "./promises.ts";
import { test } from "./trace.ts";

test.use(withMicrophone());
/** What is without a line in the table, with the step after which it was first there. */
type Strangers = Map<string, string>;
// TRLC-LINKS: REQ-SND-776
async function meet(page: Page, after: string, met: Strangers): Promise<void> {
  for (const x of await strangers(page)) if (!met.has(x)) met.set(x, after);
}
const nameOf = (l: Line) => l.when ?? `${l.as ?? l.control} ${l.do ?? ""}`;
// TRLC-LINKS: REQ-SND-776
async function everyLine(who: Player, s: Screen): Promise<void> {
  const met: Strangers = new Map();
  await openScreen(who, s);
  await meet(who.page, "opening", met);
  for (const line of s.lines) {
    await test.step(nameOf(line), () => keepsPromise(who, line));
    await meet(who.page, nameOf(line), met);
  }
  expect([...met], "is on the page, after a step, and has no line in the table").toEqual([]);
}
for (const s of SCREENS) {
  test(`${s.screen}: each control does what it promises, and each has a promise`, ({ page }: Args) =>
    everyLine({ page, keys: false }, s));
  test(`${s.screen}, by keyboard`, ({ page }: Args) => everyLine({ page, keys: true }, s));
}
