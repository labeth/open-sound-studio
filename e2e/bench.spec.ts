// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The workbench of a sound: its details, two versions side by side, its controls, C and the start.
import { expect, type Page } from "@playwright/test";
import { type Args, beginKind, expectSound, open } from "./helpers.ts";
import { test } from "./trace.ts";

/** A new sound that works. */
// TRLC-LINKS: REQ-SND-703
async function fresh(page: Page, kind = "Drive"): Promise<void> {
  await open(page, "create");
  await beginKind(page, kind);
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
}

// TRLC-LINKS: REQ-SND-703
async function detailsChangeTheSource({ page }: Args): Promise<void> {
  await fresh(page);
  await page.getByRole("button", { name: "New Drive", exact: true }).click();
  const form = page.getByRole("dialog", { name: "About this sound" });
  await form.getByLabel("Name", { exact: true }).fill("Iron Bell");
  await form.getByRole("combobox", { name: "Kind" }).selectOption("Reverb");
  await form.getByText("For sharing:").click();
  await form.getByLabel("Tags, with commas").fill("Metal ,  big");
  await form.getByLabel("Version", { exact: true }).fill("1.2");
  await expect(form.getByText("A version has three numbers")).toBeVisible();
  await expect(form.getByRole("button", { name: "Apply" })).toBeDisabled();
  await form.getByLabel("Version", { exact: true }).fill("1.2.0");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("heading", { name: "Iron Bell" })).toBeVisible();
  const code = page.locator(".cm-content");
  for (const line of ['name "Iron Bell"', 'helix_class "reverb"', 'tags "metal,big"', 'version "1.2.0"'])
    await expect(code).toContainText(line);
}
test("the details of a sound are written into its program", detailsChangeTheSource);

