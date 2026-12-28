// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { readModule, type SoundClass, writeModule } from "../src/lib/ohx.ts";
import { type Args, add, BOOST, beginKind, expectSound, importFile, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

// TRLC-LINKS: REQ-SND-722, REQ-SND-742
async function chainIsUndone({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator(".blk")).toHaveCount(1);
  await page.getByRole("button", { name: /^Redo/ }).click();
  await expect(page.locator(".blk")).toHaveCount(2);
}
test("a chain is built, and each step is undone and done again", chainIsUndone);

// TRLC-LINKS: REQ-SND-742, REQ-SND-753
async function movedWithTheKeyboard({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  const names = page.locator(".blk .face b");
  const before = await names.allTextContents();
  await page.locator(".blk .face").first().press("Alt+ArrowRight");
  await expect(names).toHaveText(before.toReversed());
}
test("a sound is moved with the keyboard", movedWithTheKeyboard);

// TRLC-LINKS: REQ-SND-749
async function chainPlays({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("a preset plays its chain", chainPlays);

// TRLC-LINKS: REQ-SND-721, REQ-SND-748
async function presetStays({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  await page.getByRole("textbox", { name: "Preset name" }).fill("Late show");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Late show" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Late show" }).click();
  await expect(page.locator(".blk")).toHaveCount(1);
}
test("a preset is there after a reload", presetStays);

// TRLC-LINKS: REQ-SND-674
async function presetIsHeardAfterReload({ page }: Args): Promise<void> {
  await rig(page, ["overdrive", "tape echo"]);
  const programs: string[] = [];
  page.on("response", (r) => r.url().includes("/library/s/") && programs.push(r.url()));
  await page.route("**/library/index.json", async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.continue();
  });
  await page.reload();
  await expect.poll(() => programs.length).toBeGreaterThanOrEqual(2);
  await expect(page.locator(".blk")).toHaveCount(2);
  await expect(page.getByText("Not heard here")).toHaveCount(0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("a preset is heard after a reload, although the library comes late", presetIsHeardAfterReload);

// TRLC-LINKS: REQ-SND-744
async function snapshotSwitchesSounds({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const sound = page.locator(".blk").getByRole("switch");
  const snapshots = page.getByRole("group", { name: "Snapshots" }).getByRole("button");
  await snapshots.nth(1).click();
  await expect(snapshots.nth(1)).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).not.toBeChecked();
  await snapshots.nth(0).click();
  await expect(sound).toBeChecked();
}
test("a snapshot has its own switches", snapshotSwitchesSounds);

// TRLC-LINKS: REQ-SND-745
async function footswitchDoesItsJob({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const sound = page.locator(".blk").getByRole("switch");
  await page.getByRole("button", { name: /^Footswitch 3: / }).click();
  const job = page.getByLabel("Job of footswitch 3");
  const name = await page.locator(".blk .face b").innerText();
  await job.selectOption({ label: name });
  await expect(page.getByRole("button", { name: `Footswitch 3: ${name}. Change` })).toBeVisible();
  await page.getByRole("button", { name: `Press footswitch 3, ${name}` }).click();
  await expect(sound).not.toBeChecked();
}
test("a footswitch gets a job and does it", footswitchDoesItsJob);

// TRLC-LINKS: REQ-SND-749
async function switchedOffIsNotHeard({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  await page
    .getByRole("tab", { name: /^Keys/ })
    .or(page.getByRole("radio", { name: /^Keys/ }))
    .or(page.getByRole("button", { name: /^Keys/ }))
    .first()
    .click();
  await page.getByRole("button", { name: /^Add a sound at place/ }).click();
  await page.getByRole("dialog").getByRole("searchbox").fill("synth");
  await page.getByRole("dialog").locator("li .take").first().click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.locator(".blk").getByRole("switch").click();
  await expectSound(page, false);
}
test("an instrument that is switched off is not heard", switchedOffIsNotHeard);

// TRLC-LINKS: REQ-SND-771
async function stereoBeforeAnAmp({ page }: Args): Promise<void> {
  await rig(page, ["chorus", "neural amp"]);
  const names = page.locator(".blk .face b");
  const [chorus, amp] = await names.allTextContents();
  await expect(page.getByText(`${amp} mixes stereo to mono`)).toBeVisible();
  await expect(page.locator(".blk").last()).toContainText("mono");
  await page.getByRole("button", { name: `Move ${chorus} after it` }).click();
  await expect(names).toHaveText([amp, chorus]);
  await expect(page.getByText("mixes stereo to mono")).toHaveCount(0);
}
test("a stereo effect in front of a neural amp is moved after it", stereoBeforeAnAmp);

// TRLC-LINKS: REQ-SND-742
async function droppedOnAnother({ page }: Args): Promise<void> {
  await rig(page, ["chorus", "overdrive"]);
  const blocks = page.locator(".blk");
  const names = page.locator(".blk .face b");
  const [first, second] = await names.allTextContents();
  await blocks.first().dragTo(blocks.last(), { targetPosition: { x: 90, y: 50 } });
  await expect(names).toHaveText([second, first]);
  await blocks.last().dragTo(blocks.first(), { targetPosition: { x: 10, y: 50 } });
  await expect(names).toHaveText([first, second]);
}
test("a sound that is dropped on another goes to the side where it is dropped", droppedOnAnother);

// TRLC-LINKS: REQ-SND-771, REQ-SND-773
async function driveBehindAChorus({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const drive = page.locator(".blk", { hasText: await page.locator(".blk .face b").innerText() });
  const input = page.getByRole("group", { name: "Input", exact: true });
  await drive.locator(".face").click();
  await expect(input).toHaveCount(0);
  await page.getByRole("button", { name: "Add a sound at place 1" }).click();
  await page.getByRole("dialog").getByRole("searchbox").fill("chorus");
  await page.getByRole("dialog").locator("li .take").first().click();
  await drive.locator(".face").click();
  await expect(drive).toContainText("mono");
  await expect(input.getByRole("button", { name: "Mono" })).toHaveAttribute("aria-pressed", "true");
  await input.getByRole("button", { name: "Stereo (runs twice)" }).click();
  await expect(input.getByRole("button", { name: "Stereo (runs twice)" })).toHaveAttribute("aria-pressed", "true");
  await expect(drive).not.toContainText("mono");
  await page.keyboard.press("Control+z");
  await expect(drive).toContainText("mono");
}
test("a drive behind a chorus is mono until the player chooses stereo", driveBehindAChorus);

/** Takes in the small sound with another name, kind and measured time. */
// TRLC-LINKS: REQ-SND-724, REQ-SND-733
async function costly(page: Page, name: string, [cls, cycles]: [SoundClass, number]): Promise<void> {
  const m = await readModule(new Uint8Array(readFileSync(cls === "modulation" ? "test/files/wide.ohx" : BOOST)));
  const header = { ...m.header, cls, cycles, cyclesBound: cycles };
  const file = await writeModule({ ...m, header, meta: { ...m.meta, name, module: `org.test.${name}` } }, null);
  await importFile(page, { name: `${name}.ohx`, mimeType: "", buffer: Buffer.from(file) });
  await expect(page.getByRole("heading", { name })).toBeVisible();
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-774
async function waysOutOfTooMuch({ page }: Args): Promise<void> {
  await open(page);
  await costly(page, "Swirl", ["modulation", 1_000]);
  await costly(page, "Barking", ["drive", 80_000]);
  await costly(page, "Boxy", ["cab", 80_000]);
  await costly(page, "Tilting", ["eq", 140_000]);
  await rig(page, ["Swirl", "Barking"]);
  await page.locator(".blk .face", { hasText: "Barking" }).click();
  await page.getByRole("button", { name: "Stereo (runs twice)" }).click();
  await add(page, "Boxy");
  await add(page, "Tilting");
  await expect(page.getByText(/^Too much processor time \(\d+%\)\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Move Swirl behind Tilting" })).toHaveCount(0);
  await page.getByRole("button", { name: "Set Barking's input to Mono" }).click();
  await expect(page.getByText(/^Too much processor time/)).toHaveCount(0);
  await page.locator(".blk .face", { hasText: "Barking" }).press("Alt+ArrowLeft");
  await page.getByRole("button", { name: "Move Swirl behind Tilting" }).click();
  await expect(page.locator(".blk .face b")).toHaveText(["Barking", "Boxy", "Tilting", "Swirl"]);
  await expect(page.getByText(/^Too much processor time/)).toHaveCount(0);
}
test("a preset that is too large offers a mono input, then a move", waysOutOfTooMuch);

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // TRLC-LINKS: REQ-SND-682
  async function theChainIsChangedByTouch({ page }: Args): Promise<void> {
    await rig(page, ["Overdrive", "Ambience"]);
    const chain = page.locator(".blk b");
    const [first, second] = await chain.allInnerTexts();
    const choose = async (what: string) => {
      await page.getByRole("button", { name: "More for this sound" }).tap();
      await page.getByRole("menuitem", { name: what }).tap();
    };
    await choose("Move to the left");
    await expect(chain).toHaveText([second, first]);
    await choose("Move to the right");
    await expect(chain).toHaveText([first, second]);
    await choose("Replace with another sound");
    const picker = page.getByRole("dialog", { name: "Replace the sound" });
    await picker.getByRole("searchbox").fill("Plate");
    await picker.locator("li .take").first().tap();
    await expect(chain).toHaveText([first, /Plate/]);
  }
  test("a sound of the chain is moved and replaced by touch", theChainIsChangedByTouch);
});

// TRLC-LINKS: REQ-SND-696
async function thePlayerComesBack({ page }: Args): Promise<void> {
  const held = page.locator(".what b");
  await open(page, "create");
  await beginKind(page, "Drive");
  await expect(held).toHaveText("New Drive");
  await page.getByRole("link", { name: "Presets" }).click();
  for (const name of ["Edge of Breakup", "Tight Riff"]) {
    await page.getByRole("button", { name: "Ready presets" }).click();
    await page.getByRole("button", { name: `Open ${name}` }).click();
    await expect(held).toHaveText(`${name}, guitar`);
  }
  const back = async (where: string, what: string) => {
    if (where) await page.goto(`./#/${where}`);
    await page.reload();
    await expect(page.locator(".ghost")).toHaveCount(0);
    await expect(held).toHaveText(what);
    await page.waitForTimeout(1500); // the text of the sound that is open in Create is compiled meanwhile
    await expect(held).toHaveText(what);
  };
  await back("", "Tight Riff, guitar");
  await back("unit", "Tight Riff, guitar");
  await back("library", "Tight Riff, guitar");
  await back("create", "New Drive");
  await back("unit", "New Drive");
  await back("presets", "Tight Riff, guitar");
}
test("after a reload the player holds what the page shows, or what it held before", thePlayerComesBack);
