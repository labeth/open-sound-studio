// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Library sounds written in C, heard in the page: the piano, and a cabinet and an amplifier with the player's own file.
import { expect, type Page } from "@playwright/test";
import { fileOf } from "./files.ts";
import { type Args, add, expectSound, find, importOwn, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-713, REQ-SND-783
async function pianoByKey({ page }: Args): Promise<void> {
  await open(page);
  await (await find(page, "Grand Piano")).locator(".who").click();
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
  await expect(page.getByRole("region", { name: "Keyboard" })).toBeVisible();
  await page.keyboard.down("d");
  await expectSound(page, true);
  await page.keyboard.up("d");
  await expect(page.getByRole("contentinfo")).toContainText("Grand Piano");
}
test("the piano is played by the keys of the computer", pianoByKey);

/** The numbers of each file that the engine is given, by a chain of one sound; null without one. */
// TRLC-LINKS: REQ-SND-783
async function withResponses(page: Page): Promise<() => Promise<(number | null)[]>> {
  await page.addInitScript(() => {
    const given: (number | null)[] = [];
    Object.assign(globalThis, { given });
    const post = MessagePort.prototype.postMessage as (m: unknown, ...more: unknown[]) => void;
    MessagePort.prototype.postMessage = function (m: unknown, ...more: unknown[]) {
      const [first] = (m as { mods?: { item?: { data: Float32Array } }[] }).mods ?? [];
      if (first) given.push(first.item?.data.length ?? null);
      post.call(this, m, ...more);
    };
  });
  return () => page.evaluate(() => (globalThis as typeof globalThis & { given: (number | null)[] }).given);
}
// TRLC-LINKS: REQ-SND-783
async function ownResponse({ page }: Args): Promise<void> {
  const given = await withResponses(page);
  await importOwn(page, [await fileOf("Room.wav")]);
  await expect(page.getByRole("row", { name: /^Room/ })).toBeVisible();
  await rig(page, ["your cabinet"]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  expect((await given()).at(-1)).toBeNull();
  await page.getByRole("combobox", { name: "Response" }).selectOption({ index: 1 });
  await expect.poll(async () => (await given()).at(-1)).toBeGreaterThan(400);
  await expectSound(page, true);
  // Without the file the sound is left out, and the page says why.
  await page.goto("./#/unit");
  await page.getByRole("button", { name: "Impulse responses and models" }).click();
  await page.getByRole("button", { name: "Delete Room", exact: true }).click();
  await page.goto("./#/presets");
  await expect(
    page.getByText("The file that it plays is not in this browser. Import it to hear the sound."),
  ).toBeVisible();
}
test("a cabinet plays the response that the player chose", ownResponse);

// TRLC-LINKS: REQ-SND-787
async function ownAmplifier({ page }: Args): Promise<void> {
  const given = await withResponses(page);
  await importOwn(page, [await fileOf("Nano.nam")]);
  await expect(page.getByRole("row", { name: /^Nano/ })).toBeVisible();
  await rig(page, ["your own neural capture"]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  expect((await given()).at(-1)).toBeNull();
  await page.getByRole("combobox", { name: "Model" }).selectOption({ index: 1 });
  await expect.poll(async () => (await given()).at(-1)).toBeGreaterThan(800);
  await expectSound(page, true);
}
test("an amplifier plays the model that the player chose", ownAmplifier);
// TRLC-LINKS: REQ-SND-728, REQ-SND-787
async function modelFromTheSound({ page }: Args): Promise<void> {
  const given = await withResponses(page);
  await rig(page, ["your own neural capture"]);
  await expect(page.getByText("A model is a file that ends in .nam.")).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load a model" }).click();
  await (await chooser).setFiles(await fileOf("Nano.nam"));
  await expect(page.getByRole("combobox", { name: "Model" }).locator("option:checked")).toHaveText(/^Nano/);
  await expect(page.getByText("A model is a file that ends in .nam.")).toBeHidden();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  expect((await given()).at(-1)).toBeGreaterThan(800);
}
test("the amplifier says what a model is, and plays the one that is loaded there", modelFromTheSound);

// TRLC-LINKS: REQ-SND-788
async function guitarPlaysTheKeys({ page }: Args): Promise<void> {
  const show = (part: string) =>
    page.getByRole("group", { name: "Part" }).getByRole("button", { name: new RegExp(`^${part}`) });
  await rig(page, ["guitar to midi"]);
  await page.getByRole("group", { name: "Notes play" }).getByRole("button", { name: "Keys" }).click();
  await expect(page.getByText("The keys part has no sound yet. Add one there to hear the notes.")).toBeVisible();
  await show("Keys").click();
  await add(page, "drawbar");
  await show("Guitar").click();
  await expect(page.getByText("Guitar to MIDI is not finished")).toBeVisible();
  // The guitar itself is muted, so what is heard is the organ.
  await page.getByRole("button", { name: "Mute" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.getByRole("group", { name: "Notes play" }).getByRole("button", { name: "Nothing" }).click();
  await expectSound(page, false);
}
test("a guitar plays the sound of the keys part", guitarPlaysTheKeys);
// TRLC-LINKS: REQ-SND-788
async function guitarPlaysTheDrums({ page }: Args): Promise<void> {
  await rig(page, ["guitar to midi"]);
  const play = page.getByRole("group", { name: "Notes play" });
  await play.getByRole("button", { name: "Drums" }).click();
  await page
    .getByRole("group", { name: "Part" })
    .getByRole("button", { name: /^Drums/ })
    .click();
  await add(page, "studio");
  await page
    .getByRole("group", { name: "Part" })
    .getByRole("button", { name: /^Guitar/ })
    .click();
  await page.getByRole("button", { name: "Mute" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("a guitar plays the drums", guitarPlaysTheDrums);
