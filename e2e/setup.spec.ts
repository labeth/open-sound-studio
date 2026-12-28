// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The settings of a preset beside its chain: name, tempo, the parts, each sound, and its file.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, BOOST, importFile, open, rig, takeTheReady } from "./helpers.ts";
import { test } from "./trace.ts";

/** Saves the open preset as a file and reads it: what the unit would get. */
// TRLC-LINKS: REQ-SND-743
async function saved(page: Page): Promise<{ text: string; preset: Record<string, unknown> }> {
  await page.getByRole("button", { name: "More for this preset" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Save as a file" }).click();
  const text = readFileSync(await (await download).path(), "utf8");
  return { text, preset: JSON.parse(text) };
}
// TRLC-LINKS: REQ-SND-742
async function set(field: Locator, value: number): Promise<void> {
  await field.fill(String(value));
  await field.press("Tab");
}
// TRLC-LINKS: REQ-SND-742
function part(page: Page, name: string): Locator {
  return page.getByRole("group", { name: "Part" }).getByRole("button", { name: new RegExp(`^${name}`) });
}

// TRLC-LINKS: REQ-SND-742, REQ-SND-743
async function partsAreSet({ page }: Args): Promise<void> {
  await rig(page, []);
  await page.getByRole("textbox", { name: "Preset name" }).fill("Late show");
  await set(page.locator(".rig").getByRole("spinbutton", { name: "Tempo" }), 96);
  await page.getByRole("group", { name: "Notes play" }).getByRole("button", { name: "Drums" }).click();
  await page.getByRole("combobox", { name: "MIDI out" }).selectOption("Channel 5");
  await part(page, "Keys").click();
  await set(page.getByRole("spinbutton", { name: "Octave" }), -1);
  await set(page.getByRole("spinbutton", { name: "Pitch bend" }), 7);
  await page.getByRole("button", { name: "Fixed" }).click();
  await set(page.getByRole("spinbutton", { name: "Velocity" }), 64);
  await part(page, "Drums").click();
  await set(page.getByRole("spinbutton", { name: "Swing" }), 40);
  await set(page.getByRole("spinbutton", { name: "Steps" }), 12);
  expect((await saved(page)).preset).toMatchObject({
    name: "Late show",
    tempo: 96,
    midi_source: { plays: "drums", channel: 5 },
    parts: { keys: { octave: -1, bend: 7, velocity: 64 }, drums: { swing: 40, patterns: [{ steps: 12 }] } },
  });
}
test("the settings of the parts are those of the preset's file", partsAreSet);

// TRLC-LINKS: REQ-SND-742, REQ-SND-743
async function eachChoiceIsWhatItSays({ page }: Args): Promise<void> {
  await rig(page, []);
  const plays = page.getByRole("group", { name: "Notes play" });
  for (const [name, value] of Object.entries({ Keys: "keys", Drums: "drums", Nothing: null })) {
    await plays.getByRole("button", { name }).click();
    expect((await saved(page)).preset, name).toMatchObject({ midi_source: { plays: value } });
  }
  await part(page, "Keys").click();
  const touch = page.getByRole("group", { name: "Touch" });
  for (const [name, velocity] of Object.entries({ Soft: "soft", Hard: "hard", Fixed: 100, Even: "linear" })) {
    await touch.getByRole("button", { name }).click();
    expect((await saved(page)).preset, name).toMatchObject({ parts: { keys: { velocity } } });
  }
}
test("each choice for the notes and the touch reaches the file as it is named", eachChoiceIsWhatItSays);

/** The player's own presets in the list, without the way to the ready ones. */
// TRLC-LINKS: REQ-SND-743
function presetsOf(page: Page): Locator {
  const all = page.getByRole("complementary", { name: "Presets" }).getByRole("listitem");
  return all.filter({ hasNotText: "Ready presets" });
}
// TRLC-LINKS: REQ-SND-742, REQ-SND-743
async function fileComesBack({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  const names = await page.locator(".blk .face b").allTextContents();
  const { text } = await saved(page);
  const list = presetsOf(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import a preset file" }).click();
  await (await chooser).setFiles({ name: "p.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(list).toHaveCount(2);
  await expect(page.locator(".blk .face b")).toHaveText(names);
}
test("a preset comes back from its file", fileComesBack);

// TRLC-LINKS: REQ-SND-722, REQ-SND-743
async function copiedAndDeleted({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const list = presetsOf(page);
  const more = page.getByRole("button", { name: "More for this preset" });
  await more.click();
  await page.getByRole("menuitem", { name: "Copy" }).click();
  await expect(list).toHaveCount(2);
  await expect(page.locator(".blk")).toHaveCount(1);
  await more.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(list).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: / }).click();
  await expect(list).toHaveCount(2);
}
test("a preset is copied and deleted, and comes back", copiedAndDeleted);

// TRLC-LINKS: REQ-SND-719, REQ-SND-742, REQ-SND-744
async function settingsOfASound({ page }: Args): Promise<void> {
  await rig(page, ["tape echo"]);
  await page.locator(".blk .face").click();
  const plate = page.locator(".plate");
  const knob = plate.getByRole("slider").first();
  const values = () => plate.getByRole("slider").evaluateAll((l) => l.map((e) => e.ariaValueNow));
  const before = await values();
  await plate.getByRole("combobox", { name: "Settings" }).selectOption({ index: 1 });
  await expect.poll(values).not.toEqual(before);
  const snapshots = page.getByRole("group", { name: "Snapshots" }).getByRole("button");
  await snapshots.nth(1).click();
  await knob.press("Home");
  const least = await knob.getAttribute("aria-valuenow");
  await plate.getByRole("button", { name: "More for this sound" }).click();
  await page.getByRole("menuitem", { name: "Use these settings in all snapshots" }).click();
  await snapshots.nth(0).click();
  await expect(knob).toHaveAttribute("aria-valuenow", least!);
  await plate.getByRole("button", { name: "More for this sound" }).click();
  await page.getByRole("menuitem", { name: "Remove from preset" }).click();
  await expect(page.locator(".blk")).toHaveCount(0);
}
test("a sound takes ready-made settings, for one snapshot or for all", settingsOfASound);

// TRLC-LINKS: REQ-SND-742, REQ-SND-755
async function missingSound({ page }: Args): Promise<void> {
  await open(page);
  const block = { module: "org.gone", version: "1.0.0", on: true, params: {} };
  const buffer = Buffer.from(JSON.stringify({ v: 1, name: "Old", parts: { guitar: { blocks: [block] } } }));
  await importFile(page, { name: "old.json", mimeType: "application/json", buffer });
  await expect(page.getByRole("textbox", { name: "Preset name" })).toHaveValue("Old");
  await page.locator(".blk .face").click();
  await expect(page.getByText("The preset asks for org.gone, version 1.0.0.")).toBeVisible();
  await page.getByRole("button", { name: "Remove from preset" }).click();
  await expect(page.locator(".blk")).toHaveCount(0);
}
test("a sound that is not here is named and can be taken out", missingSound);

// TRLC-LINKS: REQ-SND-742
async function pickerIsNarrowed({ page }: Args): Promise<void> {
  await rig(page, []);
  await page.getByRole("button", { name: /^Add a sound at place/ }).click();
  const picker = page.getByRole("dialog", { name: "Add a sound" });
  const rows = picker.locator(".picklist li");
  const all = await rows.count();
  await picker.getByRole("button", { name: "Delay", exact: true }).click();
  expect(await rows.count()).toBeLessThan(all);
  await expect(rows.first()).toHaveAttribute("data-cls", "delay");
  await picker.getByRole("button", { name: "Delay", exact: true }).click();
  await expect(rows).toHaveCount(all);
  await picker.getByRole("searchbox").fill("no such sound");
  await expect(picker).toContainText("No sound matches.");
  await picker.getByRole("searchbox").fill("tape echo");
  await picker.getByRole("searchbox").press("Enter");
  await expect(page.locator(".blk .face b")).toHaveText(/tape echo/i);
}
test("the sounds to add are narrowed by kind and words, and Enter takes the first", pickerIsNarrowed);

// TRLC-LINKS: REQ-SND-731, REQ-SND-748
async function missingOnTheUnit({ page }: Args): Promise<void> {
  await open(page);
  await importFile(page, BOOST);
  await rig(page, ["plain gain"]);
  await expect(page.getByText("Clean Boost is not on the unit yet")).toBeVisible();
  await page.getByRole("button", { name: "Add it" }).click();
  await takeTheReady(page);
  await expect(page.getByText("Clean Boost is not on the unit yet")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Store on unit" })).toBeEnabled();
}
test("a sound of the preset that the unit lacks is added from there", missingOnTheUnit);

/** The library as it is without unit files, and a builder that never comes. */
// TRLC-LINKS: REQ-SND-640
async function buildsForEver(page: Page): Promise<void> {
  await page.route("**/library/index.json", async (r) => {
    const index = await (await r.fetch()).json();
    for (const s of index.sounds) s.ohx = null;
    await r.fulfill({ json: index });
  });
  await page.route("**/unit/builder.wasm", () => {});
}
// TRLC-LINKS: REQ-SND-640, REQ-SND-730
async function buildIsSeenInThePreset({ page }: Args): Promise<void> {
  await page.clock.install();
  await buildsForEver(page);
  await rig(page, ["tape echo"]);
  const add = page.getByRole("button", { name: "Add it" });
  await add.click();
  const note = page.locator(".note", { hasText: /^Adding .*Tape Echo/i });
  await expect(note).toContainText(/(Building|Loading the builder), \d+ s/);
  await expect(add).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.runFor(25_000);
  await expect(note).toContainText("A long program may take a few minutes.");
  const cancel = note.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(add).toBeVisible();
}
test("a sound that is built for the preset is seen there, and can be stopped", buildIsSeenInThePreset);

// TRLC-LINKS: REQ-SND-722, REQ-SND-743, REQ-SND-745
async function otherJobsOfSwitches({ page }: Args): Promise<void> {
  await rig(page, ["pitch pedal"]);
  const job = async (n: number, choose: { label: string } | { index: number }, group?: string) => {
    await page.getByRole("button", { name: new RegExp(`^Footswitch ${n}: `) }).click();
    const list = page.getByRole("combobox", { name: `Job of footswitch ${n}` });
    if (group) await list.selectOption(await list.locator(`optgroup[label="${group}"] option`).first().innerText());
    else await list.selectOption(choose);
    await page.getByRole("button", { name: "Back to the pedals" }).click();
    await expect(list).toHaveCount(0);
  };
  await job(1, { index: 0 }, "While it is held");
  await job(2, { label: "Tap tempo" });
  await job(3, { label: "Snapshot 4" });
  await page.getByRole("button", { name: "Press footswitch 3, Snapshot 4" }).click();
  const { footswitches, snapshot } = (await saved(page)).preset as { footswitches: { do: string }[]; snapshot: number };
  expect(snapshot).toBe(3);
  expect(footswitches.slice(0, 3)).toMatchObject([{ do: "hold" }, { do: "tap" }, { do: "snapshot" }]);
}
test("a footswitch holds a button, taps the tempo or calls a snapshot up", otherJobsOfSwitches);

// TRLC-LINKS: REQ-SND-689
async function missingSoundsAreCounted({ page }: Args): Promise<void> {
  await buildsForEver(page);
  await rig(page, ["tape echo", "spring tank"]);
  await page.getByRole("button", { name: "Add them" }).click();
  await expect(page.locator(".note", { hasText: "Adding" })).toContainText("(1 of 2)");
}
test("the missing sounds are counted while they are added", missingSoundsAreCounted);
