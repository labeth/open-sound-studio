// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the drawings show: the page gets signals and levels that are known, and the picture is read back.
import { expect, type Locator, type Page } from "@playwright/test";
import { CLASS_COLOR } from "../src/lib/faustui.ts";
import { type Args, BOOST, beginKind, find, importFile, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

/** What the engine reports from now on, in the place of what it measures. */
interface Told {
  outPeak: [number, number];
  clipped: boolean;
  meters: number[][];
  pos: number;
}
type Global = typeof globalThis & { told: Partial<Told>; texts: Map<string, { x: number; y: number }> };
type Colour = [r: number, g: number, b: number, alpha: number];
/** The output has 1 kHz as its edge, -30 dB below and -66 dB above; the input has -50 dB everywhere. */
const [LOUD, SOFT, INPUT] = [-30, -66, -50];
const EDGE = 1000;
const NYQUIST = 24000;
const PERIOD = 480; // samples of the wave, which has half of full scale

/** Known signals for the scopes: of each device, the first analyser has the output and the second the input. */
// TRLC-LINKS: REQ-SND-714
async function withKnownSignals(page: Page): Promise<void> {
  await page.addInitScript(
    ([loud, soft, input, edge, period]) => {
      const inputs = new WeakSet<AnalyserNode>();
      let count = 0;
      globalThis.AnalyserNode = class extends AnalyserNode {
        // TRLC-LINKS: REQ-SND-714
        constructor(ctx: BaseAudioContext, o?: AnalyserOptions) {
          super(ctx, o);
          if (count++ % 2) inputs.add(this);
        }
      };
      AnalyserNode.prototype.getFloatFrequencyData = function (d) {
        d.forEach((_, i) => {
          d[i] = inputs.has(this) ? input : i < edge * d.length ? loud : soft;
        });
      };
      AnalyserNode.prototype.getFloatTimeDomainData = (d) =>
        d.forEach((_, i) => {
          d[i] = 0.5 * Math.sin((2 * Math.PI * (i - 100)) / period);
        });
    },
    [LOUD, SOFT, INPUT, EDGE / NYQUIST, PERIOD] as const,
  );
}
// TRLC-LINKS: REQ-SND-714
async function withKnownLevels(page: Page, first: Partial<Told>): Promise<void> {
  await page.addInitScript((told) => {
    Object.assign(globalThis, { told });
    globalThis.AudioWorkletNode = class extends AudioWorkletNode {
      // TRLC-LINKS: REQ-SND-714
      constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...a);
        this.port.addEventListener("message", ({ data }) => {
          if (data.m === "levels") Object.assign(data, (globalThis as Global).told);
        });
      }
    };
  }, first);
}
// TRLC-LINKS: REQ-SND-714
function tell(page: Page, told: Partial<Told>): Promise<void> {
  return page.evaluate((t) => void Object.assign((globalThis as Global).told, t), told);
}
/** Keeps the place of every text on a canvas. */
// TRLC-LINKS: REQ-SND-714
async function withTexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const texts: Global["texts"] = new Map();
    Object.assign(globalThis, { texts });
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...said) {
      const [text, x, y] = said;
      texts.set(text, { x, y });
      draw.apply(this, said);
    };
  });
}
// TRLC-LINKS: REQ-SND-714
function textAt(page: Page, text: string): Promise<{ x: number; y: number } | undefined> {
  return page.evaluate((t) => (globalThis as Global).texts.get(t), text);
}
/** The colours at some places of a canvas, in the pixels of the page. */
// TRLC-LINKS: REQ-SND-714
function colours(canvas: Locator, at: [x: number, y: number][]): Promise<Colour[]> {
  return canvas.evaluate((e, places) => {
    const c = e as HTMLCanvasElement;
    const k = c.width / c.clientWidth;
    const g = c.getContext("2d")!;
    // (a thin line can lie across two rows of pixels: the fullest of three counts)
    return places.map(([x, y]) => {
      const rows = g.getImageData(Math.round(x * k), Math.round(y * k) - 1, 1, 3).data;
      const pixels = [0, 4, 8].map((i) => [...rows.slice(i, i + 4)] as unknown as Colour);
      return pixels.reduce((a, b) => (b[3] > a[3] ? b : a));
    });
  }, at);
}
// TRLC-LINKS: REQ-SND-714
function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}
/** Is it this colour? A canvas keeps the colour of a pale pixel only roughly. */
// TRLC-LINKS: REQ-SND-714
function near([r, g, b]: Colour, hex: string, off = 12): boolean {
  return rgb(hex).every((v, i) => Math.abs(v - [r, g, b][i]) <= off);
}
// TRLC-LINKS: REQ-SND-714
async function sizeOf(canvas: Locator): Promise<{ w: number; h: number }> {
  return canvas.evaluate((c) => ({ w: c.clientWidth, h: c.clientHeight }));
}
/** A drive on the workbench that plays, so that its scope moves. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-714
async function driveThatPlays(page: Page): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".what")).toContainText("Playing");
}

const FOOT = 14; // pixels under the spectrum, for the frequencies
// TRLC-LINKS: REQ-SND-714
async function spectrumIsDrawn({ page }: Args): Promise<void> {
  await withKnownSignals(page);
  await withTexts(page);
  await driveThatPlays(page);
  const canvas = page.getByRole("img", { name: /^Spectrum of the output/ });
  const { w, h } = await sizeOf(canvas);
  const x = (f: number) => (Math.log(f / 20) / Math.log(1000)) * w;
  const y = (db: number) => (db / -96) * (h - FOOT);
  const places: [number, number][] = [
    [x(150), y(LOUD)],
    [x(3000), y(SOFT)],
    [x(150), y(-60)],
    [x(3000), y(-84)],
    [x(3000), y(INPUT)],
    [x(3000), y(-58)],
    [x(150), y(-12)],
    [x(3000), y(-40)],
  ];
  await expect.poll(async () => (await colours(canvas, places))[0][3], { message: "it is drawn" }).toBeGreaterThan(200);
  const [low, high, underLow, underHigh, input, underInput, ...above] = await colours(canvas, places);
  const drive = CLASS_COLOR.drive;
  expect([near(low, drive), near(high, drive)], "the line of the output has the colour of the sound").toEqual([
    true,
    true,
  ]);
  for (const [where, under] of Object.entries({ underLow, underHigh })) {
    expect(near(under, drive, 40), `${where} is of the same colour`).toBe(true);
    expect(under[3], `${where} is filled, and pale`).toBeGreaterThan(30);
    expect(under[3], `${where} is filled, and pale`).toBeLessThan(60);
  }
  expect(input[3], "the line of the input, which is thin").toBeGreaterThan(100);
  expect(near(input, "#7f8b89"), "the input is grey").toBe(true);
  expect([underInput[3], ...above.map((c) => c[3])], "under the input and above the output is nothing").toEqual([
    0, 0, 0,
  ]);
  for (const [text, f] of Object.entries({ "100": 100, "1k": 1000, "10k": 10_000 }))
    expect((await textAt(page, text))?.x, `${text} stands under its frequency`).toBeCloseTo(x(f), -1);
  expect((await textAt(page, "-48"))?.y, "-48 stands at its level").toBeCloseTo(y(-48) - 3, -1);
}
test("the spectrum: the output as a filled curve, the input as a grey line, each at its place", spectrumIsDrawn);
// TRLC-LINKS: REQ-SND-714
async function placeIsReadOut({ page }: Args): Promise<void> {
  await withKnownSignals(page);
  await withTexts(page);
  await driveThatPlays(page);
  const canvas = page.getByRole("img", { name: /^Spectrum of the output/ });
  const { w, h } = await sizeOf(canvas);
  await canvas.hover({ position: { x: w / 2, y: Math.round((h - FOOT) / 4) } });
  // 632 Hz is the middle of 20 Hz to 20 kHz. Half a pixel, which some browsers round away, is 1 % beside it.
  const told = () => page.evaluate(() => [...(globalThis as Global).texts.keys()].find((t) => t.endsWith("   -24 dB")));
  await expect.poll(told).toBeTruthy();
  const hertz = Number.parseFloat((await told())!);
  expect(Math.abs(hertz / 632 - 1)).toBeLessThan(0.015);
  // The line is one pixel wide, and may stand on two of them.
  const near = [-1, 0, 1].map((d): [number, number] => [w / 2 + d, (h - FOOT) / 8]);
  const line = async () => (await colours(canvas, near)).reduce((sum, c) => sum + c[3], 0);
  expect(await line(), "a line at the pointer").toBeGreaterThan(100);
  await page.mouse.move(0, 0);
  await expect.poll(line, { message: "the line goes with the pointer" }).toBe(0);
}
test("the spectrum tells the frequency and the level under the pointer", placeIsReadOut);
// TRLC-LINKS: REQ-SND-714
async function waveIsDrawn({ page }: Args): Promise<void> {
  await withKnownSignals(page);
  await driveThatPlays(page);
  await page.getByRole("button", { name: "Wave", exact: true }).click();
  const canvas = page.getByRole("img", { name: "Waveform of the output" });
  const { w, h } = await sizeOf(canvas);
  const quarter = ((PERIOD / 4) * w) / 2400; // (50 ms are 2400 samples)
  const [top, bottom] = [h / 2 - 0.24 * h, h / 2 + 0.24 * h];
  const places: [number, number][] = [
    [quarter, top],
    [3 * quarter, bottom],
    [quarter, bottom],
    [3 * quarter, top],
    [quarter, top - 8],
  ];
  await expect.poll(async () => (await colours(canvas, places))[0][3], { message: "it is drawn" }).toBeGreaterThan(100);
  const [first, second, ...none] = await colours(canvas, places);
  expect(second[3], "the lower half of the wave").toBeGreaterThan(100);
  expect([near(first, CLASS_COLOR.drive), near(second, CLASS_COLOR.drive)]).toEqual([true, true]);
  expect(
    none.map((c) => near(c, CLASS_COLOR.drive)),
    "it begins upwards, and goes no higher",
  ).toEqual([false, false, false]);
}
test("the wave begins where it rises, and is as high as the signal", waveIsDrawn);

const [GREEN, AMBER, RED, DARK] = ["#4cc27a", "#e9b440", "#ff5a4f", "#262e2f"];
// TRLC-LINKS: REQ-SND-714
async function levelsAreDrawn({ page }: Args): Promise<void> {
  await withKnownLevels(page, { outPeak: [0.5, 0.01], clipped: false }); // -6 and -40 dB
  await driveThatPlays(page);
  const canvas = page.getByRole("img", { name: "Output level" });
  const peak = page.locator(".outmeter .peak");
  await expect(peak).toHaveText("–6 dB");
  const { w, h } = await sizeOf(canvas);
  const sees = async (at: number, side: 0 | 1) => {
    const [c] = await colours(canvas, [[at * w, h * (side ? 0.8 : 0.2)]]);
    return Object.entries({ green: GREEN, amber: AMBER, red: RED, dark: DARK }).find(([, hex]) => near(c, hex))?.[0];
  };
  expect([await sees(0.5, 0), await sees(0.85, 0), await sees(0.95, 0)], "left, -6 dB").toEqual([
    "green",
    "amber",
    "dark",
  ]);
  expect([await sees(0.2, 1), await sees(0.5, 1)], "right, -40 dB").toEqual(["green", "dark"]);
  await tell(page, { outPeak: [1, 0.01], clipped: true });
  await expect(peak).toHaveText("Clip");
  expect(await sees(0.97, 0), "full scale is red").toBe("red");
  await tell(page, { outPeak: [0, 0], clipped: false });
  await expect(peak, "it falls when nothing comes").toHaveText("–∞ dB");
  expect([await sees(0.1, 0), await sees(0.1, 1)]).toEqual(["dark", "dark"]);
}
test("the output meter shows each side, the zones and a clip", levelsAreDrawn);

const METERS = `declare name "Two Meters";
process = _ <: _, (abs : hbargraph("Level", 0, 1)), (abs : hbargraph("Reduction[unit:dB]", -20, 0)) :> _;`;
// TRLC-LINKS: REQ-SND-714
async function metersOfASoundAreDrawn({ page }: Args): Promise<void> {
  await withKnownLevels(page, { meters: [[0.25, -5]] });
  await driveThatPlays(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(METERS);
  const meter = (name: string) => page.locator(".pmeter", { hasText: name });
  await expect(meter("Reduction")).toBeVisible({ timeout: 20_000 });
  const full = async (name: string) => {
    const [well, bar] = await Promise.all([".well", ".well i"].map((x) => meter(name).locator(x).boundingBox()));
    return { from: (bar!.y - well!.y) / well!.height, to: (bar!.y + bar!.height - well!.y) / well!.height };
  };
  await expect(meter("Reduction").locator(".readout")).toHaveText(/5\.0 dB/);
  const [level, reduction] = [await full("Level"), await full("Reduction")];
  expect(level.from, "a level of a quarter stands on the ground").toBeCloseTo(0.75, 1);
  expect(level.to).toBeCloseTo(1, 1);
  expect(reduction.from, "a reduction hangs from the top").toBeCloseTo(0, 1);
  expect(reduction.to, "5 of 20 dB").toBeCloseTo(0.25, 1);
}
test("the meters of a sound: a level rises, a reduction hangs down", metersOfASoundAreDrawn);

const TURNED = `declare name "Turned";
process = _*(hslider("Both[style:knob]", 0, -20, 20, 1) + hslider("One[style:knob]", 0, 0, 10, 1)
  + vslider("Slide", 0, 0, 100, 1));`;
/** The coloured part of a knob's scale as a share of the scale, and the side of the middle on which it lies. */
// TRLC-LINKS: REQ-SND-705
function scaleOf(knob: Locator): Promise<{ share: number; pointer: number; right: boolean | null }> {
  return knob.evaluate((e) => {
    const path = (name: string) => e.querySelector<SVGPathElement>(name)!;
    const val = path(".val");
    const long = val.getTotalLength();
    const { x, y } = path(".ptr").getPointAtLength(99);
    return {
      share: long / path(".track").getTotalLength(),
      pointer: Math.round((Math.atan2(x - 32, 32 - y) * 180) / Math.PI),
      right: long ? val.getPointAtLength(long / 2).x > 32 : null,
    };
  });
}
// TRLC-LINKS: REQ-SND-705
async function controlsAreDrawn({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(TURNED);
  const control = (name: string) => page.getByRole("slider", { name });
  await expect(control("Slide")).toBeVisible({ timeout: 20_000 });
  const [both, one, slide] = ["Both", "One", "Slide"].map(control);
  expect(await scaleOf(both), "zero in the middle").toEqual({ share: 0, pointer: expect.closeTo(0, 0), right: null });
  await both.press("End");
  expect(await scaleOf(both)).toMatchObject({ share: expect.closeTo(0.5, 2), right: true });
  await both.press("Home");
  expect(await scaleOf(both)).toMatchObject({ share: expect.closeTo(0.5, 2), right: false });
  expect((await scaleOf(one)).share, "nothing at the least").toBe(0);
  const least = (await scaleOf(one)).pointer;
  await one.press("End");
  expect(await scaleOf(one)).toEqual({ share: expect.closeTo(1, 2), pointer: -least, right: expect.any(Boolean) });
  expect(least, "the least is at the lower left").toBeLessThan(-90);
  const filled = async () => {
    const [track, bar] = await Promise.all([slide, slide.locator("i")].map((x) => x.boundingBox()));
    return bar!.width / track!.width;
  };
  expect(await filled()).toBe(0);
  await slide.press("End");
  expect(await filled()).toBeCloseTo(1, 1);
}
test("a knob and a slider show their value as a part of the scale", controlsAreDrawn);

/** Every bar beside a share, with what it says. */
// TRLC-LINKS: REQ-SND-733
async function bars(places: Locator): Promise<{ says: number; shows: number }[]> {
  const texts = await places.allInnerTexts();
  const shown = await places.evaluateAll((all) =>
    all.map((e) => {
      const [bar, full] = [".bar", ".bar i"].map((x) => e.querySelector(x)!.getBoundingClientRect().width);
      return full / bar;
    }),
  );
  return texts.map((t, i) => ({ says: Number.parseFloat(/([\d.]+)%/.exec(t)![1]) / 100, shows: shown[i] }));
}
// TRLC-LINKS: REQ-SND-733
async function sharesAreDrawn({ page }: Args): Promise<void> {
  await rig(page, []);
  await page.goto("./#/library");
  await importFile(page, BOOST);
  const row = page.locator(".snd", { has: page.locator(".size .bar") }).filter({ hasText: "Clean Boost" });
  await expect(row.first()).toBeVisible();
  const own = await bars(row.locator(".size"));
  await page.goto("./#/unit");
  const dsps = page.locator(".dspnow > *").filter({ has: page.locator(".bar") });
  await expect(dsps.first()).toBeVisible();
  const all = [...own, ...(await bars(dsps))];
  expect(all.length).toBeGreaterThanOrEqual(3);
  for (const { says, shows } of all) {
    expect(says).toBeGreaterThan(0);
    expect(shows, `a bar beside ${says * 100}%`).toBeCloseTo(says, 1);
  }
}
test("a bar is as long as the share beside it", sharesAreDrawn);
// TRLC-LINKS: REQ-SND-717, REQ-SND-719
async function printIsDrawn({ page }: Args): Promise<void> {
  await withKnownLevels(page, { pos: 0.25 });
  await open(page);
  const row = await find(page, "Tape Echo");
  const columns = (name: string) =>
    row
      .locator(`.print ${name}`)
      .evaluate((p) =>
        [...p.getAttribute("d")!.matchAll(/M([\d.]+) ([\d.]+)v([\d.]+)/g)].map((m) => m.slice(1).map(Number)),
      );
  const [all, treble] = [await columns(".lo"), await columns(".hi")];
  expect(all.length, "a column for each part of the phrase").toBe(96);
  const high = all.map(([, , v]) => v);
  expect(Math.max(...high), "the loudest is as high as the picture").toBeCloseTo(26, 0);
  expect(new Set(high).size, "loud and soft are told apart").toBeGreaterThan(10);
  expect(
    all.every(([, y, v]) => Math.abs(y + v / 2 - 14) < 0.11),
    "each stands in the middle",
  ).toBe(true);
  expect(
    treble.every(([, , v], i) => v <= high[i]),
    "the treble is a part of it",
  ).toBe(true);
  expect(
    treble.some(([, , v], i) => v < 0.9 * high[i]),
    "a dull part has less of it",
  ).toBe(true);
  await row.getByRole("button", { name: "Play Tape Echo" }).click();
  await expect(row.locator(".print .head"), "a quarter of the phrase").toHaveAttribute(
    "transform",
    "translate(30.0 0)",
  );
}
test("the print of a sound shows how loud and how bright it is, and where it plays", printIsDrawn);
// TRLC-LINKS: REQ-SND-733
async function dspsAreDrawn({ page }: Args): Promise<void> {
  await open(page);
  const full = (words: string) =>
    page
      .locator(".size", { hasText: words })
      .first()
      .locator("path")
      .evaluateAll((all) => all.map((p) => getComputedStyle(p).fill !== "none"));
  await find(page, "Rotary Speaker");
  const kinds = page.locator(".size", { has: page.locator("svg") });
  await page.getByRole("searchbox", { name: "Search sounds" }).fill("");
  await expect(kinds.first()).toBeAttached();
  expect(await full("Own DSP"), "one of two DSPs").toEqual([true, false]);
  expect(await full("Whole unit"), "both DSPs").toEqual([true, true]);
}
test("a sound that needs a DSP or the whole unit has one or two full boxes", dspsAreDrawn);
