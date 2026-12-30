// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page against the unit: a sound that plays a file of the player's, in the preview's engine and on the
// simulated unit with the real engine image (library/test/on_unit.py). They need emcc, the unit's builder
// (SOUNDC), dsp-render (DSP_RENDER) and the engine image (ENGINE_LDR): without them they are skipped on a
// developer's computer, and fail in CI.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { BLOCK, Instance, type Item } from "../src/audio/instance.ts";
import { modelIn } from "../src/lib/amp.ts";
import { infoFromC } from "../src/lib/source.ts";
import { compileC, hasEmcc } from "../tools/csound.mjs";
import { BUILD_MS } from "./builder.ts";

const TOOLS = ["SOUNDC", "DSP_RENDER", "ENGINE_LDR"].every((name) => process.env[name]) && hasEmcc();
if (process.env.CI && !TOOLS) throw new Error("SOUNDC, DSP_RENDER, ENGINE_LDR and emcc are needed.");
const ROOT = join(import.meta.dirname, "../../open-sharc-sounds");
const RATE = 48000;
/** A pause, in which the unit loads the file and its filters come to rest, then a chord that decays. */
const PAUSE = RATE / 5;
const CHORD = [110, 220.3, 331, 1510];
/** A step of the converters is half of it: a sample is a whole number of steps at the level inside the unit too. */
const FULL = 2 ** 22;
const sent = Float32Array.from({ length: 2 * PAUSE + 1600 }, (_, i) => {
  const t = Math.max(0, i - PAUSE) / RATE;
  const y = CHORD.reduce((sum, f) => sum + 0.02 * Math.sin(2 * Math.PI * f * t), 0) * Math.exp(-4 * t);
  return Math.round(y * FULL) / FULL;
});
/** The most samples that the converters and the engine are late. */
const LATE = 600;

/**
 * The largest share of the energy that may differ. For a model it is the bound of REQ-SND-102: the kernels
 * divide with an estimate that the hardware does not publish and the page divides exactly, and with any
 * estimate the manual allows, the output moves by less than this (crates/sound-ref/tests/tanh_seed.rs).
 */
const ANY_DIVISION = 1e-6;
/**
 * For a response of n taps it is the rounding of n sums in single precision, each by half a unit in the last
 * place at most, all in one direction: the same bound for a sum in any order, so for the accelerator too.
 */
const roundings = (n: number) => (n * 2 ** -24) ** 2;
/**
 * The cabinet has a low cut at 20 Hz behind the response: y[n] = ... - a1 y[n-1] - a2 y[n-2], with a1 near -2
 * and a2 near 1. The cosine and the division each round a1 by up to 2^-24 and a2 by up to 2^-25, in the page
 * and in the unit, so the two filters may differ by 2^-22 in a1 and 2^-23 in a2. That is little, but at 20 Hz
 * the poles are so near to 1 that it can be measured. What it does to a sound y is exactly
 * the difference e[n] = da1 y[n-1] + da2 y[n-2] - a1 e[n-1] - a2 e[n-2], so here is its share in y.
 */
// TRLC-LINKS: REQ-SND-783
function lowCutRoundings(y: Float32Array): number {
  const w = (2 * Math.PI * 20) / RATE;
  const alpha = Math.sin(w) / Math.SQRT2;
  const [a1, a2] = [(-2 * Math.cos(w)) / (1 + alpha), (1 - alpha) / (1 + alpha)];
  let [e1, e2, differs, whole] = [0, 0, 0, 0];
  for (let i = PAUSE; i < y.length; i++) {
    [e1, e2] = [2 ** -22 * y[i - 1] + 2 ** -23 * y[i - 2] - a1 * e1 - a2 * e2, e1];
    differs += e1 ** 2;
    whole += y[i] ** 2;
  }
  return differs / whole;
}

/**
 * The bounds above are the worst that can be right. A real fault can be smaller, so each case also has the share that
 * was measured on 24 December 2026, and fails from ten times of that on: it is to be looked at then, not to be raised.
 */
const MEASURED: Record<string, number> = {
  "light-amp-nano": 1.61e-9,
  "light-amp-feather": 9.33e-10,
  "clean-amp-4x7-2x3": 2.13e-9,
  "cab/ircab 400": 1.61e-7,
  "cab/ircab 1920": 4.16e-8,
  "reverb/irverb 9600": 1.99e-9,
};
// TRLC-LINKS: REQ-SND-783, REQ-SND-787
function expectNear(name: string, found: number, bound: number): void {
  expect(found, `${name}: the worst that can be right`).toBeLessThan(bound);
  expect(found, `${name}: ten times what was measured`).toBeLessThan(10 * MEASURED[name]);
}

const dir = mkdtempSync(join(tmpdir(), "studio-unit-"));
afterAll(() => rmSync(dir, { recursive: true }));
// TRLC-LINKS: REQ-SND-787
function store(name: string, x: Float32Array): string {
  writeFileSync(join(dir, name), new Uint8Array(x.buffer));
  return join(dir, name);
}
// TRLC-LINKS: REQ-SND-787
function floatsOf(path: string): Float32Array {
  return new Float32Array(new Uint8Array(readFileSync(path)).buffer);
}

