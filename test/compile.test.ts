// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { compile, good, node, refusal, samples } from "./helpers.ts";

describe("compiling for the preview", () => {
  // TRLC-LINKS: REQ-SND-701
  async function aProgramGivesItsPanelAndItsChannels(): Promise<void> {
    const { info } = await good(
      'declare name "Two"; declare helix_class "utility"; process = _ * hslider("Level[unit:dB]", 0, -60, 12, 0.1) <: _, _;',
    );
    expect(info).toMatchObject({ title: "Two", cls: "utility", nIn: 1, nOut: 2, size: "normal", problems: [] });
    expect(info.ui.pages[0].items).toMatchObject([{ label: "Level", unit: "dB", widget: "knob" }]);
  }
  test("a program gives its panel and its channels", aProgramGivesItsPanelAndItsChannels);
  // TRLC-LINKS: REQ-SND-701
  async function theEffectOfAnInstrumentIsAProgramOfItsOwn(): Promise<void> {
    const { info, spec } = await good(
      'declare nvoices "4"; import("stdfaust.lib"); process = os.osc(hslider("freq", 440, 20, 20000, 1)) * button("gate");\neffect = _ * hslider("Mix", 1, 0, 1, 0.01) <: _, _;',
    );
    expect(spec.effect).not.toBeNull();
    expect(info).toMatchObject({ voices: 4, nIn: 0, nOut: 2 });
    expect(info.params.map((p) => p.label)).toEqual(["Mix"]);
  }
  test("the effect of an instrument is a program of its own", theEffectOfAnInstrumentIsAProgramOfItsOwn);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-708
  async function aControlThatVoicesAndEffectShareIsOneParameterForBoth(): Promise<void> {
    const source =
      'declare helix_class "synth"; declare nvoices "1"; m = hslider("Mix", 1, 0, 8, 1); process = (hslider("freq", 440, 20, 20000, 1) > 0) * button("gate") * m;\neffect = _ * m;';
    expect((await good(source)).info).toMatchObject({
      params: [{ label: "Mix" }],
      slots: [[{ part: 0 }, { part: 1 }]],
      problems: [],
    });
    const n = await node(source);
    n.setParam(0, 3);
    n.event({ t: "on", note: 60, vel: 1 });
    expect(samples(n, 31, 31).at(-1)).toBe(9);
  }
  test(
    "a control that voices and effect share is one parameter for both",
    aControlThatVoicesAndEffectShareIsOneParameterForBoth,
  );
  // TRLC-LINKS: REQ-SND-702
  async function anUnknownNameIsReportedAtItsLine(): Promise<void> {
    expect(await refusal("process = _;\nx = fooo;\nprocess = x;")).toMatchObject([
      { severity: "error", line: expect.any(Number), message: expect.stringMatching(/./) },
    ]);
    expect(await refusal("a = 1;\nprocess = nope;")).toMatchObject([
      { line: 2, message: expect.stringMatching(/^nope is not defined/) },
    ]);
  }
  test("an unknown name is reported at its line", anUnknownNameIsReportedAtItsLine);
  // TRLC-LINKS: REQ-SND-702
  async function aSecondDefinitionIsReportedAtItsLine(): Promise<void> {
    expect(await refusal("process = _;\n\nprocess = !;")).toMatchObject([
      { line: 3, message: "process is defined twice" },
    ]);
  }
  test("a second definition is reported at its line", aSecondDefinitionIsReportedAtItsLine);
  // TRLC-LINKS: REQ-SND-702
  async function saysInPlainWordsWhatIsWrongAndWhere(source: string, line: number, message: RegExp): Promise<void> {
    expect((await refusal(source))[0]).toMatchObject({
      severity: "error",
      line,
      message: expect.stringMatching(message),
    });
  }
  test.each([
    ["x = _,_;\ny = x : _;\nprocess = y;", 2, /^The left side of “:” gives 2 signals, and the right side takes 1\./],
    ["process = (_,_,_) <: _,_;", 1, /^The left side of “<:” gives 3 signals, and the right side takes 2/],
    ["a = 1;\nprocess = (_,_,_) :> _,_;", 2, /^The left side of “:>” gives 3 signals/],
    ["process = _ ~ (_,_);", 1, /^The feedback after “~” takes 2 signals, and the left side gives only 1/],
    ["process = _ * 0.5 // half\n\nx = 3;", 1, /^A semicolon is missing at the end of this line/],
    ["a = 1;\nprocess = _\n", 2, /^A semicolon is missing/],
    ["process = (_;\n", 1, /^“;” does not fit here/],
    ["process = _;\nfi.lowpass(1,900)", 2, /^“\.” does not fit here/],
    ["process = _ : ;", 1, /^“;” does not fit here/],
    ["process = with;", 1, /^“with” does not fit here/],
    ["process = 3 4;", 1, /^A number does not fit here/],
    ["proces = _;", 0, /^process is not defined\. Every sound needs/],
    ["a = 2;\nprocess = a / 0;", 2, /^Division by zero: what stands after/],
    ["process = _ : @(-1);", 1, /^The time of a delay/],
    ['process = hslider("Mix",5,0,1,0.1);', 1, /^The control “Mix” starts at 5, .* from 0 to 1/],
    ['import("nofile.lib");\nprocess = _;', 1, /^There is no library nofile\.lib/],
    ["process = foo;\nfoo = foo;", 2, /^A definition uses itself/],
    ["", 1, /^There is no code yet/],
  ])("says in plain words what is wrong in %j, and where", saysInPlainWordsWhatIsWrongAndWhere);
  // TRLC-LINKS: REQ-SND-702
  async function theCompilerGoesOnWorkingAfterAnError(): Promise<void> {
    await refusal("process = ;");
    expect((await compile("process = _;")).ok).toBe(true);
  }
  test("the compiler goes on working after an error", theCompilerGoesOnWorkingAfterAnError);
  // TRLC-LINKS: REQ-SND-634, REQ-SND-702
  async function aMeterBeforeAControlIsAProblem(): Promise<void> {
    const gain = (n: number) => `*(hslider("[0${n}]Gain", 1, 0, 2, 0.1))`;
    const level = (n: number) => `(_ <: attach(_, abs : vbargraph("[0${n}]Level", 0, 1)))`;
    const { info } = await good(`process = _ : ${level(1)} : ${gain(2)};`);
    expect(info.problems.join()).toMatch(/meter "Level" comes before the control "Gain"/);
    expect((await good(`process = _ : ${gain(1)} : ${level(2)};`)).info.problems.join()).not.toMatch(/meter/);
  }
  // TRLC-LINKS: REQ-SND-702
  async function tooManySignalsAreCounted(): Promise<void> {
    const { info } = await good("process = _,_,_;");
    expect(info.problems.join()).toMatch(/The program has 3 inputs and 3 outputs\. A sound has at most two of each/);
  }
  test("more than two inputs or outputs are counted", tooManySignalsAreCounted);
  test("a meter before a control of its group is a problem", aMeterBeforeAControlIsAProblem);
});
describe("files that a source brings along", () => {
  // TRLC-LINKS: REQ-SND-727
  async function areFoundByNameAndOnlyByTheSourceThatHasThem(): Promise<void> {
    expect((await compile('import("mine.lib"); process = _ * half;\n//@file mine.lib\nhalf = 0.5;\n')).ok).toBe(true);
    expect((await compile('import("mine.lib"); process = _ * half;')).ok).toBe(false);
  }
  test("are found by name, and only by the source that has them", areFoundByNameAndOnlyByTheSourceThatHasThem);
  // TRLC-LINKS: REQ-SND-702
  async function anErrorInOneOfThemNamesIt(): Promise<void> {
    expect(
      (await refusal('import("mine.lib"); process = _ * half;\n//@file mine.lib\nhalf = \n0.5 +;\n'))[0],
    ).toMatchObject({ file: "mine.lib", line: 2 });
  }
  test("an error in one of them names it", anErrorInOneOfThemNamesIt);
  // TRLC-LINKS: REQ-SND-727
  async function cannotNameAPath(): Promise<void> {
    await expect(compile("process = _;\n//@file ../x.lib\ny = 1;")).rejects.toThrow(/not the name of a file/);
  }
  test("cannot name a path", cannotNameAPath);
});
describe("a whole-unit sound", () => {
  // TRLC-LINKS: REQ-SND-701, REQ-SND-708
  async function runsBothHalvesInSeriesEachWithEveryControl(): Promise<void> {
    const n = await node('declare helix_size "unit"; process = _ + hslider("a", 1, 0, 8, 1) * (1 + helix_part * 9);');
    expect(samples(n, 1, 31)).toEqual([11]);
    n.setParam(0, 2);
    expect(samples(n, 31, 31).at(-1)).toBe(22);
  }
  test("runs both halves in series, each with every control", runsBothHalvesInSeriesEachWithEveryControl);
});
describe("what the unit's builder reads", () => {
  // TRLC-LINKS: REQ-SND-701
  async function anInnerEffectIsNotTheEffect(): Promise<void> {
    const { spec, info } = await good("process = _ : g with {\n  effect = 1;\n  g = *(effect);\n};");
    expect([spec.effect, info.problems.filter((p) => p.includes("effect"))]).toEqual([null, []]);
  }
  test("is no effect when it is inside another definition", anInnerEffectIsNotTheEffect);
  // TRLC-LINKS: REQ-SND-704
  async function anEffectNeedsVoices(): Promise<void> {
    expect((await good("process = _;\neffect = _;")).info.problems.join()).toMatch(/"effect" comes after the voices/);
  }
  test("takes an effect only after voices", anEffectNeedsVoices);
  // TRLC-LINKS: REQ-SND-710
  async function aKeyNeedNotBeHidden(): Promise<void> {
    const { info } = await good('process = button("kick[midi:key 36]");');
    expect([info.params.length, info.drumKeys.map((k) => k.note)]).toEqual([0, [36]]);
  }
  test("has a drum key also where it is not hidden", aKeyNeedNotBeHidden);
});
