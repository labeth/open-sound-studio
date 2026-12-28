// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A part of another sound is looked for, heard on one's own sound and taken, with the mouse alone.
import { writeFileSync } from "node:fs";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { type Args, expectSound, open } from "./helpers.ts";
import { test } from "./trace.ts";

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const picture = (page: Page) => page.getByRole("region", { name: "Picture of the sound" });
const parts = (page: Page) => page.locator(".partbox b");
// TRLC-LINKS: REQ-SND-981
async function toTheShelf(page: Page, which: RegExp): Promise<void> {
  await open(page, "create");
  await button(page, which).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
  await button(page, "Borrow a part from another sound").click();
}
// TRLC-LINKS: REQ-SND-980, REQ-SND-981, REQ-SND-982, REQ-SND-983
async function borrows({ page }: Args): Promise<void> {
  await page.route("**/library/partsizes.json", (r) => r.fulfill({ json: {} }));
  await toTheShelf(page, /Change the sound of my guitar/);
  await expectSound(page, true);
  const before = await parts(page).allTextContents();
  await button(page, "Speaker").click();
  await button(page, "Hear it: Speaker").click();
  await expect(picture(page).getByText(/^You hear a trial/)).toBeVisible();
  // the picture stays in sight, and nothing is changed yet
  await expect(parts(page).first()).toBeInViewport();
  expect(await parts(page).allTextContents()).toEqual(before);
  const inHand = page.getByRole("region", { name: "Explanation" });
  await expect(inHand.getByRole("heading", { name: "What it does to your sound" })).toBeVisible();
  await expect(inHand).toContainText("With it");
  // the next kind is heard at once
  const from = await inHand.getByRole("heading", { level: 3 }).textContent();
  await button(page, "A brighter one: Speaker").click();
  await expect(inHand.getByRole("heading", { level: 3 })).not.toHaveText(from!);
  await expect(button(page, "Hear it as it was: Speaker")).toBeVisible();
  await button(page, "Take it: Speaker").click();
  await expect(
    page.getByText(
      "A borrowed part in this sound is not measured yet, so nobody knows whether it is too big for the unit. “Check the size” tells it.",
    ),
  ).toBeVisible({ timeout: 20_000 });
  await expect(parts(page)).toHaveCount(before.length + 1);
  await picture(page).getByRole("button", { name: "Undo" }).click();
  await expect(parts(page)).toHaveCount(before.length);
}
test("borrow a speaker, listen to another one, take it, and undo it", borrows);

// TRLC-LINKS: REQ-SND-981
async function searches({ page }: Args): Promise<void> {
  await toTheShelf(page, /An instrument for the keys/);
  const look = page.getByRole("searchbox", { name: "Look for a part" });
  await look.fill("wobble");
  await expect(page.getByRole("list", { name: "On the shelf" }).getByRole("listitem").first()).toBeVisible();
  await look.fill("nothing like it");
  await expect(page.getByText("No part is called that and fits here.")).toBeVisible();
}
test("look for a part by what is heard", searches);

// TRLC-LINKS: REQ-SND-980, REQ-SND-981
async function saysWhatFails({ page }: Args): Promise<void> {
  const told = (text: string) => expect(page.locator(".notices")).toContainText(text);
  await page.route("**/library/shelf.json", (r) => r.abort());
  await toTheShelf(page, /Change the sound of my guitar/);
  await told("The shelf could not be loaded.");
  await page.unroute("**/library/shelf.json");
  // the words are there again, and the shelf opens with the next press
  await page.route("**/library/shelf/*.dsp", (r) => r.fulfill({ body: "borrowed = nothing_like_it;" }));
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Speaker").click();
  await button(page, "Take it: Speaker").click();
  await told("This part does not work here.");
  await expect(parts(page)).toHaveCount(4);
}
test("a shelf that is not there and a part that does not work are told, and change nothing", saysWhatFails);

// TRLC-LINKS: REQ-SND-981
async function findsTheKind({ page }: Args): Promise<void> {
  await toTheShelf(page, /Change the sound of my guitar/);
  await button(page, "Rough").click();
  const look = page.getByRole("searchbox", { name: "Look for a part" });
  await look.fill("wah");
  // the whole shelf is looked through, not the group that was open
  await expect(button(page, "Take it: Wah")).toBeVisible();
  await look.fill("dark speaker");
  await expect(page.getByRole("list", { name: "On the shelf" })).toContainText("Dark Lead 4x12");
  await expect(page.getByRole("listitem").filter({ hasText: "Bass 1x18" })).toHaveCount(0);
  // a part that is pressed is told of, while the shelf stays open
  await page.locator(".partbox", { hasText: "Soften the edge" }).click();
  await expect(page.getByRole("slider", { name: "Edge" })).toBeVisible();
  await expect(look).toBeVisible();
}
test("a word finds its kind on the whole shelf", findsTheKind);

