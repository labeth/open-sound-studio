// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The practice page from the list of songs to the advice of the coach, and what is said when nobody plays.

import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type Args, open } from "./helpers.ts";

const PHONE = { width: 390, height: 844 };

// TRLC-LINKS: REQ-SND-753
async function noFaults(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`))).toEqual([]);
}
// TRLC-LINKS: REQ-SND-901
async function choose(page: Page, song: RegExp): Promise<void> {
  await open(page, "practice");
  await page.getByRole("button", { name: song }).first().click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
}
/** Where the layer that moves is now, from its left edge or its top. */
// TRLC-LINKS: REQ-SND-902
function place(page: Page, layer: string): Promise<number> {
  return page.locator(layer).evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.x + r.y;
  });
}

// TRLC-LINKS: REQ-SND-901, REQ-SND-902, REQ-SND-904, REQ-SND-906, REQ-SND-908
async function aSongWithChords({ page }: Args): Promise<void> {
  await choose(page, /Amazing Grace.*Chords/);
  await noFaults(page);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Example: nobody is playing, the marks are made up")).toBeVisible();
  await expect(page.locator(".shape.now .name")).toHaveText("G");
  await expect(page.locator(".shape.next .name")).toHaveText("C");
  const before = await place(page, ".tab .layer");
  await expect.poll(() => place(page, ".tab .layer")).toBeLessThan(before - 20);
  // The chord of C comes with a string that does not ring; the first time that is a doubt and no fault.
  await expect(page.locator(".feedback")).toContainText("C, not sure about the high E string", { timeout: 30_000 });
  await noFaults(page);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("list", { name: "Bars of the song" })).toBeVisible();
  await expect(page.getByText("This is an example. Nobody played")).toBeVisible();
  await expect(page.locator(".coach h3")).not.toBeEmpty();
  await noFaults(page);
  await page.getByRole("button", { name: "Practise this" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
}
// TRLC-LINKS: REQ-SND-902, REQ-SND-904
async function aSongOnTheKeyboard({ page }: Args): Promise<void> {
  await open(page, "practice");
  await page.getByRole("button", { name: "Keyboard", exact: true }).first().click();
  await page.getByRole("button", { name: /Ode to Joy.*Both hands/ }).click();
  await page.getByRole("button", { name: "Start" }).click();
  const before = await place(page, ".fall .layer");
  await expect.poll(() => place(page, ".fall .layer")).toBeGreaterThan(before + 20);
  await expect(page.locator(".feedback")).toContainText(/Right|Late|Early/, { timeout: 30_000 });
  await noFaults(page);
}
// TRLC-LINKS: REQ-SND-902
async function leftHanded({ page }: Args): Promise<void> {
  await choose(page, /Amazing Grace.*Chords/);
  const lines = async () => {
    await page.getByRole("button", { name: "Start" }).click();
    const x = await page.locator(".shape.now .fingertip").first().boundingBox();
    const box = await page.locator(".shape.now .chorddia").boundingBox();
    await page.getByRole("button", { name: "Change" }).click();
    return x!.x - box!.x < box!.width / 2;
  };
  expect(await lines()).toBe(true);
  await page.getByRole("button", { name: "Left-handed" }).click();
  expect(await lines()).toBe(false);
}
// TRLC-LINKS: REQ-SND-909
async function nothingIsHeard({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    const asked: string[] = [];
    Object.assign(globalThis, { asked });
    MediaDevices.prototype.getUserMedia = () => {
      asked.push("microphone");
      return Promise.reject(new Error("not here"));
    };
    AudioScheduledSourceNode.prototype.start = () => void asked.push("sound");
  });
  await choose(page, /Ode to Joy.*Tune/);
  await expect(page.getByText("It never plays your guitar back")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.locator(".feedback")).toContainText(/Right|Late|Early/, { timeout: 30_000 });
  expect(await page.evaluate(() => (globalThis as unknown as { asked: string[] }).asked)).toEqual([]);
}
// TRLC-LINKS: REQ-SND-902
async function movesOnceABeat({ page }: Args): Promise<void> {
  await choose(page, /Amazing Grace.*Chords/);
  await page.getByRole("button", { name: "Start" }).click();
  const places = await page.locator(".tab .layer").evaluate(async (e: HTMLElement) => {
    const seen = new Set<string>();
    const end = performance.now() + 2500;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      seen.add(e.style.transform);
    }
    return seen.size;
  });
  // A handful of places in 2.5 s, not one for each picture.
  expect(places).toBeGreaterThan(1);
  expect(places).toBeLessThan(8);
}
// TRLC-LINKS: REQ-SND-901
async function fitsOnAPhone({ page }: Args): Promise<void> {
  await choose(page, /Amazing Grace.*Chords/);
  const wider = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await wider()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.locator(".transport .points")).toBeVisible({ timeout: 20_000 }); // the last to come into the bar
  for (const name of ["Pause", "Change", "Finish", "Back to the songs"])
    await expect(page.getByRole("button", { name }), name).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Example")).toBeInViewport();
  expect(await wider()).toBeLessThanOrEqual(0);
  await noFaults(page);
}

const SONG = readFileSync(new URL("../test/files/two_bars.json", import.meta.url));
/** A MIDI keyboard that the test plays: `globalThis.keyboard` is its input. */
// TRLC-LINKS: REQ-SND-905
async function withAKeyboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const keyboard = { name: "Test keys" };
    const access = { inputs: new Map([["1", keyboard]]) };
    Object.assign(globalThis, { keyboard, access });
    Object.assign(navigator, { requestMIDIAccess: async () => access });
  });
}
/** Presses the keys of the file, each at its beat after the one bar of count-in. */
// TRLC-LINKS: REQ-SND-905
function playTwoBars(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const { keyboard } = globalThis as unknown as {
      keyboard: { onmidimessage(m: { data: Uint8Array; timeStamp: number }): void };
    };
    const beat = 60_000 / 240 / 0.8; // the page begins at 80 %
    const start = performance.now();
    document.querySelector<HTMLElement>(".go .btn")!.click();
    for (const [at, pitch] of [
      [4, 60],
      [6, 64],
      [8, 67],
    ]) {
      const timeStamp = start + at * beat;
      await new Promise((ok) => setTimeout(ok, timeStamp - performance.now()));
      keyboard.onmidimessage({ data: Uint8Array.of(0x90, pitch, 90), timeStamp });
    }
  });
}
// TRLC-LINKS: REQ-SND-653, REQ-SND-654, REQ-SND-905
async function anOwnSongOnAKeyboard({ page }: Args): Promise<void> {
  await withAKeyboard(page);
  await open(page, "practice");
  await page.getByRole("button", { name: "Keyboard", exact: true }).first().click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open a song file" }).click();
  await (await chooser).setFiles({ name: "two.json", mimeType: "application/json", buffer: SONG });
  await page
    .getByRole("region", { name: "Your songs" })
    .getByRole("button", { name: /^Two Bars/ })
    .click();
  await page.getByRole("button", { name: "Read my MIDI keyboard" }).click();
  await expect(page.getByText("Test keys")).toBeVisible();
  await expect(page.getByText("C4 to G4")).toBeVisible();
  await noFaults(page);
  await playTwoBars(page);
  await expect(page.getByText("Reading your keyboard")).toBeVisible();
  await expect(page.locator(".total > b")).toHaveText("100");
  await page.reload();
  const row = page.getByRole("region", { name: "Your songs" }).getByRole("button", { name: /^Two Bars/ });
  await expect(row).toContainText("100 points last time, 100 at best");
  await expect(page.getByRole("complementary", { name: "Today" })).not.toContainText("Two Bars");
}
test("a song from a file on a MIDI keyboard, and its points after a reload", anOwnSongOnAKeyboard);
// TRLC-LINKS: REQ-SND-908
async function theKeyboardIsTakenAway({ page }: Args): Promise<void> {
  await withAKeyboard(page);
  await open(page, "practice");
  await page.getByRole("button", { name: "Keyboard", exact: true }).first().click();
  await page.getByRole("button", { name: /Ode to Joy.*Both hands/ }).click();
  await page.getByRole("button", { name: "Read my MIDI keyboard" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Reading your keyboard")).toBeVisible();
  await page.evaluate(() => {
    const { access } = globalThis as unknown as { access: { inputs: Map<string, unknown>; onstatechange(): void } };
    access.inputs.clear();
    access.onstatechange();
  });
  await expect(page.getByText("The MIDI keyboard was taken away.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await expect(page.getByText("No MIDI keyboard is connected.")).toBeVisible();
}
test("a run ends when its keyboard is taken away", theKeyboardIsTakenAway);
test("a song with chords: ready, playing, the result, and what to practise", aSongWithChords);
test("a song on the keyboard", aSongOnTheKeyboard);
test("the shapes are mirrored for the left hand", leftHanded);
test("an example asks for no microphone and makes no sound", nothingIsHeard);
test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("the notes move once a beat", movesOnceABeat);
});
test.describe("on a phone", () => {
  test.use({ viewport: PHONE, colorScheme: "light" });
  test("everything fits", fitsOnAPhone);
});
