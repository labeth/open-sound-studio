// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type FaustItem, fromFaust, type Param } from "../src/lib/faustui.ts";
import { screenPages } from "../src/lib/screenpages.ts";
import { infoFromC, needsSource, setDeclares, withoutMarkers } from "../src/lib/source.ts";
import { choiceAt, formatValue, fromPos, parseNumber, quantise, toPos } from "../src/lib/values.ts";
import { keyed, nudged } from "../src/ui/turn.ts";

const p: Param = { label: "f", min: 20, max: 20000, def: 1000, step: 0, smooth: true, integer: false, tempo: false };
const knob = { p: 0, label: "f", widget: "knob" } as const;
describe("values", () => {
  // TRLC-LINKS: REQ-SND-705
  function positionsOnAScaleInvert(s: "lin" | "log" | "exp"): void {
    for (const t of [0, 0.2, 0.5, 1]) expect(toPos(p, s, fromPos(p, s, t))).toBeCloseTo(t, 5);
  }
  test.each(["lin", "log", "exp"] as const)("positions on a %s scale invert", positionsOnAScaleInvert);
  // TRLC-LINKS: REQ-SND-706
  function withStepReadsAs({ v, step, unit, text }: { v: number; step: number; unit: string; text: string }): void {
    expect(formatValue({ ...p, step }, { widget: "knob", unit }, v)).toBe(text);
  }
  test.each([
    { v: 4200, step: 0, unit: "Hz", text: "4.20 kHz" },
    { v: -0.04, step: 0.1, unit: "dB", text: "0.0 dB" },
    { v: 1500, step: 1, unit: "ms", text: "1.50 s" },
    { v: -12, step: 1, unit: "dB", text: "−12 dB" },
    { v: 440, step: 1, unit: "", text: "440" },
  ])("$v with step $step reads as $text", withStepReadsAs);
  // TRLC-LINKS: REQ-SND-706
  function choicesAndSwitchesReadAsWords(): void {
    const choices: [string, number][] = [
      ["Off", 0],
      ["1/8", 8],
    ];
    expect(formatValue(p, { widget: "menu", choices }, 7)).toBe("1/8");
    expect(formatValue(p, { widget: "switch" }, 1)).toBe("On");
    expect(choiceAt(choices, 3)).toBe(0);
  }
  test("choices and switches read as words", choicesAndSwitchesReadAsWords);
  // TRLC-LINKS: REQ-SND-705
  function typingGives(text: string, v: number | null): void {
    expect(parseNumber(text)).toBe(v);
  }
  test.each([
    ["1,5k", 1500],
    ["−3 dB", -3],
    ["x", null],
    ["", null],
  ])("typing '%s' gives %s", typingGives);
  // TRLC-LINKS: REQ-SND-705
  function valuesStayOnTheGridAndInRange(): void {
    expect(quantise({ ...p, step: 5 }, 23)).toBe(25);
    expect(quantise(p, 1e9)).toBe(20000);
  }
  test("values stay on the grid and in range", valuesStayOnTheGridAndInRange);
});
describe("keys of a control", () => {
  const c = { item: knob, param: { ...p, min: 0, max: 10, def: 5, step: 1 }, value: 5, onInput: () => {} };
  // TRLC-LINKS: REQ-SND-705, REQ-SND-753
  function gives(key: string, v: number | null): void {
    expect(keyed(c, key, false)).toBe(v);
  }
  test.each([
    ["Home", 0],
    ["End", 10],
    ["Delete", 5],
    ["ArrowUp", 6],
    ["ArrowDown", 4],
    ["PageUp", 6],
    ["x", null],
  ])("%s gives %s", gives);
  // TRLC-LINKS: REQ-SND-705
  function shiftMakesTheStepsFiner(): void {
    const tenths = { ...c, param: { ...c.param, step: 0.1 } };
    expect(keyed(tenths, "ArrowUp", false)).toBeCloseTo(5.2);
    expect(keyed(tenths, "ArrowUp", true)).toBeCloseTo(5.1);
  }
  test("Shift makes the steps finer", shiftMakesTheStepsFiner);
  // TRLC-LINKS: REQ-SND-705
  function aNudgeMovesAtLeastOneStepAndStopsAtTheEnd(): void {
    expect(nudged(c, 0.2)).toBe(6);
    expect(nudged({ ...c, value: 10 }, 1)).toBe(10);
  }
  test("a nudge moves at least one step, and stops at the end", aNudgeMovesAtLeastOneStepAndStopsAtTheEnd);
});
const slider = (label: string, ...meta: Record<string, string>[]): FaustItem => ({
  type: "hslider",
  label,
  index: 0,
  init: 0,
  min: 0,
  max: 1,
  step: 0.1,
  meta,
});
const panel = (ui: FaustItem[], meta: Record<string, string>[] = []) =>
  fromFaust({ name: "x", size: 0, inputs: 1, outputs: 1, meta, ui: [{ type: "vgroup", label: "x", items: ui }] });
