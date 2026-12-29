// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Instruments as Faust programs are commonly written elsewhere. The programs are those of the unit's builder
// (crates/soundc/tests/web.rs), and so are the values: the page and the unit play the same.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { Chain, type ModuleNode } from "../src/audio/dsp.ts";
import { render } from "../src/audio/print.ts";
import type { NoteEvent } from "../src/audio/voices.ts";
import { namesOf } from "../src/lib/names.ts";
import { definesEffect, voicesOf } from "../src/lib/polyphony.ts";
import { good, node } from "./helpers.ts";

const SOUNDS = `${import.meta.dirname}/../../open-sharc-sounds/crates/soundc/tests/sounds/`;
// TRLC-LINKS: REQ-SND-701
function program(name: string): string {
  return readFileSync(`${SOUNDS}web_${name}.dsp`, "utf8");
}
const on = (note: number, vel = 1): NoteEvent => ({ t: "on", note, vel });

/** Both sides of the next blocks (each block is made in the same place, so it is copied). */
// TRLC-LINKS: REQ-SND-708
function played(n: ModuleNode, blocks: number): [number[], number[]] {
  const [l, r]: [number[], number[]] = [[], []];
  for (const o of render(new Chain([n]), null, blocks)) {
    l.push(...o.l);
    r.push(...o.r);
  }
  return [l, r];
}
/** The last sample on each side after two more blocks with the events. */
// TRLC-LINKS: REQ-SND-709
function now(n: ModuleNode, ...events: NoteEvent[]): number[] {
  for (const e of events) n.event(e);
  return played(n, 2).map((side) => Math.round(side.at(-1)! * 1000) / 1000);
}
describe("a synth as it is written for the web", () => {
  // TRLC-LINKS: REQ-SND-098, REQ-SND-709
  async function hasTheVoicesOfItsOptions(): Promise<void> {
    const { info, spec } = await good(program("options"));
    expect(info).toMatchObject({ voices: 8, problems: [], params: [] });
    expect(spec.info.voices).toBe(8);
    const n = await node(program("options"));
    const loudest = () => Math.max(...played(n, 60)[0].map(Math.abs));
    expect(loudest()).toBe(0);
    n.event(on(69, 0.5));
    const peak = loudest();
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThan(0.55);
  }
  test("has the voices of its options, and sounds", hasTheVoicesOfItsOptions);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-709
  async function hasItsControlsInEveryGroup(): Promise<void> {
    expect((await good(program("groups"))).info.problems).toEqual([]);
    const n = await node(program("groups"));
    expect(now(n, on(69, 0.5))).toEqual([0.44, 0.22]);
    expect(now(n, on(81))).toEqual([1.32, 1.1]);
    expect(now(n, { t: "panic" })).toEqual([0, 0]);
  }
  test("has the controls of its notes in every group", hasItsControlsInEveryGroup);
  // TRLC-LINKS: REQ-SND-709
  async function bendsByAFactorThatRestsAtOne(): Promise<void> {
    const wheel = (semitones: number): NoteEvent => ({ t: "bend", semitones });
    expect((await good(program("wheel"))).info).toMatchObject({ problems: [], params: [] });
    const n = await node(program("wheel"));
    expect(now(n, on(69))).toEqual([0.44, 1]);
    expect(now(n, wheel(12))).toEqual([0.88, 1]);
    expect(now(n, wheel(-12))).toEqual([0.22, 1]);
    expect(now(n, wheel(24))).toEqual([1.32, 1]); // (the control ends at 3)
    expect(now(n, wheel(0))).toEqual([0.44, 1]);
    expect(now(n, { t: "sustain", on: true }, { t: "off", note: 69 })).toEqual([0.44, 1]);
    expect(now(n, { t: "sustain", on: false })).toEqual([0, 0]);
  }
  test("bends by a factor that rests at 1", bendsByAFactorThatRestsAtOne);
  // TRLC-LINKS: REQ-SND-701
  async function hasItsEffectWhereverItIsDefined(): Promise<void> {
    expect((await good(program("effect"))).info.problems).toEqual([]);
    expect(now(await node(program("effect")), on(60), on(62))).toEqual([0.5, 0.25]);
  }
  test("has its effect, wherever on a line it is defined", hasItsEffectWhereverItIsDefined);
  // TRLC-LINKS: REQ-SND-131
  async function hasANameForEachControlOfItsGroups(): Promise<void> {
    const { info } = await good(program("names"));
    const names = info.params.map((p) => p.label);
    expect(info.problems).toEqual([]);
    expect([...names].sort()).toEqual(["Air", "High In Trim", "High Level", "Low In Trim", "Low Level"]);
    const n = await node(program("names"));
    const input = { l: new Float32Array(32).fill(1), r: new Float32Array(32).fill(1) };
    const set = (name: string, x: number): number[] => {
      n.setParam(names.indexOf(name), x);
      for (let k = 0; k < 40; k++) n.process(input);
      return [n.out.l[31], n.out.r[31]].map((y) => Math.round(y * 1000) / 1000);
    };
    expect(set("Low Level", 1)).toEqual([1, 0.5]);
    expect(set("High Level", 0.25)).toEqual([1, 0.25]);
    expect(set("High In Trim", 2)).toEqual([1, 0.5]);
    expect(set("Low In Trim", 0.5)).toEqual([0.5, 0.5]);
  }
  test("has a name for each control of its groups", hasANameForEachControlOfItsGroups);
  // TRLC-LINKS: REQ-SND-708, REQ-SND-709
  async function givesTheSumToAnEffectWithOneInput(): Promise<void> {
    expect((await good(program("mono"))).info.problems).toEqual([]);
    const n = await node(program("mono"));
    expect(now(n, on(60))).toEqual([0.375, 0.375]);
    expect(now(n, on(62))).toEqual([0.75, 0.75]);
  }
  test("gives the sum of both sides to an effect with one input", givesTheSumToAnEffectWithOneInput);
  // TRLC-LINKS: REQ-SND-709
  async function hasKeyAndVelocityAsNumbers(): Promise<void> {
    expect((await good(program("numbers"))).info).toMatchObject({ problems: [], params: [] });
    const n = await node(program("numbers"));
    expect(now(n, on(69))).toEqual([0.69, 1.27]);
    expect(now(n, on(40, 64 / 127))).toEqual([1.09, 1.91]);
    expect(now(n, { t: "bend", semitones: 2 })).toEqual([1.13, 1.91]);
    expect(now(await node(program("both")), on(69, 64 / 127))).toEqual([69.44, 64.504]);
  }
  test("has key and velocity as the numbers of MIDI", hasKeyAndVelocityAsNumbers);
  // TRLC-LINKS: REQ-SND-701, REQ-SND-709
  async function hasItsPitchFromBothSamplingRates(): Promise<void> {
    const n = await node(program("rate"));
    n.event(on(69));
    for (const ramp of played(n, 1500)) {
      const falls = ramp.filter((x, i) => i > 0 && x < ramp[i - 1]).length;
      expect(Math.abs(falls - 440)).toBeLessThanOrEqual(1);
    }
  }
  test("has its pitch from both sampling rates", hasItsPitchFromBothSamplingRates);
});
/** The cases of crates/soundc/src/names.rs. */
describe("the names of controls", () => {
  // TRLC-LINKS: REQ-SND-131
  function are(voice: string[], effect: string[], names: string[]): void {
    const read = (part: 0 | 1) => (text: string) => {
      const path = text.split("/");
      const label = path.pop()!;
      return { label: label.replace("!", ""), path, part, same: label }; // (x! has another range than x)
    };
    expect(namesOf([...voice.map(read(0)), ...effect.map(read(1))])).toEqual(names);
  }
  test.each([
    [["a", "A/b", "B/c"], [], ["a", "b", "c"]],
    [["A/x", "A/y", "B/x"], [], ["A x", "y", "B x"]],
    [["x", "A/x"], [], ["x", "A x"]],
    [["A/E/x", "B/E/x", "C/x"], [], ["A E x", "B E x", "C x"]],
    [["x"], ["x"], ["x", "x"]],
    [["A/x"], ["B/x"], ["x", "x"]],
    [["A/x", "B/x"], ["x"], ["A x", "B x", "x"]],
    [["A/x"], ["B/x!"], ["A x", "B x"]],
    [["A/x", "A/x"], [], ["A x", "A x"]],
  ])("of %j and of the effect %j are %j", are);
});
describe("what the builder refuses or does otherwise", () => {
  const INSTRUMENT = 'declare helix_class "synth"; declare nvoices "2"; f = hslider("freq", 440, 20, 20000, 1);';
  const NOTE = `${INSTRUMENT} process = f * button("gate")`;
  const TEMPO = 'declare helix_class "utility"; t = hslider("tempo", 120, 20, 300, 1);';
  // TRLC-LINKS: REQ-SND-099
  async function isSaidOnThePage(source: string, said: RegExp): Promise<void> {
    const { problems } = (await good(source)).info;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(said);
  }
  test.each([
    [`${INSTRUMENT} process = f;`, /needs the control gate/],
    [`${NOTE} <: _, _; effect = _, _, _ :> _;`, /effect takes 3 of the 2 channels/],
    ['declare helix_class "utility"; process = _; effect = _;', /"effect" comes after the voices/],
    [`${NOTE} * hslider("bend", 0.5, 0, 1, 0.1);`, /must rest at 0 .* or at 1/],
    [`${NOTE} * hslider("Air[midi:chanpress]", 0.5, 0, 1, 0.1);`, /Air: it does not follow \[midi:chanpress\]/],
    [`${NOTE}; effect = _ * hslider("Air[midi:pitchwheel]", 1, 0, 2, 0.1);`, /Air: it does not follow/],
    [`declare options "[osc:on]"; ${NOTE};`, /osc means nothing/],
    [`${TEMPO} process = _ * vgroup("Low", t) * vgroup("High", t);`, /Two controls are named "tempo"/],
  ])("is said on the page: %s", isSaidOnThePage);
  // TRLC-LINKS: REQ-SND-099
  async function theWheelLeavesTheEffectAlone(): Promise<void> {
    const { info } = await good(`${NOTE}; effect = _ * hslider("Air[midi:pitchwheel]", 1, 0, 2, 0.1);`);
    expect(info.params.map((p) => p.label)).toEqual(["Air"]);
  }
  test("a control of the effect stays one, also with the pitch wheel's name", theWheelLeavesTheEffectAlone);
  // TRLC-LINKS: REQ-SND-098, REQ-SND-099
  function theNumberOfVoicesIs([own, options]: [string, string], count: number, ...said: RegExp[]): void {
    expect(voicesOf(own, options)).toEqual({ count, problems: said.map((s) => expect.stringMatching(s)) });
  }
  test.each<[[string, string], number, ...RegExp[]]>([
    [["", ""], 0],
    [["8", ""], 8],
    [["", " [ nvoices : 1 ] [midi:on]"], 1],
    [["", "[midi:on]"], 0],
    [["4", "[nvoices:4]"], 4],
    [["4", "[nvoices:8]"], 4, /4 counts/],
    [["0", "[nvoices:8]"], 0, /0 counts/],
    [["17", ""], 16, /at most 16/],
    [["", "[nvoices:64]"], 16, /at most 16/],
    [["", "[http][nvoices:2]"], 2, /http means nothing/],
    [["many", ""], 0, /whole number, not "many"/],
    [["", "[nvoices:]"], 0, /whole number/],
    [["4", "[nvoices:2.5]"], 0, /whole number, not "2.5"/],
  ])("the voices of nvoices and options %j are %i", theNumberOfVoicesIs);
  // TRLC-LINKS: REQ-SND-701
  function anEffectIsFound(source: string, is: boolean): void {
    expect(definesEffect(source)).toBe(is);
  }
  test.each([
    ["process = _;\neffect = _;", true],
    ["process = _; effect = _;", true],
    ["  effect\n = _;", true],
    ["/* a */ effect(x) = x;", true],
    ['declare name "{//"; effect = _;', true],
    ["process = a with { a = _; }; // {\neffect = _;", true],
    ["effects = _;", false],
    ["process = effect with {\n  effect = 1; a = b with { effect = 2; };\n};", false],
    ["process = a with { a = _; effect = a; };", false],
    ["// effect = _;", false],
    ["/*\neffect = _;\n*/ process = _;", false],
    ['a = ";effect = 1";', false],
    ["process = _; /* ; effect = _;", false],
  ])("%j defines an effect: %s", anEffectIsFound);
});
