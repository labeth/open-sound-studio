// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { BLOCK, Instance, type Program as Sound } from "../../src/audio/instance.ts";
import { SyntaxFault } from "../../src/workshop/lexer.ts";
import { parse } from "../../src/workshop/parse.ts";
import { accepted, readings, type Spot, spots, withProbes } from "../../src/workshop/probe.ts";
import { definitionsOf } from "../../src/workshop/tree.ts";
import { beginning, goodWithLibrary as built } from "./helpers.ts";
import { bracketed } from "./written.ts";

const LIBRARY = join(import.meta.dirname, "../../../open-sharc-sounds/library");
const FILES = readdirSync(LIBRARY, { recursive: true }).map(String);
const read = (name: string) => readFileSync(join(LIBRARY, name), "utf8");
const TUTORIAL = `import("stdfaust.lib");
freq = hslider("freq", 220, 50, 1000, 0.01);
gate = button("gate");
cutoff = hslider("cutoff[unit:Hz]", 2000, 100, 8000, 1) : si.smoo;
env = en.adsr(0.01, 0.2, 0.6, 0.4, gate);
osc = os.sawtooth(freq) + os.sawtooth(freq * 1.005) : /(2);
echo(t, g) = + ~ (@(int(t * ma.SR)) : *(g) : fi.lowpass(1, 3000));
voice = osc : fi.resonlp(cutoff * (0.3 + 0.7 * env), 2, 1) : *(env);
process = voice <: _, echo(0.3, 0.5) :> *(0.5) <: _, _;
`;
const SOUNDS: [string, string][] = [
  ["a tutorial program", TUTORIAL],
  ...["drive/roundfuzz", "delay/tape_echo", "modulation/four_stage_phaser", "keys/harpsichord", "reverb/room"].map(
    (n): [string, string] => [n, read(`${n}.dsp`)],
  ),
  ["the first guitar sound", beginning("guitar")],
  ["the first instrument", beginning("keys")],
];
const LENGTH = 200 * BLOCK;
/** A tone at a guitar's level. */
const tone = (f: number, level: number) => (n: number) => level * Math.sin((2 * Math.PI * f * n) / 48000);
/** Half a tone and then silence, through a program: its outputs one behind another. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-967
function played(p: Sound): Float32Array[] {
  const x = new Instance(p, 48000);
  const outs = x.outs.map(() => new Float32Array(LENGTH));
  const wave = tone(220, 0.3);
  for (let at = 0; at < LENGTH; at += BLOCK) {
    const input = Float32Array.from({ length: BLOCK }, (_, i) => (at < LENGTH / 2 ? wave(at + i) : 0));
    x.run(input, input);
    x.outs.forEach((o, c) => outs[c].set(o, at));
  }
  return outs;
}
/** The largest difference, against the highest sample. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-967
function apart(a: Float32Array[], b: Float32Array[]): number {
  const top = Math.max(1e-6, ...a.map((o) => o.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
  return Math.max(...a.map((o, c) => o.reduce((m, x, i) => Math.max(m, Math.abs(x - b[c][i])), 0))) / top;
}

describe("a written program", () => {
  // TRLC-LINKS: REQ-SND-966
  function everyFileIsRead(): void {
    const all = FILES.filter((n) => /\.(dsp|lib)$/.test(n));
    expect(all.length).toBeGreaterThan(200);
    for (const n of all) expect(definitionsOf(parse(read(n)).body).length, n).toBeGreaterThan(0);
  }
  test("is read, for every sound and file of the library", everyFileIsRead);
  // TRLC-LINKS: REQ-SND-966
  async function asTheCompilerReadsIt(_: string, text: string): Promise<void> {
    const again = bracketed(text, parse(text).body);
    const [a, b] = [await built(text), await built(again)];
    expect(apart(played(a.spec.main), played(b.spec.main))).toBeLessThan(1e-4);
  }
  test.each(SOUNDS)("is read as the compiler reads it: %s", asTheCompilerReadsIt);
  // TRLC-LINKS: REQ-SND-966
  function definitionsBelongToTheWholeRow(row: string): void {
    const [d] = definitionsOf(parse(`process = ${row} with { x = 1; };`).body);
    expect(d.body.t).toBe("with");
  }
  test.each(["a : b", "a <: b", "a : b <: c", "a , b :> c", "a ~ b", "a + b"])(
    "gives the definitions behind %s to all of it",
    definitionsBelongToTheWholeRow,
  );
  // TRLC-LINKS: REQ-SND-966
  function saysWhereItEnds(text: string, at: number, says: RegExp): void {
    let fault: unknown;
    try {
      parse(text);
    } catch (e) {
      fault = e;
    }
    expect(fault).toBeInstanceOf(SyntaxFault);
    expect((fault as SyntaxFault).at).toBe(at);
    expect((fault as SyntaxFault).message).toMatch(says);
  }
  test.each<[string, number, RegExp]>([
    ["process = _ : ;", 14, /A part is expected here, not ;/],
    ["process = (_ , _;", 16, /\) is expected here/],
    ["process = 3 $ 4;", 12, /does not know the sign \$/],
    ["process = _", 11, /the end of the text/],
  ])("that cannot be read says where: %s", saysWhereItEnds);
});

/** A program with all the probes that Faust takes. */
// TRLC-LINKS: REQ-SND-967
async function pierced(
  text: string,
): Promise<{ at: Spot[]; spec: Awaited<ReturnType<typeof built>>["spec"]; refused: string[] }> {
  const all = spots(parse(text));
  const compiles = (at: Spot[]) =>
    built(withProbes(text, at)).then(
      () => true,
      () => false,
    );
  const at = await accepted(all, compiles);
  const { spec } = await built(withProbes(text, at));
  return { at, spec, refused: all.filter((s) => !at.includes(s)).map((s) => text.slice(s.from, s.to)) };
}
describe("a probe", () => {
  // TRLC-LINKS: REQ-SND-967
  async function changesNothing(_: string, text: string): Promise<void> {
    const [a, b] = [await built(text), await pierced(text)];
    // only lists of numbers are refused
    expect(b.refused.filter((x) => !/^(walls|\(?521, .*)$/.test(x))).toEqual([]);
    const all = readings(b.spec.main.meters!);
    expect(all.length).toBeGreaterThan(8);
    const main = { ...b.spec.main, probes: { index: all.map((r) => r.index), keyed: all.map(() => false) } };
    const [plain, run] = [played(a.spec.main), played(main)];
    expect(apart(plain, run)).toBeLessThan(1e-3);
    expect(run.every((o) => o.every(Number.isFinite))).toBe(true);
  }
  test.each(SOUNDS)("changes nothing in %s", changesNothing);
  // TRLC-LINKS: REQ-SND-967
  async function carriesWhatIsOnTheWire(): Promise<void> {
    const text = "process = _ <: *(2), @(3) : + : max(0.1);";
    const at = spots(parse(text));
    const { spec } = await built(withProbes(text, at));
    const all = readings(spec.main.meters!);
    const run = played({ ...spec.main, probes: { index: all.map((r) => r.index), keyed: all.map(() => false) } }).slice(
      1,
    );
    const of = (part: string, entry = false) => {
      const s = at.find((x) => text.slice(x.from, x.to) === part && x.entry === entry)!;
      return run[all.findIndex((r) => r.spot === s.id)];
    };
    const wave = tone(220, 0.3);
    for (const n of [40, 333, 1000]) {
      expect(of("*(2)")[n]).toBeCloseTo(2 * wave(n), 5);
      expect(of("@(3)")[n]).toBeCloseTo(wave(n - 3), 5);
      expect(of("+")[n]).toBeCloseTo(2 * wave(n) + wave(n - 3), 5);
      expect(of("_ <: *(2), @(3) : + : max(0.1)", true)[n]).toBeCloseTo(wave(n), 5);
    }
    const plus = at.find((x) => text.slice(x.from, x.to) === "+")!;
    expect(all.find((r) => r.spot === plus.id)).toMatchObject({ inputs: 2, outputs: 1 });
  }
  test("carries what is on its wire", carriesWhatIsOnTheWire);
  // TRLC-LINKS: REQ-SND-967
  async function isSafeForTheEar(): Promise<void> {
    const text = "process = *(1000) : *(0.001);";
    const at = spots(parse(text));
    const { spec } = await built(withProbes(text, at));
    const loud = readings(spec.main.meters!).find((r) => text.slice(at[r.spot].from, at[r.spot].to) === "*(1000)")!;
    const [out, ...more] = played({ ...spec.main, probes: { index: [loud.index], keyed: [false], alone: 1 } });
    expect(more).toEqual([]);
    expect(Math.max(...out)).toBeCloseTo(0.7, 5);
    expect(Math.min(...out)).toBeCloseTo(-0.7, 5);
  }
  test("gives the ear one wire alone, and never too loud", isSafeForTheEar);
});
