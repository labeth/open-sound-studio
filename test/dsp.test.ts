// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { Chain, ModuleNode, type ModuleSpec } from "../src/audio/dsp.ts";
import { BLOCK } from "../src/audio/instance.ts";
import type { Phrase } from "../src/audio/messages.ts";
import { DEFAULT_SOURCE, phrase, type SourceId } from "../src/audio/phrases.ts";
import { COLUMNS, readPrint, render, renderPrint } from "../src/audio/print.ts";
import { CLASSES, type SoundClass } from "../src/lib/ohx.ts";
import { good, node, samples } from "./helpers.ts";

/** The largest sample of a sound that plays the phrase of its kind. */
// TRLC-LINKS: REQ-SND-711
function peak(n: ModuleNode, id: Parameters<typeof phrase>[0], blocks: number): number {
  let m = 0;
  for (const { l, r } of render(new Chain([n]), phrase(id), blocks))
    m = Math.max(m, ...l.map(Math.abs), ...r.map(Math.abs));
  return m;
}
describe("module runtime", () => {
  // TRLC-LINKS: REQ-SND-708
  async function aParameterRampsForAsLongAsInTheUnit(): Promise<void> {
    const n = await node('process = hslider("a", 0, 0, 1, 0.01);');
    n.setParam(0, 1);
    // The unit's engine makes 31 steps of the 20 ms that its application asks for.
    const steps = Array.from({ length: 31 }, (_, i) => (i + 1) / 31);
    samples(n, 32, 31).forEach((x, i) => expect(x).toBeCloseTo(steps[i] ?? 1, 5));
  }
  test("a parameter ramps for as long as in the unit", aParameterRampsForAsLongAsInTheUnit);
  // TRLC-LINKS: REQ-SND-708
  async function aChoiceJumps(): Promise<void> {
    const n = await node("process = nentry(\"a[style:menu{'A':0;'B':1}]\", 0, 0, 1, 1);");
    n.setParam(0, 1);
    expect(samples(n, 1)).toEqual([1]);
  }
  test("a choice jumps", aChoiceJumps);
  // TRLC-LINKS: REQ-SND-708, REQ-SND-749
  async function aMonoSoundRunsForEachSide(): Promise<void> {
    const { spec } = await good('process = _ * hslider("a[smooth:0]", 1, 0, 9, 1) : + ~ _;'); // it adds up what comes in
    const input = { l: new Float32Array(BLOCK).fill(1), r: new Float32Array(BLOCK).fill(3) };
    const last = (twice: boolean) => {
      const n = new ModuleNode(spec, 48000, { values: [2], twice });
      n.process(input);
      return [n.out.l[BLOCK - 1], n.out.r[BLOCK - 1]];
    };
    expect(last(true)).toEqual([2 * BLOCK, 6 * BLOCK]);
    expect(last(false)).toEqual([4 * BLOCK, 4 * BLOCK]); // the mean of both
  }
  test("a mono sound runs for each side of a stereo signal, or once for their mean", aMonoSoundRunsForEachSide);
  // TRLC-LINKS: REQ-SND-940
  async function aControlFollowsItsController(): Promise<void> {
    const n = await node(`declare nvoices "2";
      process = 0 * hslider("freq", 0, 0, 1, 1) * button("gate");
effect = + (hslider("Press[smooth:0][midi:ctrl 11]", 1, 1, 5, 1) + 10 * checkbox("Foot[midi:ctrl 64]"));`);
    n.event({ t: "control", n: 11, value: 0.5 });
    n.event({ t: "control", n: 12, value: 1 });
    expect(samples(n, 1)).toEqual([3]);
    n.event({ t: "sustain", on: true });
    expect(samples(n, 1)).toEqual([13]);
  }
  test("a control follows its MIDI controller over its whole range", aControlFollowsItsController);
  // TRLC-LINKS: REQ-SND-710
  async function aDrumKeyIsTheVelocityForOneBlockAndNotAControl(): Promise<void> {
    const source = 'process = button("k[midi:key 36][hidden:1]");';
    expect((await good(source)).info.params).toHaveLength(0);
    const n = await node(source);
    n.event({ t: "on", note: 36, vel: 0.5 });
    expect(samples(n, 4)).toEqual([0.5, 0, 0, 0]);
  }
  test("a drum key is the velocity for one block, and not a control", aDrumKeyIsTheVelocityForOneBlockAndNotAControl);
  // TRLC-LINKS: REQ-SND-709
  async function aVoiceThatStartsAgainGetsGate0ForOneBlock(): Promise<void> {
    const n = await node('declare nvoices "1"; process = hslider("freq", 440, 20, 20000, 1) * 0 + button("gate");');
    const seen = (["on60", "on64", "off64", "off60"] as const).flatMap((e, i) => {
      n.event(
        e.startsWith("on") ? { t: "on", note: Number(e.slice(2)), vel: 1 } : { t: "off", note: Number(e.slice(3)) },
      );
      return samples(n, i < 3 ? 3 : 1);
    });
    expect(seen).toEqual([1, 1, 1, 0, 1, 1, 0, 1, 1, 0]);
  }
  test("a voice that starts again gets gate 0 for one block", aVoiceThatStartsAgainGetsGate0ForOneBlock);
  // TRLC-LINKS: REQ-SND-704
  async function tempoIsHiddenAndWrittenByTheChain(): Promise<void> {
    const source = 'process = nentry("tempo[hidden:1][unit:bpm]",120,20,300,0.1), hslider("x",0,0,1,0.1) : attach;';
    const { info } = await good(source);
    expect(info.params.find((p) => p.tempo)?.label).toBe("tempo");
    expect(info.ui.pages.flatMap((p) => p.items).map((i) => i.label)).toEqual(["x"]);
    const n = await node(source);
    new Chain([n]).tempo(90);
    expect(samples(n, 1, 31)).toEqual([90]);
  }
  test("tempo is hidden and written by the chain", tempoIsHiddenAndWrittenByTheChain);
  /** Left samples of blocks in which one goes in. */
  // TRLC-LINKS: REQ-SND-708
  function answers(n: ModuleNode, blocks: number): number[][] {
    const one = { l: new Float32Array(32).fill(1), r: new Float32Array(32).fill(1) };
    return Array.from({ length: blocks }, () => {
      n.process(one);
      return [...n.out.l];
    });
  }
  // TRLC-LINKS: REQ-SND-708
  async function aBypassedEffectFadesToTheInput(): Promise<void> {
    const n = await node("process = _*3;");
    expect(answers(n, 1).flat()).toEqual(Array(32).fill(3));
    n.on = false;
    const seen = answers(n, 16).flat(); // 15 blocks from 3 to 1
    for (const i of [0, 100, 479, 500]) expect(seen[i]).toBeCloseTo(3 - 2 * Math.min(1, i / 480), 4);
  }
  test("a bypassed effect fades to the input in 15 blocks", aBypassedEffectFadesToTheInput);
  const TAIL = "process = _ : + ~ *(0.9);";
  // TRLC-LINKS: REQ-SND-708
  async function anEffectStartsAgainWithoutItsTail(): Promise<void> {
    const n = await node(TAIL);
    answers(n, 50);
    n.on = false;
    answers(n, 20);
    n.on = true;
    // (the first sample of a new start would be 1, that of the old tail nearly 10)
    const inside = answers(n, 15).at(-1)![31];
    const fresh = await node(TAIL);
    expect(inside).toBeCloseTo(answers(fresh, 15).at(-1)![31], 0);
    expect(n.on).toBe(true);
  }
  test("an effect that was off starts again without its tail", anEffectStartsAgainWithoutItsTail);
  // TRLC-LINKS: REQ-SND-708
  async function aDelayRingsOut(): Promise<void> {
    const rest = async (cls: string) => {
      const n = await node(`declare helix_class "${cls}"; process = _ : + ~ *(0.9999);`);
      answers(n, 100);
      n.on = false;
      return answers(n, 20).at(-1)![31];
    };
    expect(await rest("drive")).toBe(1);
    expect(await rest("delay")).toBeGreaterThan(100);
    expect(await rest("reverb")).toBeGreaterThan(100);
  }
  test("a delay and a reverb ring out when they are switched off", aDelayRingsOut);
});
// TRLC-LINKS: REQ-SND-717
async function aPrintHasTwoMarksForEachColumnAndIsLoudestWhereTheSoundIs(): Promise<void> {
  const cols = readPrint(renderPrint((await good("process = _;")).spec, phrase("tone")));
  expect(cols).toHaveLength(COLUMNS);
  expect(Math.max(...cols.map((c) => c.h))).toBe(1);
}
test(
  "a print has two marks for each column, and is loudest where the sound is",
  aPrintHasTwoMarksForEachColumnAndIsLoudestWhereTheSoundIs,
);
// TRLC-LINKS: REQ-SND-717
async function aSoundThatMakesNoNumbersIsAnError(): Promise<void> {
  const { spec } = await good("process = _ : log;");
  expect(() => renderPrint(spec, phrase("tone"))).toThrow(/not numbers/);
}
test("a sound that makes no numbers is an error", aSoundThatMakesNoNumbersIsAnError);
/** Both sides of a template that plays the phrase of its kind. A chain fills the same two arrays for every block. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-704
function played(spec: ModuleSpec, id: SourceId, values: number[]): number[] {
  const chain = new Chain([new ModuleNode(spec, 48000, { values })]);
  const out: number[] = [];
  for (const o of render(chain, material(id), 6000)) out.push(...o.l, ...o.r);
  return out;
}
/** The phrase, with sides that differ: some controls work on the difference. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-704
function material(id: SourceId): Phrase {
  const p = phrase(id);
  return p?.t === "audio" ? { ...p, right: p.left.map((v) => -0.5 * v) } : p!;
}
/** The controls that do nothing from these values on. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-704
function silentAt(spec: ModuleSpec, id: SourceId, values: number[]): string[] {
  const first = played(spec, id, values);
  const without = spec.info.params.filter((p, at) => {
    const to = values[at] === p.max ? p.min : p.max;
    return !played(spec, id, values.with(at, to)).some((x, i) => Math.abs(x - first[i]) > 1e-4);
  });
  return without.filter((p) => !p.tempo).map((p) => p.label);
}
describe("templates", () => {
  // TRLC-LINKS: REQ-SND-703
  async function compilesWithoutRemarksSoundsAndStaysBelowFullScale(
    cls:
      | "drive"
      | "amp"
      | "cab"
      | "dynamics"
      | "eq"
      | "modulation"
      | "delay"
      | "reverb"
      | "pitch"
      | "synth"
      | "keys"
      | "drums"
      | "utility",
  ): Promise<void> {
    const { info, spec } = await good(readFileSync(new URL(`../src/templates/${cls}.dsp`, import.meta.url), "utf8"));
    expect(info).toMatchObject({ cls, problems: [] });
    const m = peak(new ModuleNode(spec, 48000), DEFAULT_SOURCE[cls], 6000);
    expect(m).toBeGreaterThan(0.05);
    expect(m).toBeLessThan(1);
  }
  // TRLC-LINKS: REQ-SND-703, REQ-SND-704
  async function eachControlIsHeard(cls: Exclude<SoundClass, "midi">): Promise<void> {
    const { info, spec } = await good(readFileSync(new URL(`../src/templates/${cls}.dsp`, import.meta.url), "utf8"));
    // One that shapes another, such as the frequency of a boost of 0 dB, is heard once that is turned up.
    const turned = info.params.map((p) => (p.integer ? p.max : (p.def + p.max) / 2));
    const again = silentAt(spec, DEFAULT_SOURCE[cls], turned);
    const silent = silentAt(
      spec,
      DEFAULT_SOURCE[cls],
      info.params.map((p) => p.def),
    );
    expect(silent.filter((x) => again.includes(x))).toEqual([]);
  }
  test.each(CLASSES.filter((c) => c !== "midi"))("%s: each control changes the sound", eachControlIsHeard);
  test.each(CLASSES.filter((c) => c !== "midi"))(
    "%s compiles without remarks, sounds, and stays below full scale",
    compilesWithoutRemarksSoundsAndStaysBelowFullScale,
  );
});
