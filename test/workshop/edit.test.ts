// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { type Change, changed, makeKnob, type Num, setNumber, shifted } from "../../src/workshop/edit.ts";
import { turnedIn } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { fromSlider, toSlider } from "../../src/workshop/slider.ts";
import { everyPart } from "../../src/workshop/tree.ts";
import { takesIn } from "../../src/workshop/words.ts";
import { good } from "../helpers.ts";
import { beginning } from "./helpers.ts";

const TEXT = beginning("guitar");
const ALL = allDefinitions(parse(TEXT));
// TRLC-LINKS: REQ-SND-955
function numberIn(name: string, nth: number): { x: Num; outer: (typeof ALL)[number] } {
  const outer = ALL.find((d) => d.name === name)!;
  const numbers = everyPart(outer.body).filter((x) => x.t === "number");
  return { x: numbers[nth] as Num, outer };
}
describe("a number", () => {
  // TRLC-LINKS: REQ-SND-955
  async function becomesAKnob(): Promise<void> {
    const [, take] = takesIn("fi.highpass");
    const now = changed(TEXT, makeKnob(TEXT, { ...numberIn("cut_the_rumble", 1), label: take.knob, take, all: ALL }));
    expect(now).toContain('lower_limit = hslider("Lower limit[unit:Hz][scale:log]", 90, 20, 2000, 10);');
    expect(now).toContain("cut_the_rumble = fi.highpass(1, lower_limit);");
    const { info } = await good(now);
    expect(info.params.find((p) => p.label === "Lower limit")).toMatchObject({ def: 90, min: 20, max: 2000 });
  }
  test("becomes a knob with its unit, range and value", becomesAKnob);
  // TRLC-LINKS: REQ-SND-955
  function isSet(): void {
    const now = changed(TEXT, setNumber(numberIn("loudness", 0).x, 0.123456789));
    expect(now).toBe(TEXT.replace("*(0.3)", "*(0.123457)"));
  }
  test("is set in its place", isSet);
  // TRLC-LINKS: REQ-SND-955
  function everyTakeIsWhole(): void {
    const codes = ["fi.lowpass", "fi.highpass", "en.adsr", "@", "*", "ef.transpose", "re.mono_freeverb"];
    for (const t of codes.flatMap((c) => takesIn(c))) {
      expect(t.knob.length, t.name).toBeLessThanOrEqual(12);
      expect(t.lo).toBeLessThan(t.hi);
      for (const v of [t.lo, t.hi]) expect(fromSlider(toSlider(v, t), t)).toBeCloseTo(v, 2);
    }
  }
  /** An echo as "What should change?" writes it. */
  const ECHO = `import("stdfaust.lib");\nechoes = + ~ (@(16000) : *(0.45));\nprocess = echoes;\n`;
  // TRLC-LINKS: REQ-SND-955
  function turnedInTheEcho() {
    const all = allDefinitions(parse(ECHO));
    const outer = all.find((d) => d.name === "echoes")!;
    const [time, again] = turnedIn(outer.body, { text: ECHO, all, outer });
    if (time.t !== "number" || again.t !== "number") throw new Error("Two numbers were expected.");
    return { all, outer, time, again };
  }
  // TRLC-LINKS: REQ-SND-955
  async function aTimeIsInMilliseconds(): Promise<void> {
    const { all, outer, time } = turnedInTheEcho();
    const take = time.take!;
    expect(changed(ECHO, setNumber(time.x, 250, take))).toContain("@(12000)");
    const now = changed(ECHO, makeKnob(ECHO, { x: time.x, label: take.knob, take, outer, all }));
    expect(now).toContain("@(int(time * 48))");
    const next = allDefinitions(parse(now));
    const echoes = next.find((d) => d.name === "echoes")!;
    const left = turnedIn(echoes.body, { text: now, all: next, outer: echoes });
    expect(left).toMatchObject([
      { t: "knob", label: "Time" },
      { t: "number", x: { text: "0.45" } },
    ]);
    const { info } = await good(now);
    expect(info.params).toMatchObject([{ label: "Time", def: 333, min: 1, max: 1000 }]);
  }
  test("that is a time is turned in milliseconds, and Faust gets samples", aTimeIsInMilliseconds);
  // TRLC-LINKS: REQ-SND-955
  function aLoopStaysQuiet(): void {
    expect(turnedInTheEcho().again.take).toMatchObject({ name: "How much comes back", hi: 0.95 });
  }
  test("in a loop cannot be turned so far that the sound grows without an end", aLoopStaysQuiet);
  test("has a knob name that fits on the unit, and a slider that reaches both ends", everyTakeIsWhole);
});
describe("a chosen place", () => {
  // TRLC-LINKS: REQ-SND-966
  function staysOnItsPart(_: string, list: Change[], [from, to]: [number, number]): void {
    expect(shifted({ from: 5, to: 9 }, list)).toEqual({ from, to });
  }
  test.each<[string, Change[], [number, number]]>([
    ["before it", [{ from: 0, to: 0, insert: "abc" }], [8, 12]],
    ["in it", [{ from: 6, to: 7, insert: "100" }], [5, 11]],
    ["directly behind it", [{ from: 9, to: 9, insert: " : x" }], [5, 9]],
    ["behind it", [{ from: 20, to: 25, insert: "" }], [5, 9]],
  ])("stays on its part after a change %s", staysOnItsPart);
});
