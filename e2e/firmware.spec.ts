// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The studio against the unit's own application, not against the trial unit.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { DeviceError } from "../src/lib/client.ts";
import type { SoundSize } from "../src/lib/faustui.ts";
import { KIND_MODULE, readModule, writeModule } from "../src/lib/ohx.ts";
import { emptyPreset, PARTS } from "../src/lib/preset.ts";
import { toFile } from "../src/lib/presetfile.ts";
import { T } from "../src/lib/protocol.ts";
import { buildUnit, FirmwareUnit } from "./firmware.ts";
import { type Args, BOOST, importFile, takeTheReady } from "./helpers.ts";
import { test } from "./trace.ts";
import { onlyWhatIsNotOursIsAskedAbout } from "./yes.ts";

const BUILD_MS = 600_000;
// TRLC-LINKS: REQ-SND-766
function unitIsBuilt(): void {
  test.setTimeout(BUILD_MS);
  buildUnit();
}
test.beforeAll(unitIsBuilt);
/** A test with a unit of its own that is connected and has the small sound. */
// TRLC-LINKS: REQ-SND-731, REQ-SND-766
function withBoost(use: (page: Page, unit: FirmwareUnit) => Promise<void>) {
  return async ({ page }: Args): Promise<void> => {
    const unit = new FirmwareUnit();
    try {
      await unit.connect(page);
      await page.goto("./#/library");
      await importFile(page, BOOST);
      await page.getByRole("button", { name: "Add to unit" }).click();
      await takeTheReady(page);
      await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible();
      await use(page, unit);
    } finally {
      unit.close();
    }
  };
}
/** A preset with the small sound, open in the page. */
// TRLC-LINKS: REQ-SND-742
async function boostPreset(page: Page): Promise<void> {
  await page.goto("./#/presets");
  await page.getByRole("button", { name: "New preset" }).click();
  await page.getByRole("button", { name: /^Add a sound at place/ }).click();
  await page.getByRole("dialog").getByRole("searchbox").fill("plain gain");
  await page.getByRole("dialog").locator("li .take").first().click();
  await page.locator(".blk .face").click();
}
// TRLC-LINKS: REQ-SND-748
async function store(page: Page, slot: number): Promise<void> {
  await page.getByRole("button", { name: "Store on unit" }).click();
  await page.getByRole("spinbutton", { name: "Slot" }).fill(String(slot));
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: `Store in slot ${slot}` }).click();
  const said = page.getByRole("status").filter({ hasText: `Stored New preset in slot ${slot}` });
  await expect(said).toBeVisible();
  // The next time, the same words must be news.
  await said.getByRole("button", { name: "Dismiss" }).last().click();
  await expect(said).toBeHidden();
}

// TRLC-LINKS: REQ-SND-743, REQ-SND-746, REQ-SND-748
async function pedalMovesTheControl(page: Page, unit: FirmwareUnit): Promise<void> {
  await boostPreset(page);
  await page.getByLabel("Moves").selectOption({ label: "Clean Boost: Gain" });
  await store(page, 3);
  // Gain goes from -12 to 12 dB; the pedal starts with the heel down.
  expect(await unit.pedal(1, 1)).toContainEqual({ param: 0, value: 12 });
  expect(await unit.pedal(1, 0.5)).toContainEqual({ param: 0, value: 0 });
  expect(await unit.pedal(1, 0)).toContainEqual({ param: 0, value: -12 });
  await page.getByLabel("Heel down").fill("0.75");
  await store(page, 3);
  expect(await unit.pedal(1, 1)).toContainEqual({ param: 0, value: 12 });
  expect(await unit.pedal(1, 0)).toContainEqual({ param: 0, value: 6 });
}
test("a pedal set in the studio moves its control on the unit from end to end", withBoost(pedalMovesTheControl));