// TRLC-LINKS: REQ-SND-703
async function detailsAreLeft({ page }: Args): Promise<void> {
  await fresh(page);
  await page.getByRole("button", { name: "New Drive", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Other");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "New Drive" })).toBeVisible();
  await expect(page.locator(".cm-content")).not.toContainText("Other");
}
test("details that are cancelled change nothing", detailsAreLeft);

// TRLC-LINKS: REQ-SND-715
async function twoVersions({ page }: Args): Promise<void> {
  await fresh(page);
  const knob = page.locator(".soundpane").getByRole("slider").first();
  const start = await knob.getAttribute("aria-valuenow");
  await page.getByRole("button", { name: "Keep to compare" }).click();
  await knob.press("End");
  const [a, b] = ["Now", "Kept"].map((name) => page.getByRole("button", { name, exact: true }));
  const end = await knob.getAttribute("aria-valuenow");
  expect(end).not.toBe(start);
  await b.click();
  await expect(b).toHaveAttribute("aria-pressed", "true");
  await expect(knob).toHaveAttribute("aria-valuenow", start!);
  await a.click();
  await expect(knob).toHaveAttribute("aria-valuenow", end!);
  await page.getByRole("button", { name: "Go back to the kept one" }).click();
  await expect(knob).toHaveAttribute("aria-valuenow", start!);
  await page.getByRole("button", { name: "Forget the kept one" }).click();
  await expect(page.getByRole("button", { name: "Keep to compare" })).toBeVisible();
}
test("a version is kept, compared, and taken back", twoVersions);

// TRLC-LINKS: REQ-SND-705
async function controlsAreReset({ page }: Args): Promise<void> {
  await fresh(page);
  const reset = page.getByRole("button", { name: "Knobs back to start", exact: true });
  const knob = page.locator(".soundpane").getByRole("slider").first();
  const start = await knob.getAttribute("aria-valuenow");
  await expect(reset).toBeDisabled();
  await knob.press("End");
  await expect(knob).not.toHaveAttribute("aria-valuenow", start!);
  await reset.click();
  await expect(knob).toHaveAttribute("aria-valuenow", start!);
  await expect(reset).toBeDisabled();
}
test("all controls go back with one button", controlsAreReset);

// TRLC-LINKS: REQ-SND-702
async function mistakeLeadsToItsLine({ page }: Args): Promise<void> {
  await fresh(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nfoo = nosuchthing;\nbar = foo : foo;\nprocess = foo;");
  await page.keyboard.press("Control+Home");
  await expect(page.locator(".stage.stale")).toBeVisible({ timeout: 20_000 });
  const problem = page.locator(".problems button").first();
  await expect(page.getByText("Last version that worked")).toBeVisible();
  const line = Number(/(\d+)\s*$/.exec(await problem.innerText())![1]);
  await problem.click();
  await expect(page.locator(".cm-content")).toBeFocused();
  await expect(page.locator(".cm-activeLineGutter").first()).toHaveText(String(line));
}
test("a mistake leads to its line, while the last version that worked stays", mistakeLeadsToItsLine);

// TRLC-LINKS: REQ-SND-721
async function ownSoundsAtTheStart({ page }: Args): Promise<void> {
  await fresh(page, "Delay");
  const more = page.getByRole("button", { name: "More", exact: true });
  await more.click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Save the source (.dsp)" }).click();
  expect((await download).suggestedFilename()).toBe("new-delay.dsp");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Close this sound" }).click();
  await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
  await page
    .locator(".minelist")
    .getByRole("button", { name: /New Delay/ })
    .click();
  await expect(page.getByText("Faust, in My sounds")).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "New sound" }).click();
  await page
    .getByRole("dialog", { name: "New sound" })
    .getByRole("button", { name: /^Reverb/ })
    .click();
  await expect(page.getByRole("heading", { name: "New Reverb" })).toBeVisible({ timeout: 20_000 });
}
test("an own sound is opened from the start, and a new one from the menu", ownSoundsAtTheStart);

// TRLC-LINKS: REQ-SND-701, REQ-SND-704
async function cIsShownNotPlayed({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "MIDI");
  await expect(page.getByText("C sounds are heard on the unit")).toBeVisible();
  await expect(page.getByText("C is checked when it is built for the unit")).toBeVisible();
  await page.getByRole("button", { name: "Control panel" }).click();
  await expect(page.locator(".cm-content")).toContainText('"hslider"');
  await page.getByRole("button", { name: "Program", exact: true }).click();
  await expect(page.locator(".cm-content")).toContainText('declare name "New Guitar to MIDI"');
}
test("a C sound has its program and its panel, and says where it is heard", cIsShownNotPlayed);

// TRLC-LINKS: REQ-SND-753, REQ-SND-754
async function widthOfTheCode({ page }: Args): Promise<void> {
  await fresh(page);
  const grip = page.getByRole("separator", { name: "Width of the code" });
  const width = async () => (await page.locator(".codepane").boundingBox())!.width;
  const before = await width();
  const colour = () => grip.evaluate((e) => getComputedStyle(e).backgroundColor);
  const quiet = await colour();
  await grip.press("Shift");
  expect(await colour(), "its focus is seen").not.toBe(quiet);
  for (let i = 0; i < 5; i++) await grip.press("ArrowRight");
  expect(await width()).toBeGreaterThan(before + 50);
  for (let i = 0; i < 10; i++) await grip.press("ArrowLeft");
  expect(await width()).toBeLessThan(before - 50);
}
test("the bar between code and sound moves to where the arrow points", widthOfTheCode);

// TRLC-LINKS: REQ-SND-702
async function unknownNameIsExplained({ page }: Args): Promise<void> {
  await fresh(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("process = lowpas(2);");
  await expect(page.locator(".problems")).toContainText("lowpas is not defined. Check the spelling", {
    timeout: 20_000,
  });
}
test("a name that is not defined is explained", unknownNameIsExplained);

// TRLC-LINKS: REQ-SND-714
async function scopeHasTwoViews({ page }: Args): Promise<void> {
  await fresh(page);
  await expect(page.getByText("Press play to see the signal")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Spectrum of the output/ })).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("Press play to see the signal")).toHaveCount(0);
  const views = page.getByRole("group", { name: "Scope view" });
  await views.getByRole("button", { name: "Wave" }).click();
  const wave = page.getByRole("img", { name: "Waveform of the output" });
  await expect(wave).toBeVisible();
  const drawn = () => wave.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await drawn();
  await expect.poll(drawn).not.toBe(before);
  await views.getByRole("button", { name: "Spectrum" }).click();
  await expect(page.getByRole("img", { name: /^Spectrum of the output/ })).toBeVisible();
}
test("the signal is shown as a spectrum or a wave", scopeHasTwoViews);

// TRLC-LINKS: REQ-SND-714, REQ-SND-715
async function listeningIsRemembered({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    const { setTargetAtTime } = AudioParam.prototype;
    AudioParam.prototype.setTargetAtTime = function (to, ...when) {
      document.title = `gain ${to}`;
      return setTargetAtTime.call(this, to, ...when);
    };
  });
  await fresh(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  const volume = page.getByRole("slider", { name: "Volume" });
  const match = page.getByRole("checkbox", { name: "Same loudness" });
  await expect(match).toBeChecked();
  await match.uncheck();
  await volume.press("End");
  await expect(page).toHaveTitle("gain 1");
  await volume.press("Home");
  await expect(page).toHaveTitle("gain 0");
  await page.reload();
  await expect(volume).toHaveValue("0");
  await expect(match).not.toBeChecked();
}
test("the volume and the matched level stay as they were set", listeningIsRemembered);
