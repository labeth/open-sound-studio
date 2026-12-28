// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What comes from somebody else: what the player is told and asked, and what it cannot do to the page.
import { expect, type Page } from "@playwright/test";
import { fileOf } from "./files.ts";
import { type Args, editCode, importFile, open, takeTheReady } from "./helpers.ts";
import { test } from "./trace.ts";

const text = (name: string, source: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
const GLASS = `declare name "Glass"; declare author "A. Maker"; declare helix_module "org.other.glass"; process = _;`;

// TRLC-LINKS: REQ-SND-655, REQ-SND-657
async function aFileWithoutASource({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, await fileOf("boost-closed.ohx"));
  await expect(page.locator(".facts")).toContainText("Ready-made, without a source: nobody can read what it does.");
  await page.getByRole("button", { name: "Add to unit" }).click();
  const ask = page.getByRole("dialog", { name: "Add Clean Boost?" });
  await expect(ask).toContainText("Somebody else made this sound");
  await expect(ask).toContainText("It is not signed, so nobody can tell whether that is true.");
  await expect(ask).toContainText("Nobody can read what this sound does");
  await expect(ask).toContainText("The file has a ready program and no source to compare it with.");
  await expect(ask).toContainText("A sound is a program. On the unit it can do anything");
  await expect(ask).toContainText("hold footswitch 1 while you switch it on");
  await expect(ask.getByRole("checkbox")).toHaveCount(0); // no key, so there is nobody to trust
}
test("a sound that nobody can read says so, before it is added", aFileWithoutASource);

/** The unit gets what the player can read, when nothing else is chosen. */
// TRLC-LINKS: REQ-SND-657
async function whatIsReadIsWhatIsBuilt({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, await fileOf("boost.ohx"));
  await page.getByRole("button", { name: "Add to unit" }).click();
  const ask = page.getByRole("dialog", { name: "Add Clean Boost?" });
  await expect(ask.getByRole("radio", { name: "Build it here from its source, which you can read" })).toBeChecked();
  await ask.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.locator(".snd[aria-selected=true]")).toContainText("Making the program for the unit");
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
test("a readable sound of somebody else is built from its source", whatIsReadIsWhatIsBuilt);

// TRLC-LINKS: REQ-SND-659
async function theMakersAreListed({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, await fileOf("boost-signed.ohx"));
  await page.getByRole("button", { name: "Add to unit" }).click();
  const ask = page.getByRole("dialog", { name: "Add Clean Boost?" });
  const trust = ask.getByRole("checkbox", { name: "Do not ask again for sounds signed with this key" });
  await expect(trust).not.toBeChecked();
  await trust.check();
  await takeTheReady(page);
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible();
  await page.goto("./#/unit");
  await page.getByRole("button", { name: "Makers you trust" }).click();
  const list = page.getByRole("region", { name: "Makers you trust" });
  await expect(list).toContainText("open-helixlt contributors");
  await page.reload();
  await page.getByRole("button", { name: "Makers you trust" }).click();
  await list.getByRole("button", { name: "Do not trust open-helixlt contributors any more" }).click();
  await expect(page.getByText("You trust nobody yet")).toBeVisible();
}
test("a maker is trusted when the player says so, and can be taken off the list", theMakersAreListed);

// TRLC-LINKS: REQ-SND-656
async function codeIsTakenOver({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, text("glass.dsp", GLASS));
  await expect(page.locator(".facts")).toContainText("First made by");
  await editCode(page, "Edit");
  const whose = page.getByText("Somebody else's code: Glass by A. Maker");
  await expect(whose).toBeVisible();
  const banner = page.locator(".note").filter({ has: whose });
  const heights = await Promise.all(
    [banner, page.locator(".codepane")].map(async (x) => (await x.boundingBox())!.height),
  );
  expect(heights[0], "the note leaves the page to the code").toBeLessThan(heights[1] / 3);
  await page.getByRole("button", { name: "Take it over" }).click();
  await expect(whose).toHaveCount(0);
  await expect(page.locator(".cm-content")).toContainText("(after Glass by A. Maker)");
}
test("the code of somebody else is marked, and taking it over names its first maker", codeIsTakenOver);
// TRLC-LINKS: REQ-SND-656
async function aCopyIsStillTheirs({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, await fileOf("boost-signed.ohx"));
  await editCode(page);
  await expect(page.getByText("Somebody else's code: Clean Boost by open-helixlt contributors")).toBeVisible();
}
test("a copy of a received sound is still somebody else's code", aCopyIsStillTheirs);

/** Puts a preset into the browser's store that no reader has checked. */
// TRLC-LINKS: REQ-SND-690
function spoilTheStore(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const r = indexedDB.open("sound-studio", 1);
    await new Promise((ok) => (r.onsuccess = ok));
    const o = r.result.transaction("presets", "readwrite").objectStore("presets");
    const keys = o.getAllKeys();
    await new Promise((ok) => (keys.onsuccess = ok));
    const put = o.put({ id: String(keys.result[0]), name: "Broken", modified: 1 }, keys.result[0]);
    await new Promise((ok) => (put.onsuccess = ok));
  });
}
// TRLC-LINKS: REQ-SND-690
async function onePageFails({ page }: Args): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "New preset" }).click();
  await expect(page.getByRole("region", { name: "New preset" })).toBeVisible();
  await page.waitForTimeout(500); // it is stored by then
  await spoilTheStore(page);
  await page.reload();
  await expect(page.getByText("This page could not be shown")).toBeVisible();
  await page.getByRole("link", { name: "Library" }).click();
  await expect(page.locator(".snd").first()).toBeVisible();
}
test("a page that fails says so, and the others still work", onePageFails);

// TRLC-LINKS: REQ-SND-692
async function aProgramThatNeverEnds({ page }: Args): Promise<void> {
  test.slow();
  await open(page);
  // As many copies as a program can ask for: the compiler would be at it for hours.
  const endless = `declare name "Endless"; f(0) = _; f(n) = f(n-1) <: _,_ :> f(n-1); process = f(40);`;
  void importFile(page, text("endless.dsp", endless));
  await expect(page.getByText("The compiler is still at work on this code")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Stop compiling" }).click();
  await expect(page.getByText("endless.dsp was not imported.")).toBeVisible();
  await importFile(page, text("glass.dsp", GLASS));
  await expect(page.getByRole("heading", { name: "Glass" })).toBeVisible();
}
test("a program that keeps the compiler busy can be stopped, and the next one compiles", aProgramThatNeverEnds);

// TRLC-LINKS: REQ-SND-694
async function onlyItsOwnScripts({ page }: Args): Promise<void> {
  await open(page);
  const did = await page.evaluate(async () => {
    const s = document.createElement("script");
    s.textContent = "window.ran = true";
    document.head.append(s);
    const away = await fetch("https://elsewhere.example/").then(
      () => "reached",
      () => "refused",
    );
    return { ran: "ran" in window, away };
  });
  expect(did).toEqual({ ran: false, away: "refused" });
}
test("the page runs no script that is not its own, and reaches nobody else", onlyItsOwnScripts);

// TRLC-LINKS: REQ-SND-693
async function aBridgeElsewhere({ page }: Args): Promise<void> {
  await open(page, "unit");
  await page.getByRole("textbox", { name: "Address of the simulator" }).fill("ws://elsewhere.example:8765/ohep");
  await page.getByRole("button", { name: /^Simulator/ }).click();
  await expect(
    page.getByText("The bridge has to run on this computer, at 127.0.0.1 or localhost.").first(),
  ).toBeVisible();
}
test("a bridge on another computer is refused with the reason", aBridgeElsewhere);
