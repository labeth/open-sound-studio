// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The preview against the unit's builder (CTRL-SND-FAUST-COMPARE): one version of Faust, and the
// same sound from both. FAUST names the compiler of the builder.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { Chain, ModuleNode } from "../src/audio/dsp.ts";
import { BLOCK } from "../src/audio/instance.ts";
import { phrase } from "../src/audio/phrases.ts";
import { render } from "../src/audio/print.ts";
import { setDeclares } from "../src/lib/source.ts";
import { loadFaust } from "../tools/copy-faust.mjs";
import { BUILD_MS, describeWithBuilder, SOUNDC, wholeText } from "./builder.ts";
import { good } from "./helpers.ts";
import { readWav, writeWav } from "./wav.ts";

/** Where soundc finds it too (crates/soundc/src/native.rs). */
const FAUST =
  process.env.FAUST ?? join(import.meta.dirname, "../../open-sharc-toolchain/target/faust-sir/bin/faust");
const RATE = 48000;
const BLOCKS = 3000;
/**
 * Largest difference, as a share of the level of the sound: 0.0001 is -80 dB. Both programs compute
 * in single precision, whose rounding is about -140 dB for one operation, but not with the same
 * operations: the page has the sine and power functions of JavaScript, the unit has approximations
 * of its own. The differences add up in feedback; a delay that repeats for long comes to -100 dB.
 */
const TOLERANCE = 0.0001;

type Note = [note: number, vel: number, start: number, length: number];
interface Case {
  file: string;
  set: Record<string, number>;
  /** Note, velocity, start and length in seconds; without it the sound gets a phrase as its input. */
  note?: Note;
}
const CASES: [string, Case][] = [
  [
    "a filter",
    {
      file: "../../open-sharc-sounds/library/eq/parametric.dsp",
      set: { "Mid 1 Gain": 9, "Mid 1 Freq": 900, "Low Cut": 80 },
    },
  ],
  [
    "a delay with modulation",
    { file: "../../open-sharc-sounds/library/delay/bucket_delay.dsp", set: { Feedback: 60 } },
  ],
  [
    "an instrument with voices",
    { file: "../../open-sharc-sounds/library/synth/twin.dsp", set: { Cutoff: 2000 }, note: [57, 0.8, 0, 1] },
  ],
];
/** What the page fills in when a template becomes a sound. */
const DECLARES = { author: "Test", helix_module: "org.test.compare" };
const dir = mkdtempSync(join(tmpdir(), "studio-compare-"));
afterAll(() => rmSync(dir, { recursive: true }));

// TRLC-LINKS: REQ-SND-701
function run(program: string, ...args: string[]): string {
  return execFileSync(program, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, FAUST },
  });
}
/** Presses and lets go of the key at the blocks where soundc does. */
// TRLC-LINKS: REQ-SND-709
function press(chain: Chain, [note, vel, start, length]: Note, block: number): void {
  const at = (seconds: number) => Math.floor((seconds * RATE) / BLOCK);
  if (block === at(start)) chain.event({ t: "on", note, vel });
  if (block === at(start + length)) chain.event({ t: "off", note });
}
/** The left side of what a chain makes of the phrase, or of the note. */
// TRLC-LINKS: REQ-SND-701
function record(chain: Chain, note?: Note): Float32Array {
  const all = new Float32Array(BLOCKS * BLOCK);
  if (note) press(chain, note, 0);
  let block = 0;
  for (const { l } of render(chain, note ? null : phrase("tone"), BLOCKS)) {
    all.set(l, BLOCK * block++);
    if (note) press(chain, note, block);
  }
  return all;
}
// TRLC-LINKS: REQ-SND-701
async function inPreview(source: string, { set, note }: Case): Promise<Float32Array> {
  const { info, spec } = await good(source);
  expect(info.params.map((p) => p.label)).toEqual(expect.arrayContaining(Object.keys(set)));
  // As its first values, so that nothing glides to them: soundc sets them before the first block.
  const params = info.params.map((p) => ({ ...p, def: set[p.label] ?? p.def }));
  const node = new ModuleNode({ ...spec, info: { ...spec.info, params } }, RATE);
  return record(new Chain([node]), note);
}
// TRLC-LINKS: REQ-SND-701
function inBuilder(source: string, { set, note }: Case): Float32Array {
  const [file, input, output] = ["sound.dsp", "in.wav", "out.wav"].map((f) => join(dir, f));
  writeFileSync(file, source);
  writeFileSync(input, writeWav(note ? new Float32Array(BLOCKS * BLOCK) : record(new Chain([]))));
  const sets = Object.entries(set).flatMap(([label, v]) => ["--set", `${label}=${v}`]);
  const notes = note ? ["--note", note.join(":")] : [];
  run(SOUNDC, "render", file, "-i", input, "-o", output, ...sets, ...notes);
  return readWav(readFileSync(output)).l;
}
// TRLC-LINKS: REQ-SND-701
function rms(x: Float32Array): number {
  return Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
}

describeWithBuilder(() => {
  // ENGMODEL-LINKS: CTRL-SND-FAUST-COMPARE
  // TRLC-LINKS: REQ-SND-701
  async function useOneVersionOfFaust(): Promise<void> {
    const native = /Version (\S+)/i.exec(run(FAUST, "--version"))?.[1];
    expect(native).toMatch(/^\d+\.\d+/);
    expect((await loadFaust()).version).toBe(native);
  }
  test("use one version of Faust", useOneVersionOfFaust);
  // ENGMODEL-LINKS: CTRL-SND-FAUST-COMPARE
  // TRLC-LINKS: REQ-SND-701
  async function useTheSameLibraries(): Promise<void> {
    const other: string[] = [];
    (await loadFaust()).patchLibraries((file: string, text: string) => {
      if (text !== readFileSync(join(FAUST, "../../share/faust", file), "utf8")) other.push(file);
      return text;
    });
    expect(other).toEqual([]);
  }
  test("use the same Faust libraries", useTheSameLibraries);
  // ENGMODEL-LINKS: CTRL-SND-FAUST-COMPARE
  // TRLC-LINKS: REQ-SND-701, REQ-SND-708, REQ-SND-709
  async function makeTheSameSoundOf(name: string, c: Case): Promise<void> {
    const text = setDeclares(readFileSync(join(import.meta.dirname, c.file), "utf8"), DECLARES);
    const source = await wholeText(text);
    const wet = await inPreview(source, c);
    const unit = inBuilder(source, c);
    const difference = rms(wet.map((x, i) => x - unit[i])) / rms(wet);
    console.log(`${name}: ${(20 * Math.log10(difference)).toFixed(1)} dB`);
    expect(rms(wet)).toBeGreaterThan(0.001);
    expect(difference).toBeLessThan(TOLERANCE);
  }
  test.each(CASES)("make the same sound of %s", { timeout: BUILD_MS }, makeTheSameSoundOf);
});
