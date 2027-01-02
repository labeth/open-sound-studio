// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, beginKind, expectSound, open } from "./helpers.ts";
import { test } from "./trace.ts";

/** A new sound from the template of a class. */
// TRLC-LINKS: REQ-SND-703
async function fresh(page: Page, kind: string): Promise<void> {
  await open(page, "create");
  await beginKind(page, kind);
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20000 });
}
/** Types at the end of the program. */
// TRLC-LINKS: REQ-SND-701
async function type(page: Page, text: string): Promise<void> {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

// TRLC-LINKS: REQ-SND-701, REQ-SND-702
async function errorAtItsLine({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await type(page, "\nprocess = 1;");
  const problem = page.getByRole("button", { name: /process is defined twice.*Line \d+/ });
  await expect(problem).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Add to unit" })).toBeDisabled();
}
test("a mistake is shown at its line and stops the sound from being added", errorAtItsLine);

// TRLC-LINKS: REQ-SND-758
async function functionsOffered({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await type(page, "\ny = fi.lowp");
  await expect(page.locator(".cm-tooltip-autocomplete")).toContainText("lowpass");
}
test("the functions of a library are offered while typing", functionsOffered);

// TRLC-LINKS: REQ-SND-721
async function savedOverReload({ page }: Args): Promise<void> {
  await fresh(page, "Delay");
  await type(page, "\n// kept");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Faust, in My sounds")).toBeVisible();
  await page.goto("./#/library");
  await page.reload();
  await page.getByRole("button", { name: "My sounds 1" }).click();
  await page.locator(".snd").first().click();
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".cm-content")).toContainText("// kept");
}
test("a saved sound is there after a reload", savedOverReload);

// TRLC-LINKS: REQ-SND-707
function picture(screen: Locator): Promise<string> {
  return screen.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
}
// TRLC-LINKS: REQ-SND-707
async function unitScreenFollowsTheKnob({ page }: Args): Promise<void> {
  await fresh(page, "Delay");
  await page.getByRole("button", { name: "Unit screen" }).click();
  const screen = page.locator(".uscreen canvas").first();
  await expect(screen).toBeVisible();
  const size = await screen.evaluate((c) => [(c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height]);
  expect(size).toEqual([800, 480]);
  const before = await picture(screen);
  const knob = page.getByRole("slider", { name: /^Knob 1/ });
  await knob.focus();
  await knob.press("Home");
  await expect.poll(() => picture(screen)).not.toBe(before);
}
test("the unit screen is 800 by 480 and follows its knobs", unitScreenFollowsTheKnob);
// TRLC-LINKS: REQ-SND-707, REQ-SND-775
async function unitScreenHasTheMark({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "Unit screen" }).click();
  const screen = page.locator(".uscreen canvas").first();
  const painted = () =>
    screen.evaluate((c) => (c as HTMLCanvasElement).getContext("2d")!.getImageData(9, 9, 1, 1).data[3]);
  await expect.poll(painted).toBe(255);
  const before = await picture(screen);
  await type(page, '\ndeclare helix_unfinished "1";');
  await expect(page.locator(".dochead .flag")).toHaveText("Unfinished");
  await expect.poll(() => picture(screen)).not.toBe(before);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".dochead .flag")).toHaveCount(0);
  await expect.poll(() => picture(screen)).toBe(before);
}
test("the unit screen has the mark of an unfinished sound", unitScreenHasTheMark);

