// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A guitar that plays notes: a phrase of single notes, silence from the start, and the reason for it over the meter.
import { expect, type Page } from "@playwright/test";
import { type Args, add, expectSound, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

const why = (page: Page) => page.getByRole("status", { name: "Why it is quiet" });
const phrase = (page: Page) => page.getByRole("combobox", { name: "Source" });
const play = (page: Page) => page.getByRole("button", { name: "Play", exact: true }).click();
// TRLC-LINKS: REQ-SND-742
async function show(page: Page, part: string): Promise<void> {
  const parts = page.getByRole("group", { name: "Part" });
  await parts.getByRole("button", { name: new RegExp(`^${part}`) }).click();
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-791
async function oneStringAtATime({ page }: Args): Promise<void> {
  await rig(page, ["buzz"]);
  await expect(phrase(page)).toHaveValue("riff");
  await phrase(page).selectOption("chords");
  await add(page, "guitar to midi");
  await expect(phrase(page)).toHaveValue("lead");
  await expect(page.getByRole("button", { name: "Back to Guitar chords" })).toBeVisible();
  await page.getByRole("group", { name: "Notes play" }).getByRole("button", { name: "Drums" }).click();
  await show(page, "Drums");
  await add(page, "studio");
  await show(page, "Guitar");
  await play(page);
  await expectSound(page, true);
  await expect(why(page)).toBeEmpty();
  await phrase(page).selectOption("chords");
  await expect(why(page)).toContainText("I hear a chord; play one string at a time.");
  await why(page)
    .getByRole("button", { name: /^Use Guitar/ })
    .click();
  await expect(phrase(page)).toHaveValue("low");
  await expect(why(page)).toBeEmpty();
}
test("a sound that follows a string gets single notes, and a chord is told", oneStringAtATime);

// TRLC-LINKS: REQ-SND-791
async function nobodyPlaysTheNotes({ page }: Args): Promise<void> {
  await rig(page, ["guitar to midi"]);
  await expect(why(page)).toBeEmpty();
  await play(page);
  await expect(why(page)).toContainText("No part plays these notes.");
  await why(page).getByRole("button", { name: "Play them on Keys" }).click();
  await expect(page.getByRole("group", { name: "Notes play" }).getByRole("button", { name: "Keys" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(why(page)).toContainText("No part plays these notes: the keys part has no sound yet.");
  await why(page).getByRole("button", { name: "Go to Keys" }).click();
  await add(page, "drawbar");
  await show(page, "Guitar");
  await expect(why(page)).toBeEmpty();
  await expectSound(page, true);
}
test("notes that no part plays are told, with what helps", nobodyPlaysTheNotes);

// TRLC-LINKS: REQ-SND-718
async function enterOpensWhatWasMeant({ page }: Args): Promise<void> {
  await open(page);
  await page.getByRole("searchbox", { name: "Search sounds" }).fill("guitar to midi");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Selected sound" })).toContainText("Guitar to MIDI");
}
test("Enter in the search opens the sound of that name", enterOpensWhatWasMeant);

type Peaks = typeof globalThis & { peaks: { heard: number; played: number }[] };
// TRLC-LINKS: REQ-SND-719, REQ-SND-788
async function silentFromTheStart({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    const peaks: Peaks["peaks"] = [];
    Object.assign(globalThis, { peaks });
    const Node = AudioWorkletNode;
    globalThis.AudioWorkletNode = class extends Node {
      // TRLC-LINKS: REQ-SND-719, REQ-SND-788
      constructor(...a: ConstructorParameters<typeof Node>) {
        super(...a);
        this.port.addEventListener("message", ({ data }) => {
          if (data.m === "levels") peaks.push({ heard: Math.max(...data.outPeak), played: data.inPeak });
        });
      }
    };
  });
  await rig(page, ["guitar to midi"]);
  await play(page);
  const peaks = () => page.evaluate(() => (globalThis as Peaks).peaks);
  await expect.poll(async () => (await peaks()).filter((p) => p.played > 0.01).length).toBeGreaterThan(20);
  expect((await peaks()).filter((p) => p.heard > 0)).toEqual([]);
}
test("a guitar that only sends notes is silent from the first press of Play", silentFromTheStart);