// TRLC-LINKS: REQ-SND-731, REQ-SND-732, REQ-SND-748
async function removalNamesThePresets(page: Page): Promise<void> {
  await boostPreset(page);
  await store(page, 5);
  await page.goto("./#/library");
  await page.getByRole("button", { name: "Remove from unit" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("listitem")).toHaveText("5. New preset");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Remove from unit" })).toBeVisible();
  await page.getByRole("button", { name: "Remove from unit" }).click();
  await ask.getByRole("button", { name: "Remove anyway" }).click();
  await expect(page.getByRole("button", { name: "Add to unit" })).toBeVisible();
}
test("a sound that a preset of the unit uses is removed only after a question", withBoost(removalNamesThePresets));

// TRLC-LINKS: REQ-SND-743, REQ-SND-744, REQ-SND-748
async function presetComesBack(page: Page): Promise<void> {
  await boostPreset(page);
  await page.getByRole("slider", { name: "Gain" }).press("Home");
  await page.getByRole("switch", { name: "Clean Boost on" }).click();
  await store(page, 2);
  await page.getByRole("button", { name: "More for this preset" }).click();
  await page.getByRole("menuitem", { name: /^Read the unit/ }).click();
  await expect(page.locator(".presetlist, aside").getByRole("button", { name: "New preset" })).toHaveCount(2);
  await page.locator(".blk .face").click();
  await expect(page.getByRole("slider", { name: "Gain" })).toHaveAttribute("aria-valuetext", /12/);
  await expect(page.getByRole("switch", { name: "Clean Boost on" })).not.toBeChecked();
}
test("a preset comes back from the unit as it was stored", withBoost(presetComesBack));

/** The small sound with another name, size and measure. */
// TRLC-LINKS: REQ-SND-067
async function measured(size: SoundSize, cycles: number): Promise<{ module: string; data: Uint8Array }> {
  const m = await readModule(new Uint8Array(readFileSync(BOOST)));
  const module = `org.open-helixlt.test.${size}`;
  const images = size === "unit" ? [m.images[0], m.images[0]] : m.images;
  const header = { ...m.header, size, cycles, cyclesBound: cycles };
  return { module, data: await writeModule({ ...m, header, images, meta: { ...m.meta, module } }, null) };
}
const LIMITS = readFileSync("../open-sharc-sounds/crates/soundpack/abi/limits.toml", "utf8");
const AT_LIMIT = { normal: "normal_cycles", large: "large_cycles", unit: "large_cycles" } as const;
// TRLC-LINKS: REQ-SND-067
async function playsAtItsLimit(size: SoundSize): Promise<void> {
  const cycles = Number(new RegExp(`^${AT_LIMIT[size]} = (\\d+)$`, "m").exec(LIMITS)![1]);
  const { module, data } = await measured(size, cycles);
  const unit = new FirmwareUnit();
  try {
    const client = await unit.client();
    const id = await client.upload({ kind: KIND_MODULE, data, filename: `${size}.ohx` });
    await client.allowItem(id);
    for (const part of PARTS) {
      const block = { key: "a", part, module, version: "", item: id, on: true, stereo: false, params: {}, data: {} };
      const preset = JSON.stringify(toFile({ ...emptyPreset(), blocks: [block] }, () => undefined));
      expect(await client.livePreset(preset), part).toMatchObject({ problems: [] });
    }
  } finally {
    unit.close();
  }
}
for (const size of ["normal", "large", "unit"] as const)
  test(`a ${size} sound at its limit plays in each part of the unit`, () => playsAtItsLimit(size));

type Fault = "loses" | "silences";
/** The upload breaks off at a request of this type; the cable is pulled, and the studio connects again. */
// TRLC-LINKS: REQ-SND-734, REQ-SND-739
async function breaksOff(fault: Fault, phase: Phase): Promise<void> {
  const unit = new FirmwareUnit();
  const { module, data } = await measured("normal", 10_000);
  const file = { kind: KIND_MODULE, data, filename: "a.ohx" };
  try {
    let broken = false;
    const at = (type: number) => (broken ||= type === PHASES[phase]);
    const bad = await unit.client({ loses: () => false, silences: () => false, [fault]: at, timeout: 3000 });
    await expect(bad.upload(file)).rejects.toThrow(/in time/);
    const client = await unit.client();
    // Only when the last answer is lost has the unit everything.
    expect(await client.library()).toHaveLength(fault === "silences" && phase === "end" ? 1 : 0);
    await client.upload(file);
    expect((await client.library()).map((i) => i.sound?.module)).toEqual([module]);
  } finally {
    unit.close();
  }
}
const PHASES = { beginning: T.UPLOAD_BEGIN, data: T.UPLOAD_DATA, end: T.UPLOAD_END };
type Phase = keyof typeof PHASES;
for (const phase of ["beginning", "data", "end"] as const)
  for (const fault of ["loses", "silences"] as const)
    test(`an upload to the unit works after a cable that ${fault} the ${phase} of the one before`, () =>
      breaksOff(fault, phase));

// TRLC-LINKS: REQ-SND-737, REQ-SND-739
async function damagedFileIsRefused(): Promise<void> {
  const unit = new FirmwareUnit();
  try {
    const { data } = await measured("normal", 10_000);
    data[data.length - 1] ^= 1;
    const client = await unit.client();
    await expect(client.upload({ kind: KIND_MODULE, data, filename: "a.ohx" })).rejects.toBeInstanceOf(DeviceError);
    expect(await client.library()).toEqual([]);
  } finally {
    unit.close();
  }
}
test("the unit refuses a damaged file and keeps nothing of it", damagedFileIsRefused);

/** The small sound comes to the unit as from its USB drive: the studio has not seen it. */
// TRLC-LINKS: REQ-SND-650, REQ-SND-651, REQ-SND-725
async function threeSoundsOnTheUnit({ page }: Args): Promise<void> {
  const unit = new FirmwareUnit();
  try {
    const data = new Uint8Array(readFileSync(BOOST));
    await (await unit.client()).upload({ kind: KIND_MODULE, data, filename: "a.ohx" });
    await unit.connect(page);
    await onlyWhatIsNotOursIsAskedAbout(page);
  } finally {
    unit.close();
  }
}
test("the unit plays the library's sound unasked, and holds what came from elsewhere", threeSoundsOnTheUnit);