// TRLC-LINKS: REQ-SND-701, REQ-SND-714
async function changeIsHeard({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("process = _*0;");
  await expectSound(page, false); // (the input goes on)
}
test("a change of the program is heard while it plays", changeIsHeard);

const RUNAWAYS = [
  ["grows", "process = + ~ *(1.001);"],
  ["jumps to a million", "process = _*1e6;"],
  ["is no number", "process = log(_-10);"],
];
// TRLC-LINKS: REQ-SND-789
async function runawayIsStopped(page: Page, source: string): Promise<void> {
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type(source);
  const notice = page.getByRole("status").filter({ hasText: "This sound got out of control and was stopped." });
  await expect(notice).toBeVisible({ timeout: 20000 });
  await expectSound(page, false);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("process = _*0.5;");
  await expect(notice).toBeHidden({ timeout: 20000 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
for (const [what, source] of RUNAWAYS)
  test(`a program that ${what} is stopped, and plays when it is mended`, ({ page }) => runawayIsStopped(page, source));
// TRLC-LINKS: REQ-SND-789
async function runawayStartsAgain({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("process = + ~ *(1.0001);");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const again = page.getByRole("button", { name: "Start again" });
  await expect(again).toBeVisible({ timeout: 20000 });
  await expectSound(page, false);
  await again.click();
  await expectSound(page, true); // until it has grown once more
}
test("a sound that was stopped starts again from nothing", runawayStartsAgain);

// TRLC-LINKS: REQ-SND-713, REQ-SND-714
async function keyPlaysANote({ page }: Args): Promise<void> {
  await fresh(page, "Synth");
  await page.getByRole("button", { name: "Keyboard" }).click();
  const key = page.locator('[data-note="60"]');
  await key.hover();
  await page.mouse.down();
  await expect(key).toHaveClass(/down/);
  await expectSound(page, true);
  await page.mouse.up();
  await expect(key).not.toHaveClass(/down/);
  await expectSound(page, false);
}
test("a key of the keyboard plays its note while it is held", keyPlaysANote);

// TRLC-LINKS: REQ-SND-729, REQ-SND-730, REQ-SND-731, REQ-SND-733, REQ-SND-775
async function builtInThePage({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await type(page, '\ndeclare helix_unfinished "1";');
  await page.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.getByText(/^Measuring it/)).toBeVisible({ timeout: 60_000 });
  const ask = page.getByRole("dialog", { name: "Add New Drive?" });
  await expect(ask).toContainText("This sound is unfinished", { timeout: 60_000 });
  await expect(ask).toContainText("Its maker says that it does not do yet all that it should.");
  await ask.getByRole("button", { name: "Add to unit" }).click();
  await expect(page.getByRole("button", { name: "Update on unit" })).toBeVisible();
  await expect(page.locator(".dochead .flag")).toHaveText("Unfinished");
  await page.goto("./#/unit");
  const row = page.getByRole("row", { name: /New Drive/ });
  await expect(row).toContainText(/\d%/);
  await expect(row).toContainText("Unfinished");
  await expect(row).not.toContainText("Experimental");
}
test("a new sound is built in the page and goes to the unit", builtInThePage);

const UNEXPLAINED = `declare name "Late";
declare helix_class "drive";
declare author "me";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare helix_unfinished "1";
process = *(0.5);
`;
// TRLC-LINKS: REQ-SND-702, REQ-SND-775
async function unfinishedWithoutAReason({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(UNEXPLAINED);
  await expect(page.locator(".dochead .flag")).toHaveText("Unfinished");
  await page.getByRole("button", { name: "Check the size" }).click();
  await expect(page.locator(".problems")).toContainText("which has to say what does not work", { timeout: 60_000 });
}
test("an unfinished sound that does not say what is missing is refused", unfinishedWithoutAReason);

// TRLC-LINKS: REQ-SND-730
async function buildIsStopped({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "Check the size" }).click();
  await expect(page.getByText(/^Measuring it/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(/^Measuring it/)).toBeHidden();
  await expect(page.getByRole("button", { name: "Check the size" })).toBeEnabled();
}
test("a build is stopped while it measures", buildIsStopped);
// TRLC-LINKS: REQ-SND-730
async function longBuildIsExplained({ page }: Args): Promise<void> {
  await page.clock.install();
  await page.route("**/unit/builder.wasm", () => {}); // the builder never comes
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "Check the size" }).click();
  const line = page.locator(".jobline");
  await expect(line).toBeVisible();
  await page.clock.runFor(15_000);
  await expect(line).not.toContainText("may take a few minutes");
  await page.clock.runFor(10_000);
  await expect(line).toContainText("A long program may take a few minutes.");
}
test("a build that takes long says that this can be right", longBuildIsExplained);

/** An own synth out of four of Faust's standard libraries, with nothing of the studio's. */
const STANDARD = `import("stdfaust.lib");
declare name "Plain Pad";
declare author "me";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A saw through a filter, an envelope and a room.";
declare helix_class "synth";
declare nvoices "2";
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.5, 0, 1, 0.01);
gate = button("gate");
bright = hslider("Bright[unit:Hz][scale:log]", 2000, 200, 8000, 1) : si.smoo;
process = os.sawtooth(freq) : fi.lowpass(2, bright) : *(gain * 0.1 * en.adsr(0.01, 0.1, 0.7, 0.3, gate)) <: _, _;
effect = _, _ : re.stereo_freeverb(0.7, 0.5, 0.5, 23) : *(0.5), *(0.5);
`;
// TRLC-LINKS: REQ-SND-701, REQ-SND-730, REQ-SND-758
async function standardLibraries({ page }: Args): Promise<void> {
  await fresh(page, "Synth");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(STANDARD);
  await expect(page.locator(".dochead")).toContainText("Plain Pad");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: "Check the size" }).click();
  await expect(page.locator(".dochead")).toContainText(/\d+(\.\d)?%/, { timeout: 150_000 });
}
test("a program of the standard Faust libraries plays and is built for the unit", standardLibraries);

/** A builder in the page whose check of the memory accesses never comes to an end. The real one ends by itself,
 * at a limit of steps, at a time that depends on the computer. */
const ENDLESS = `export function build(req, on) {
  on("Making the program for the unit", null);
  for (;;);
}`;
// TRLC-LINKS: REQ-SND-730
async function longCheckIsStopped({ page }: Args): Promise<void> {
  await page.route("**/unit/builder.mjs", (r) => r.fulfill({ contentType: "text/javascript", body: ENDLESS }));
  await fresh(page, "Drive");
  const before = page.workers().length;
  await page.getByRole("button", { name: "Check the size" }).click();
  const making = page.getByText(/^Making the program for the unit/);
  await expect(making).toBeVisible();
  expect(page.workers()).toHaveLength(before + 1);
  // The page goes on while the check works.
  await page.getByRole("button", { name: "Help and shortcuts" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(making).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(making).toBeHidden();
  await expect.poll(() => page.workers().length).toBe(before);
  await expect(page.getByRole("button", { name: "Check the size" })).toBeEnabled();
}
test("a long check of the memory accesses leaves the page usable and is stopped", longCheckIsStopped);
// TRLC-LINKS: REQ-SND-729
async function noBuildBeforeTheFirstCompile({ page }: Args): Promise<void> {
  let deliver = () => {};
  const held = new Promise<void>((done) => {
    deliver = done;
  });
  await page.route("**/libfaust-wasm.wasm", (r) => held.then(() => r.continue()));
  await open(page, "create");
  await beginKind(page, "Drive");
  const build = page.getByRole("button", { name: "Check the size" });
  await expect(page.getByText("Compiling…").first()).toBeVisible();
  await expect(build).toBeDisabled();
  deliver();
  await expect(build).toBeEnabled();
}
test("a build is offered when the first compile is done", noBuildBeforeTheFirstCompile);

// TRLC-LINKS: REQ-SND-713
async function lettersPlay({ page }: Args): Promise<void> {
  await fresh(page, "Synth");
  await page.getByRole("button", { name: "Keyboard" }).click();
  const keyboard = page.getByRole("region", { name: "Keyboard" });
  const [first, next] = [keyboard.locator("[data-note]").first(), keyboard.locator("[data-note]").nth(1)];
  const lowest = Number(await first.getAttribute("data-note"));
  await page.keyboard.down("w");
  await expect(next).toHaveClass(/down/);
  await page.keyboard.up("w");
  await expect(next).not.toHaveClass(/down/);
  await page.keyboard.press("x");
  await expect(first).toHaveAttribute("data-note", String(lowest + 12));
  await page.keyboard.press("z");
  await keyboard.getByRole("button", { name: "Octave down" }).click();
  await expect(first).toHaveAttribute("data-note", String(lowest - 12));
}
test("letters play the keys, and Z and X change the octave", lettersPlay);

/** 74 % of a DSP. */
const HUGE = `import("stdfaust.lib");
declare name "Huge";
declare helix_class "drive";
declare author "me";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Too big.";
process = _ <: par(i, 45, ma.tanh(_ * (i + 1)) : fi.resonlp(100 + 37 * i, 2, 1)) :> _;`;
// TRLC-LINKS: REQ-SND-729, REQ-SND-733
async function tooBigForANormalSound({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  const code = page.locator(".cm-content");
  await code.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type(HUGE);
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Check the size" }).click();
  await expect(page.getByText("Too big for a normal sound")).toBeVisible({ timeout: 240_000 });
  await page.getByRole("button", { name: "Make it a large sound" }).click();
  await expect(code).toContainText('helix_size "large"');
  await expect(page.getByText("Too big for a normal sound")).toHaveCount(0);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Build without limits, as experimental" })).toBeVisible();
}
test("a sound that is too big can be made a large one", tooBigForANormalSound);

/** A keyboard with one key, as the browser would show it. */
// TRLC-LINKS: REQ-SND-713
function plugKeyboardIn(): void {
  const input = { name: "Little Keys", onmidimessage: (_: { data: Uint8Array }) => {} };
  const access = { inputs: new Map([["1", input]]), onstatechange: null };
  Object.assign(navigator, { requestMIDIAccess: async () => access });
  addEventListener("test-key", (e) =>
    input.onmidimessage({ data: new Uint8Array((e as CustomEvent<number[]>).detail) }),
  );
}
// TRLC-LINKS: REQ-SND-713
async function midiKeyboardPlays({ page }: Args): Promise<void> {
  await page.addInitScript(plugKeyboardIn);
  await fresh(page, "Synth");
  await page.getByRole("button", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Use a MIDI keyboard" }).click();
  await expect(page.getByText("MIDI: Little Keys")).toBeVisible();
  const send = (...data: number[]) =>
    page.evaluate((detail) => dispatchEvent(new CustomEvent("test-key", { detail })), data);
  await send(0x90, 60, 100);
  await expectSound(page, true);
  await send(0x80, 60, 0);
  await expectSound(page, false);
}
test("a MIDI keyboard is named and plays", midiKeyboardPlays);

// TRLC-LINKS: REQ-SND-675
async function twoNewSoundsStayApart({ page }: Args): Promise<void> {
  await open(page, "create");
  const code = page.getByRole("textbox", { name: "Faust source" });
  const modules: string[] = [];
  for (const name of ["Garage Growl", "Attic Whisper"]) {
    await beginKind(page, "Drive");
    await page.getByRole("button", { name: "New Drive" }).click();
    const form = page.getByRole("dialog");
    await form.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await form.getByRole("button", { name: "Apply" }).click();
    await expect(code).toContainText(`declare name "${name}"`);
    modules.push(/helix_module "([^"]*)"/.exec(await code.innerText())![1]);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Close this sound" }).click();
  }
  expect(modules[0]).toMatch(/\.garage-growl$/);
  expect(modules[1]).toMatch(/\.attic-whisper$/);
}
test("two new sounds of a kind have module names of their own", twoNewSoundsStayApart);

// TRLC-LINKS: REQ-SND-678
async function aNewNameIsTyped({ page }: Args): Promise<void> {
  await fresh(page, "Drive");
  await page.getByRole("button", { name: "New Drive" }).click();
  await page.keyboard.type("Red Box");
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Red Box");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Red Box" })).toBeVisible();
}
test("a sound is renamed by typing a name and Enter", aNewNameIsTyped);