describe("from Faust's description to pages", () => {
  // TRLC-LINKS: REQ-SND-704
  function groupsArePagesAndSevenControlsMakeASecondOne(): void {
    const { ui } = panel([
      { type: "hgroup", label: "Tone", items: Array.from({ length: 7 }, (_, i) => slider(`c${i}`)) },
      slider("Loose"),
    ]);
    expect(ui.pages.map((g) => [g.title, g.items.length])).toEqual([
      ["Tone", 6],
      ["Tone", 1],
      ["", 1],
    ]);
  }
  test("groups are pages, and seven controls make a second one", groupsArePagesAndSevenControlsMakeASecondOne);
  // TRLC-LINKS: REQ-SND-707
  function metersAreNotOverAKnobOfTheUnit(): void {
    const meter = { ...slider("Level"), type: "hbargraph" };
    const { ui } = panel([
      { type: "hgroup", label: "Tone", items: [meter, ...Array.from({ length: 5 }, (_, i) => slider(`c${i}`))] },
      { type: "hgroup", label: "Seen", items: [{ ...meter, label: "Other" }] },
      { type: "hgroup", label: "Last", items: [slider("d")] },
    ]);
    expect(screenPages(ui).map((g) => g.map((i) => i.label))).toEqual([["c0", "c1", "c2", "c3", "c4"], ["d"]]);
  }
  test("meters are not over a knob of the unit", metersAreNotOverAKnobOfTheUnit);
  // TRLC-LINKS: REQ-SND-704
  function anOrderOfOneDigitBesideLongerOnesIsRefused(): void {
    const mixed = [slider("b", { "10": "" }), slider("a", { "2": "" })];
    const said = "a: write its order [2] as [02], as long as the others.";
    expect(panel(mixed).problems).toContainEqual(said);
    expect(panel([{ type: "hgroup", label: "g", items: mixed }]).problems).toContainEqual(said);
    // One digit alone sorts well, as in Faust's own libraries, and each group sorts for itself.
    const apart = [mixed[1], { type: "hgroup", label: "g", items: [mixed[0]] }];
    expect(panel(apart).problems.join()).not.toMatch(/order/);
  }
  test(
    "an order of one digit beside longer ones is refused, as Faust sorts them as text",
    anOrderOfOneDigitBesideLongerOnesIsRefused,
  );
  // TRLC-LINKS: REQ-SND-704
  function theStyleIsShownAsA(style: string, widget: string): void {
    expect(panel([slider("a", { style })]).ui.pages[0].items[0].widget).toBe(widget);
  }
  test.each([
    ["menu{'A':0;'B':1}", "menu"],
    ["radio{'A':0}", "radio"],
    ["menu{}", "number"],
    ["menu", "number"],
    ["led", "knob"],
  ])("the style %s is shown as a %s", theStyleIsShownAsA);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-708
  function aControlGlidesUnlessItSaysNot(): void {
    const toggle = { ...slider("On"), type: "checkbox" };
    const { params } = panel([slider("a"), slider("b", { smooth: "0" }), slider("tempo"), toggle]);
    expect(params.map((q) => [q.label, q.smooth, q.integer, q.tempo])).toEqual([
      ["a", true, false, false],
      ["b", false, false, false],
      ["tempo", false, false, true],
      ["On", false, true, false],
    ]);
  }
  test("a control glides unless it says not", aControlGlidesUnlessItSaysNot);
  // TRLC-LINKS: REQ-SND-704
  function whatASliderSaysIsOnItsControl(): void {
    const { ui, params } = panel([
      {
        ...slider("Cut", { unit: "Hz", scale: "log", tooltip: "Where it cuts" }),
        min: 20,
        max: 2000,
        init: 200,
        step: 1,
      },
      slider("Mode", { style: "menu{'Soft':0;'Hard':1}", scale: "odd" }),
      slider("Secret", { hidden: "1" }),
      slider("tempo"),
    ]);
    expect(params[0]).toMatchObject({ min: 20, max: 2000, def: 200, step: 1 });
    expect(params.map((q) => q.label)).toEqual(["Cut", "Mode", "Secret", "tempo"]);
    const choices = [
      ["Soft", 0],
      ["Hard", 1],
    ];
    expect(ui.pages.flatMap((g) => g.items)).toEqual([
      { p: 0, label: "Cut", widget: "knob", unit: "Hz", scale: "log", tip: "Where it cuts" },
      { p: 1, label: "Mode", widget: "menu", scale: "lin", choices },
    ]);
  }
  test("what a slider says is on its control", whatASliderSaysIsOnItsControl);
  // TRLC-LINKS: REQ-SND-704
  function theTypeIsShownAsA(type: string, widget: string): void {
    expect(panel([{ ...slider("a"), type }]).ui.pages[0].items[0].widget).toBe(widget);
  }
  test.each([
    ["hslider", "knob"],
    ["vslider", "slider"],
    ["nentry", "number"],
    ["checkbox", "switch"],
    ["button", "button"],
  ])("a %s is shown as a %s", theTypeIsShownAsA);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-770
  function whatAProgramDeclaresIsKept(): void {
    const plain = { author: "A", license: "MIT", version: "2.0.0", description: "D" };
    const more = {
      name: "Cab",
      helix_class: "cab",
      helix_module: "org.cab",
      nvoices: "99",
      tags: "Warm, big,",
      helix_ir_samples: "1920",
    };
    const seen = { title: "Cab", cls: "cab", module: "org.cab", voices: 16, tags: ["warm", "big"], irSamples: 1920 };
    expect(panel([], [{ ...plain, ...more }])).toMatchObject({ ...plain, ...seen });
  }
  test("what a program declares is kept", whatAProgramDeclaresIsKept);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-728
  function aResourceIsAChoiceNotANumber(): void {
    expect(panel([{ ...slider("Cabinet", { resource: "ir" }), type: "nentry", step: 1 }]).params[0]).toMatchObject({
      resource: "ir",
      smooth: false,
    });
  }
  test("a resource is a choice, not a number", aResourceIsAChoiceNotANumber);
  // TRLC-LINKS: REQ-SND-704
  function onlyACheckboxHoldsTheLevel(): void {
    const held = (type: string, hold: string) => panel([{ ...slider("Freeze", { hold }), type }]);
    const said = "Freeze: [hold:1] needs a checkbox.";
    const good = held("checkbox", "1");
    expect(good.params[0].hold).toBe(true);
    expect(good.problems).not.toContain(said);
    for (const wrong of [held("checkbox", "0"), held("button", "1"), held("hslider", "1")])
      expect(wrong.problems).toContain(said);
  }
  test("only a checkbox holds the level", onlyACheckboxHoldsTheLevel);
  // TRLC-LINKS: REQ-SND-704
  function mistakesAreTold(): void {
    const { problems } = panel([slider("a"), slider("a")], [{ helix_class: "nope" }]);
    expect(problems).toEqual([
      '"nope" is not a sound class.',
      'Two controls are named "a", and no group tells them apart.',
    ]);
  }
  test("mistakes are told", mistakesAreTold);
  // TRLC-LINKS: REQ-SND-704, REQ-SND-709
  function voicesThatAreNotAskedFor(): void {
    const played = [slider("freq"), slider("gain"), { ...slider("gate"), type: "button" }];
    expect(panel(played, [{ helix_class: "synth", options: "[midi:on]" }]).problems).toEqual([
      expect.stringMatching(/^No key plays this sound.*declare nvoices "8";$/),
    ]);
    for (const [key, value] of Object.entries({ nvoices: "8", options: "[midi:on][nvoices:8]" }))
      expect(panel(played, [{ helix_class: "synth", [key]: value }])).toMatchObject({ voices: 8, problems: [] });
    expect(panel([slider("freq"), slider("gain")], [{ helix_class: "synth" }]).problems).toEqual([]);
  }
  test("a sound that waits for notes and asks for no voices is told", voicesThatAreNotAskedFor);
  // TRLC-LINKS: REQ-SND-733
  function helixSizeIs(helix_size: string, size: string): void {
    expect(panel([], [{ helix_size }]).size).toBe(size);
  }
  test.each([
    ["large", "large"],
    ["unit", "unit"],
    ["huge", "normal"],
  ])("helix_size %s is %s", helixSizeIs);
  // TRLC-LINKS: REQ-SND-775
  function onlyADeclareMakesItUnfinished(): void {
    const of = (...meta: Record<string, string>[]) => panel([], meta).unfinished;
    expect([of({ helix_unfinished: "1" }), of({ helix_unfinished: "0" }), of()]).toEqual([true, false, false]);
  }
  test("only a declare makes a sound unfinished", onlyADeclareMakesItUnfinished);
});
describe("declarations", () => {
  // TRLC-LINKS: REQ-SND-703
  function oneIsChangedInPlaceANewOneGoesAfterTheLast(): void {
    expect(setDeclares('declare name "A";\nprocess = _;', { name: 'B "x"', version: "1.0.0" })).toBe(
      'declare name "B \\"x\\"";\ndeclare version "1.0.0";\nprocess = _;',
    );
  }
  test("one is changed in place, a new one goes after the last", oneIsChangedInPlaceANewOneGoesAfterTheLast);
  // TRLC-LINKS: REQ-SND-703
  function inCTheyStayInTheComment(): void {
    expect(setDeclares('/*\n * declare name "A";\n */', { helix_class: "midi" })).toBe(
      '/*\n * declare name "A";\n * declare helix_class "midi";\n */',
    );
  }
  test("in C they stay in the comment", inCTheyStayInTheComment);
  // TRLC-LINKS: REQ-SND-703
  function alsoInACommentOfOneLine(): void {
    expect(setDeclares('/* declare name "A"; */\nint x;', { name: "B", helix_class: "midi" })).toBe(
      '/* declare name "B";\n * declare helix_class "midi"; */\nint x;',
    );
  }
  test("also in a comment of one line", alsoInACommentOfOneLine);
  // TRLC-LINKS: REQ-SND-704
  function aCSoundTakesItsPanelFromTheFileBesideIt(): void {
    const i = infoFromC(
      '/* declare name "N"; declare helix_class "midi"; */',
      JSON.stringify({ inputs: 1, outputs: 1, ui: [slider("Sense")] }),
    );
    expect(i).toMatchObject({ title: "N", cls: "midi", params: [{ label: "Sense" }] });
  }
  test("a C sound takes its panel from the file beside it", aCSoundTakesItsPanelFromTheFileBesideIt);
  // TRLC-LINKS: REQ-SND-727
  function aCopyLeavesOutTheCommentsOfTheProjectSModel(): void {
    const [unit, links] = ["ENGMODEL-OWNER-UNIT", "TRLC-LINKS"];
    expect(withoutMarkers(`// Bright.\n// ${unit}: FU-X\n/*\n * ${links}: REQ-1\n */\nprocess = _;\n`)).toBe(
      "// Bright.\n/*\n */\nprocess = _;\n",
    );
  }
  test("a copy leaves out the comments of the project's model", aCopyLeavesOutTheCommentsOfTheProjectSModel);
  // TRLC-LINKS: REQ-SND-727
  function commentsInCStayWhole(): void {
    const links = "TRLC-LINKS: REQ-1, REQ-2";
    expect(withoutMarkers(`/* ${links} */\nint a;\n/* Adds. ${links} */\n/* Two\n * lines.\n * ${links} */\n`)).toBe(
      "int a;\n/* Adds. */\n/* Two\n * lines. */\n",
    );
  }
  test("comments in C stay whole", commentsInCStayWhole);
  // TRLC-LINKS: REQ-SND-703, REQ-SND-727
  function noMarkerIsLeftInATemplateOrALibrarySoundInC(file: string): void {
    const text = withoutMarkers(readFileSync(new URL(file, import.meta.url), "utf8"));
    expect(text).not.toMatch(/ENGMODEL|TRLC/);
    expect(text.split("/*").length).toBe(text.split("*/").length);
  }
  test.each([
    "../src/templates/midi.c",
    "../../open-sharc-sounds/library/midi/guitar-to-midi.c",
    "../../open-sharc-sounds/library/keys/piano.c",
  ])(
    "no marker is left in %s",
    noMarkerIsLeftInATemplateOrALibrarySoundInC,
  );
  // TRLC-LINKS: REQ-SND-756
  function licenceAsksForTheSource(l: string, yes: boolean): void {
    expect(needsSource(l)).toBe(yes);
  }
  test.each([
    ["GPL-3.0-or-later", true],
    ["LGPL-2.1", true],
    ["AGPL-3.0-only", true],
    ["MIT", false],
    ["", false],
  ])("licence '%s' asks for the source: %s", licenceAsksForTheSource);
});