/** What the page plays. */
// TRLC-LINKS: REQ-SND-783, REQ-SND-787
function onPage(sound: string, item: Item): { y: Float32Array; sides: number } {
  const path = join(ROOT, "library", `${sound}.c`);
  const info = infoFromC(readFileSync(path, "utf8"), readFileSync(path.replace(/c$/, "ui.json"), "utf8"));
  const { code, shape } = compileC(path, 0, info);
  const program = new Instance({ ...shape.main, code }, RATE, item);
  program.set(0, 1);
  const y = new Float32Array(sent.length);
  for (let at = 0; at < y.length; at += BLOCK) {
    const x = sent.subarray(at, at + BLOCK);
    program.run(x, x);
    y.set(program.out(0), at);
  }
  return { y, sides: shape.main.nIn };
}
/** The level at which the converters of the simulated unit hear it, from the one place that explains it. */
// TRLC-LINKS: REQ-SND-783, REQ-SND-787
function heardAt(): number {
  const ask = ["-c", "import on_unit; print(on_unit.HEARD)"];
  return Number(execFileSync("python3", ask, { cwd: join(ROOT, "library/test"), encoding: "utf8" }));
}
/** What the unit plays, with the file as it takes it; both sides are given as they are inside the unit. */
// TRLC-LINKS: REQ-SND-783, REQ-SND-787
function onUnit(sound: string, sides: number, { kind, path }: { kind: number; path: string }): Float32Array {
  const [heard, source] = [join(dir, "heard.f32"), join(ROOT, "library", `${sound}.c`)];
  const script = join(ROOT, "library/test/on_unit.py");
  const level = heardAt();
  const into = store(
    "sent.f32",
    sent.map((v) => v * level),
  );
  const options = [`--kind=${kind}`, ...(sides === 2 ? ["--stereo"] : [])];
  execFileSync("python3", [script, ...options, source, path, into, heard], { stdio: "pipe" });
  return floatsOf(heard).map((v) => v / level);
}
/** The energy of the chord in y, and of what differs from it in the unit's sound at a delay. */
// TRLC-LINKS: REQ-SND-787
function share(y: Float32Array, unit: Float32Array, delay: number): number {
  let [differs, whole] = [0, 0];
  for (let i = PAUSE; i < y.length - 2 * LATE; i++) {
    differs += (unit[i + delay] - y[i]) ** 2;
    whole += y[i] ** 2;
  }
  return differs / whole;
}
/** The share at the delay that fits best. */
// TRLC-LINKS: REQ-SND-787
function apart(y: Float32Array, unit: Float32Array): number {
  expect(y.reduce((a, v) => Math.max(a, Math.abs(v)), 0)).toBeLessThan(1); // the converters would clip it
  return Math.min(...Array.from({ length: LATE }, (_, delay) => share(y, unit, delay)));
}

describe.runIf(TOOLS)("the page and the unit", () => {
  const convert = (name: string) => {
    const path = join(dir, `${name}.ohm`);
    const model = join(ROOT, "crates/sound-bench/models", `${name}.nam`);
    const args = ["run", "-q", "--release", "-p", "soundconv", "--", "model", model, "-o", path];
    execFileSync("cargo", [...args, "--licence", "GPL-3.0-or-later"], { cwd: ROOT, stdio: "pipe" });
    return path;
  };
  // TRLC-LINKS: REQ-SND-787
  function sameAmplifier(name: string): void {
    const path = convert(name);
    const data = modelIn({ name, bytes: new Uint8Array(readFileSync(path)) });
    const { y, sides } = onPage("amp/capture", { kind: 2, data });
    const unit = onUnit("amp/capture", sides, { kind: 2, path });
    expectNear(name, apart(y, unit), ANY_DIVISION);
    // The comparison sees two weights of the first layer that changed places.
    const first = data.length - 1 - weightsIn(data);
    const wrong = data.slice();
    [wrong[first + 10], wrong[first + 11]] = [data[first + 11], data[first + 10]];
    expect(apart(onPage("amp/capture", { kind: 2, data: wrong }).y, unit)).toBeGreaterThan(ANY_DIVISION);
  }
  test.each(["light-amp-nano", "light-amp-feather", "clean-amp-4x7-2x3"])(
    "play the model %s alike",
    { timeout: 2 * BUILD_MS },
    sameAmplifier,
  );

  // TRLC-LINKS: REQ-SND-783
  function sameResponse(sound: string, taps: number, lowCut: boolean): void {
    const data = Float32Array.from({ length: taps }, (_, i) => ((i * 7919) % 201) * 0.002 * Math.exp((-6 * i) / taps));
    const { y, sides } = onPage(sound, { kind: 1, data });
    const unit = onUnit(sound, sides, { kind: 1, path: store("response.f32", data) });
    // Errors add as amplitudes.
    const bound = (roundings(taps) ** 0.5 + (lowCut ? lowCutRoundings(y) ** 0.5 : 0)) ** 2;
    expectNear(`${sound} ${taps}`, apart(y, unit), bound);
    // The comparison sees eight samples that are missing in the response.
    const gap = data.slice().fill(0, taps / 8, taps / 8 + 8);
    expect(apart(onPage(sound, { kind: 1, data: gap }).y, unit)).toBeGreaterThan(bound);
  }
  test.each([
    ["cab/ircab", 400, true],
    ["cab/ircab", 1920, true],
    ["reverb/irverb", 9600, false],
  ])("play a response alike: %s with %i taps", { timeout: 2 * BUILD_MS }, sameResponse);
});
/** The number of weights in a model as the page takes it: what follows the shape, without the scale. */
// TRLC-LINKS: REQ-SND-787
function weightsIn(data: Float32Array): number {
  let at = 3;
  for (let left = data[2]; left > 0; left--) at += 5 + data[at + 4];
  return data.length - 1 - at;
}