// TRLC-LINKS: REQ-SND-966, REQ-SND-987
async function undoneFromInside({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await page.locator(".partbox", { hasText: "Make it rough" }).click();
  await page.getByText("More ways to build").click();
  await button(page, "Choose the parts").click();
  await page.getByRole("textbox", { name: "What is it called?" }).fill("Rusty amp");
  await button(page, "Make it one part").click();
  await expect(page.getByText(/undefined/)).toHaveCount(0);
  await button(page, "Look inside").click();
  const path = page.getByRole("navigation", { name: "Where you are" });
  await expect(path).toContainText("Rusty amp");
  await page.keyboard.press("Control+z");
  await expect(picture(page)).toContainText("Taken back: Rusty amp.");
  await expect(path).not.toContainText("Rusty amp");
  await expect(parts(page)).toHaveCount(4);
}
test("an undo from inside a box shows the whole sound again, and says what it took back", undoneFromInside);

// TRLC-LINKS: REQ-SND-988
async function tellsOfNoEnd({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
  await button(page, "An echo").click();
  await button(page, "Take it: Echoes that fade").click();
  await button(page, "Look inside").click();
  await page
    .locator(".partbox", { hasText: "Keep it for a moment" })
    .or(page.locator(".partbox").first())
    .first()
    .click();
  await button(page, "Rougher").click();
  await button(page, "Take it: Press it softly").click();
  await expect(picture(page)).toContainText("This sound does not die away any more", { timeout: 20_000 });
  await button(page, "Let it fade").click();
  await expect(picture(page)).toContainText(/It fades now\. Of what went in again, [\d.]+% still does\./, {
    timeout: 30_000,
  });
  await expect(button(page, "Let it fade")).toHaveCount(0);
}
test("an echo that does not die away any more is told of, and fades after one press", tellsOfNoEnd);

// TRLC-LINKS: REQ-SND-988
async function fadesWithoutANumber({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await button(page, "Picture and code").click();
  const code = page.locator(".cm-content");
  await code.fill('import("stdfaust.lib"); process = + ~ (@(16000) : ma.tanh : /(0.5));');
  await button(page, "Let it fade").click({ timeout: 20_000 });
  await expect(picture(page)).toContainText(/It fades now\. Of what went in again, [\d.]+% still does\./, {
    timeout: 30_000,
  });
  await expect(code).toContainText("/(0.5)) : *(");
}
test("a loop that has no number to turn down gets one", fadesWithoutANumber);

// TRLC-LINKS: REQ-SND-989, REQ-SND-993
async function tellsOfTooMuch({ page }: Args): Promise<void> {
  await page.route("**/library/partsizes.json", (r) => r.fulfill({ json: {} }));
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await button(page, "Picture and code").click();
  const rooms = Array.from({ length: 20 }, (_, n) => `small_room_${n + 2}`);
  const lines = rooms.map((r) => `${r} = *(0.9);`).join("\n");
  await page.locator(".cm-content").fill(`import("stdfaust.lib");\n${lines}\nprocess = ${rooms.join(" : ")};`);
  const what = page.getByRole("region", { name: "What should change?" });
  await expect(what).toContainText("Too big for the unit", { timeout: 20_000 });
  await expect(what).toContainText(/This one needs about 1\d\d% of that. “Small room 2” takes the most: about 8%/);
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Speaker").click();
  await expect(page.getByRole("list", { name: "On the shelf" })).toContainText("not measured yet");
}
test("a sound that gets too big is told of, with the part that needs the most", tellsOfTooMuch);

/** "Make this one part", from the chosen part and the one behind it. */
// TRLC-LINKS: REQ-SND-987
async function makeOne(page: Page, title: string): Promise<void> {
  await page.getByText("More ways to build").click();
  await button(page, "Choose the parts").click();
  await page.getByLabel("What is it called?").fill(title);
  await button(page, "Make it one part").click();
}
// TRLC-LINKS: REQ-SND-980, REQ-SND-987
async function joinsABorrowedPart({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Rough").click();
  await button(page, "Take it: A valve").click();
  await expect(picture(page)).toContainText("is a new part");
  await page.locator(".partbox", { hasText: "Loudness" }).click();
  await makeOne(page, "8 valves");
  await expect(picture(page)).toContainText("Taken: “8 valves” is one part now.");
  const turn = page.getByRole("region", { name: "Turn it" });
  await expect(turn.getByRole("slider", { name: "How hard it is pushed" })).toBeVisible();
  await expect(page.getByText("Go back to what worked")).toHaveCount(0);
}
test("a borrowed part becomes one with its neighbour and keeps its sliders", joinsABorrowedPart);
// TRLC-LINKS: REQ-SND-987
async function saysWhyNot({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await button(page, "Picture and code").click();
  const code = "two(k) = first : second with { first = *(k); second = +(k); };\nprocess = two(2) : two(3);";
  await page.locator(".cm-content").fill(`import("stdfaust.lib");\n${code}`);
  await page.locator(".partbox").first().click();
  await button(page, "Look inside").click();
  await page.locator(".partbox").first().click();
  await makeOne(page, "Both");
  await expect(page.getByText("These parts cannot be made into one.")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("process = two(2) : two(3);");
}
test("parts that cannot become one stay as they are, and the page says so", saysWhyNot);

const kept = (page: Page) => page.getByRole("list", { name: "Your own parts" });
// TRLC-LINKS: REQ-SND-990, REQ-SND-991
async function keepsAPart({ page }: Args): Promise<void> {
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await page.locator(".partbox", { hasText: "Make it rough" }).click();
  await button(page, "Keep it for other sounds").click();
  await expect(picture(page)).toContainText(
    "Kept in this browser: “Make it rough” is on the shelf now, under “Yours”.",
  );
  // in another sound
  await button(page, "New sound").click();
  await button(page, /An instrument for the keys/).click();
  await expect(page.locator(".wiretap").first()).toBeVisible({ timeout: 20_000 });
  const before = await parts(page).count();
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Yours").click();
  await expect(kept(page).getByRole("listitem")).toHaveCount(1);
  await button(page, "Hear it: Make it rough").click();
  await expect(button(page, "Hear it as it was: Make it rough")).toBeVisible({ timeout: 20_000 });
  await button(page, "Take it: Make it rough").click();
  await expect(parts(page)).toHaveCount(before + 1);
  // as a file, and back from it as a stranger's
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Yours").click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Save as a file: Make it rough").click(),
  ]);
  await button(page, "Throw away: Make it rough").click();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await choose(page, await file.path());
  await expect(kept(page)).toContainText("Somebody else made this part");
  await expect(button(page, "Take it: Make it rough")).toBeVisible();
  // after a visit of another page it is still there
  await page.reload();
  await expect(picture(page)).toBeVisible({ timeout: 20_000 });
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Yours").click();
  await expect(kept(page).getByRole("listitem")).toHaveCount(1);
}
test("a part is kept, taken into another sound, saved as a file and opened again", keepsAPart);
// TRLC-LINKS: REQ-SND-991
async function choose(page: Page, path: string): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    button(page, "Open a part from a file").click(),
  ]);
  await chooser.setFiles(path);
}
const PART = { kind: "sound-studio-part", v: 1, title: "Nice", says: "", author: "", license: "", files: [] };
/** The shelf, with a part from this file. */
// TRLC-LINKS: REQ-SND-991
async function opens(page: Page, info: TestInfo, part: object): Promise<void> {
  const path = info.outputPath("bad.part.json");
  writeFileSync(path, JSON.stringify({ ...PART, ...part }));
  await open(page, "create");
  await button(page, /Change the sound of my guitar/).click();
  await button(page, "Borrow a part from another sound").click();
  await button(page, "Yours").click();
  await choose(page, path);
}
// TRLC-LINKS: REQ-SND-991
async function refusesWhatReachesOut({ page }: Args, info: TestInfo): Promise<void> {
  await opens(page, info, { text: 'borrowed = ffunction(float system(float), "stdlib.h", "");\n' });
  await expect(page.getByText(/bad\.part\.json was not opened\./)).toBeVisible();
  await expect(page.getByText(/reaches out of the sound/)).toBeVisible();
  await expect(kept(page)).toHaveCount(0);
}
test("the file of a part that reaches out of the sound is refused", refusesWhatReachesOut);
// TRLC-LINKS: REQ-SND-692, REQ-SND-991
async function givesUp({ page }: Args, info: TestInfo): Promise<void> {
  test.setTimeout(120_000);
  await opens(page, info, { text: ENDLESS });
  await expect(page.getByText(/bad\.part\.json was not opened\..*takes too long/)).toBeVisible({ timeout: 60_000 });
  await expect(kept(page)).toHaveCount(0);
  // the page goes on
  await button(page, "Speaker").click();
  await button(page, "Hear it: Speaker").click();
  await expect(button(page, "Hear it as it was: Speaker")).toBeVisible({ timeout: 20_000 });
}
/** Each step makes two of the one before. */
const ENDLESS = "borrowed = f(30) with { f(0) = *(1.1); f(1) = *(1.2); f(n) = _ <: f(n - 1), f(n - 2) :> _; };\n";
test("the file of a part whose compile does not end is given up", givesUp);
// TRLC-LINKS: REQ-SND-991
async function showsItsWordsAsWords({ page }: Args, info: TestInfo): Promise<void> {
  const bad = '<img src=x onerror="window.harm=1">';
  const text = `// "${bad.replaceAll('"', "'")}": ${bad}\nborrowed = *(1);\n`;
  await opens(page, info, { title: bad, says: `${bad} it says.`, author: bad, license: bad, text });
  await expect(kept(page)).toContainText(bad);
  await button(page, `Hear it: ${bad}`).click();
  await expect(button(page, `Hear it as it was: ${bad}`)).toBeVisible({ timeout: 20_000 });
  await button(page, `Take it: ${bad}`).click();
  await expect(picture(page)).toContainText(`Taken: “${bad}”`);
  await expect(page.locator("img[src=x]")).toHaveCount(0);
  expect(await page.evaluate(() => "harm" in window)).toBe(false);
}
test("what a stranger's part says of itself stays text", showsItsWordsAsWords);
