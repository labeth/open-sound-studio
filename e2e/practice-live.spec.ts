// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Practice with a guitar on an audio input: sound that comes in through the browser in real time, from the tuning to
// the marks. How well it hears real guitars is measured by listen-proof/ on the same way.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { campfire, hush, invite, notes, play, said } from "./guitarist.ts";
import { type Args, open } from "./helpers.ts";
import { test } from "./trace.ts";

const LATE = 0.09; // seconds that this guitarist is behind each click, as a slow audio interface would be
const OPEN = [40, 45, 50, 55, 59, 64];
/** Opens a part with the input on, and plays along with the eight clicks. */
// TRLC-LINKS: REQ-SND-920
async function setUp({ page }: Args, song: RegExp): Promise<void> {
  await invite(page);
  await open(page, "practice");
  await page.getByRole("button", { name: song }).first().click();
  await page.getByRole("button", { name: "Listen to my guitar" }).click();
  await expect(page.getByText("Not measured yet")).toBeVisible();
  const clicks = Array.from({ length: 8 }, (_, i): [number, number] => [(4 + i) * 0.75 + LATE, 57]);
  await play(page, notes(10, ...clicks), "with the clicks");
  await page.getByRole("button", { name: "Play along with eight clicks" }).click();
  await expect(page.getByText(/\d+ ms from click to string/)).toBeVisible({ timeout: 20_000 });
  await hush(page);
}
// TRLC-LINKS: REQ-SND-918
async function tunesEachString({ page }: Args): Promise<void> {
  await invite(page);
  await open(page, "practice");
  await page.getByRole("button", { name: /Amazing Grace.*Chords/ }).click();
  await page.getByRole("button", { name: "Listen to my guitar" }).click();
  const off = [0, -0.2, 0, 0.25, 0, 0];
  const strings = OPEN.map((n, i): [number, number] => [0.3 + 1.2 * i, n + off[i]]);
  // Each string is stopped before the next one: added up they would be a chord.
  const x = strings.map(([, n]) => notes(1.2, [0.1, n]));
  const all = new Float32Array(x.reduce((sum, v) => sum + v.length, 0));
  x.forEach((v, i) => all.set(v, i * v.length));
  await play(page, all, "now");
  const rows = page.locator(".tuning li");
  await expect(rows.nth(5)).toContainText("In tune", { timeout: 20_000 });
  const said = ["In tune", "Too low", "In tune", "Too high", "In tune", "In tune"];
  for (const [i, words] of said.entries()) await expect(rows.nth(i)).toContainText(words);
}
const SCALE = [48, 50, 52, 53, 55, 57, 59, 60];
const BEAT = 0.75; // seconds
/** One string after the other, each stopped by the next: the scale up and down, with a wrong note, one that is left out
 *  and one that comes late. */
// TRLC-LINKS: REQ-SND-919
function scale(): Float32Array {
  const x = new Float32Array(24 * BEAT * 48_000);
  [...SCALE, ...SCALE.toReversed()].forEach((note, i) => {
    if (i === 6) return;
    const at = (4 + i) * BEAT + LATE + (i === 10 ? 0.13 : 0);
    x.set(notes(BEAT * 0.95, [0, note + (i === 3 ? 1 : 0)]), Math.round(at * 48_000));
  });
  return x;
}
/** Plays the scale once, up to the marks; whether all of it came in. A busy computer may lose a piece of the sound, which
 *  the page then says. */
// TRLC-LINKS: REQ-SND-919, REQ-SND-999
async function scaleComesWhole(page: Page, start: string): Promise<boolean> {
  await play(page, scale(), "with the clicks");
  await page.getByRole("button", { name: start }).click();
  await expect(page.getByText("Example")).toBeHidden();
  await expect(page.getByText("Listening")).toBeVisible();
  await expect(page.locator(".counts")).toBeVisible({ timeout: 40_000 });
  await hush(page);
  const lost = (await said(page)).filter((t) => t.m === "mark" && t.mark.lost).length;
  await expect(page.getByText(`Your sound had gaps at ${lost} of the marks`)).toHaveCount(lost ? 1 : 0);
  return !lost;
}
// TRLC-LINKS: REQ-SND-919, REQ-SND-920
async function marksWhatIsPlayed({ page }: Args): Promise<void> {
  await setUp({ page }, /C major/);
  await page.getByRole("slider", { name: "Tempo in percent" }).fill("100");
  const isWhole =
    (await scaleComesWhole(page, "Start")) ||
    (await scaleComesWhole(page, "Play again")) ||
    (await scaleComesWhole(page, "Play again"));
  expect(isWhole, "one run of three without a gap").toBe(true);
  const bars = page.getByRole("list", { name: "Bars of the song" }).locator("li[title]");
  const titles = await bars.evaluateAll((all) => all.map((b) => b.getAttribute("title")));
  expect(titles).toEqual(["Bar 1: Wrong", "Bar 2: Missed", "Bar 3: Late", "Bar 4: Right"]);
  const counts = await page.locator(".counts li").allInnerTexts();
  expect(counts.map((c) => c.replace(/\s+/g, " ").trim())).toEqual([
    "13 Right",
    "0 Early",
    "1 Late",
    "1 Wrong",
    "1 Missed",
    "0 Not sure",
  ]);
}
// TRLC-LINKS: REQ-SND-974, REQ-SND-975, REQ-SND-976
async function recordsOneRun({ page }: Args): Promise<void> {
  await setUp({ page }, /Campfire/);
  const offer = page.locator("section").filter({ hasText: "one run is recorded" });
  await expect(offer).toContainText("It holds no name, date or song title. Nothing is sent.");
  await play(page, campfire(55, LATE), "with the clicks");
  await offer.getByRole("button", { name: "Start and record" }).click();
  await expect(page.locator(".hearing")).toContainText("Recording");
  const mine = page.getByRole("region", { name: "Your recording" });
  await expect(mine).toBeVisible({ timeout: 60_000 });
  // One bar of clicks and four rounds of six strokes.
  await expect(mine.getByRole("heading")).toContainText(/2[2-5] seconds/);
  await expect(mine.locator(".beat")).toHaveCount(24);
  // The icon on the button is no drawing, and as small as on every button.
  expect((await mine.locator("button svg").boundingBox())!.width).toBeLessThan(24);
  const download = page.waitForEvent("download");
  await mine.getByRole("button", { name: "Save as a file" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("strumming-campfire.wav");
  const bytes = readFileSync(await file.path());
  expect(bytes.toString("latin1", 0, 4)).toBe("RIFF");
  const text = bytes.toString("latin1", bytes.indexOf("ICMT") + 8, bytes.indexOf("}\0") + 1);
  // A busy computer may lose some of the sound; the file says where.
  expect(JSON.parse(text).settings).toMatchObject({ pattern: "Campfire", bpm: expect.closeTo(55) });
  expect(JSON.parse(text).strokes).toHaveLength(24);
  await mine.getByRole("button", { name: "Throw away" }).click();
  await expect(mine).toBeHidden();
}
test("a run is recorded by its button, drawn, saved and thrown away", recordsOneRun);
test("each open string is named and said to be low, high or in tune", tunesEachString);
test("the marks are those of what was played, at the time of the clicks", marksWhatIsPlayed);
