// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A part that is taken out of its sound still is what it was: with its knobs put back it gives the same samples.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { phrase } from "../../src/audio/phrases.ts";
import { CannotLift, lift, sourceOf } from "../../src/workshop/lift.ts";
import { measure } from "../../src/workshop/measure.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { goodWithLibrary, libraryFile } from "./helpers.ts";

const LIBRARY = join(import.meta.dirname, "../../../open-sharc-sounds/library");
// TRLC-LINKS: REQ-SND-980
function liftedFrom(text: string, name: string, lanes: string | null = null): string {
  const program = parse(text);
  const d = allDefinitions(program).find((x) => x.name === name)!;
  return lift(d, sourceOf(program, libraryFile), { name: "borrowed", lanes: lanes ? { library: lanes } : null }).code;
}
const read = (file: string) => readFileSync(join(LIBRARY, `${file}.dsp`), "utf8");
// TRLC-LINKS: REQ-SND-980
async function wave(text: string): Promise<Float32Array> {
  const { spec, info } = await goodWithLibrary(text);
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: phrase("riff")! })[0].wave;
}
// TRLC-LINKS: REQ-SND-980
function mostApart(a: Float32Array, b: Float32Array): number {
  return a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);
}
const LINE = /(\/\/ "[^"]+", (-?[\d.]+) to (-?[\d.]+)[^\n]*\n\s*\w+ = [( ]*)(\([^()]*\)|[\d.]+)/g;
/** Every number that was a knob is one again. A fixed number is worked out before the sound runs and rounds
 * otherwise, which moves a slow clock a little. */
// TRLC-LINKS: REQ-SND-980
function withKnobs(code: string): string {
  let n = 0;
  const knob = (v: string, lo: string, hi: string) => `nentry("k${n++}", ${v}, ${lo}, ${hi}, 0.0001)`;
  return code
    .replace(LINE, (_, head, lo, hi, v) => head + knob(v, lo, hi))
    .replace(/= d\b|= \(d\)/g, () => `= ${knob("d", "0", "20000")}`)
    .replace(/(levelK\(n\)|duckK\(n\)|trackK) = ([\d.]+)/g, (_, a, v) => `${a} = ${knob(v, "0", "100")}`);
}
const SOUNDS = [
  ...["reverb/room", "pitch/twelve_string", "modulation/rotary_speaker", "delay/pitch_delay", "delay/grain_cloud"],
  ...["dynamics/softknee", "amp/opencrunch"],
];
describe("a part that is taken out", () => {
  // TRLC-LINKS: REQ-SND-980
  async function givesTheSameSamples(file: string): Promise<void> {
    const old = read(file);
    const now = `${withKnobs(liftedFrom(old, "process"))}\nprocess = borrowed;`;
    expect(mostApart(await wave(old), await wave(now))).toBe(0);
  }
  test.each(SOUNDS)("of %s gives the same samples when its knobs are put back", givesTheSameSamples, 60_000);
  // TRLC-LINKS: REQ-SND-980
  function saysWhatItsNumbersAre(): void {
    const code = liftedFrom(read("amp/opencrunch"), "v2", "gl");
    expect(code).toContain('// "Treble", 0 to 10: Treble of the tone network.\n    treb = 6 / 10;');
    expect(code).toContain("borrowed = gl.upX : (");
    expect(code).not.toMatch(/slider|nentry|checkbox/);
  }
  test("has numbers in place of its knobs, with their names and ranges", saysWhatItsNumbersAre);
  // TRLC-LINKS: REQ-SND-980
  function takesTheKeyAlong(): void {
    const text = 'f = hslider("freq", 220, 20, 8000, 1);\ntone = os.osc(f) * g;\ng = button("gate");\nprocess = tone;';
    expect(liftedFrom(text, "tone")).toMatch(/f = freq;[\s\S]*g = gate;|g = gate;[\s\S]*f = freq;/);
  }
  test("is told of the key by the sound that it comes to", takesTheKeyAlong);
  // TRLC-LINKS: REQ-SND-980
  function keepsItsRules(): void {
    const text = "f(0) = _;\nf(n) = f(n - 1) : *(0.5);\nhalf = f(1);\nprocess = half;";
    const code = liftedFrom(text, "half");
    expect(code.indexOf("f(0)")).toBeGreaterThan(0);
    expect(code.indexOf("f(0)")).toBeLessThan(code.indexOf("f(n)"));
  }
  test("keeps the rules of a function in their order", keepsItsRules);
  // TRLC-LINKS: REQ-SND-980
  function staysWhereItIs(): void {
    expect(() => liftedFrom("process(x) = part with { part = *(x); };", "part")).toThrow(CannotLift);
    const twice = "f(a) = part with { part = *(a); };\nprocess = f(1) : f(2);";
    expect(() => liftedFrom(twice, "part")).toThrow("is used in several ways");
  }
  test("stays where it is when it hangs on its old sound", staysWhereItIs);
});
