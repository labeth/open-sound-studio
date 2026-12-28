// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { changed } from "../../src/workshop/edit.ts";
import { parse } from "../../src/workshop/parse.ts";
import { standOf, swapped, without } from "../../src/workshop/rows.ts";
import { definitionsOf, everyPart } from "../../src/workshop/tree.ts";
import { good } from "../helpers.ts";
import { beginning } from "./helpers.ts";

// TRLC-LINKS: REQ-SND-957
function partOf(text: string, code: string, within = "process") {
  const p = parse(text);
  const d = definitionsOf(p.body).find((x) => x.name === within)!;
  const part = [d.body, ...everyPart(d.body)].find((x) => text.slice(x.from, x.to) === code)!;
  return { p, d, stand: standOf(part, d)! };
}
// TRLC-LINKS: REQ-SND-957
function gone(text: string, code: string, within?: string): string {
  const { p, d, stand } = partOf(text, code, within);
  return changed(text, without(p, d, stand));
}
describe("a part that is taken out", () => {
  // TRLC-LINKS: REQ-SND-957
  async function takesItsLinesAlong(): Promise<void> {
    const now = gone(beginning("guitar"), "make_it_rough");
    expect(now).toContain("process = cut_the_rumble : soften_the_edge : loudness;");
    expect(now).not.toMatch(/make_it_rough|push|soft ceiling|Rough\[/);
    expect(now).toContain("edge = hslider(");
    expect((await good(now)).info.params.map((p) => p.label)).toEqual(["Edge"]);
  }
  test("takes its comment and the knob that only it had along", takesItsLinesAlong);
  // TRLC-LINKS: REQ-SND-957
  function leavesTheRest(text: string, [code, within]: string[], left: string): void {
    expect(gone(text, code, within)).toBe(left);
  }
  test.each<[string, string[], string]>([
    ["a = *(2); b = a; process = a : b;", ["a"], "a = *(2); b = a; process = b;"],
    ["process = *(2) : *(3);", ["*(3)"], "process = *(2);"],
    ["process = *(2);", ["*(2)"], "process = _;"],
    ["process = _ <: (*(2) : *(3)), _ :> _;", ["*(3)"], "process = _ <: (*(2)), _ :> _;"],
    ["process = _;\n\n// All.\neffect = room;\n", ["room", "effect"], "process = _;\n\n"],
    ["x = 1;\nprocess = *(2) : *(3);", ["*(2)"], "x = 1;\nprocess = *(3);"],
  ])("leaves the rest as it is: %s without %s", leavesTheRest);
});
describe("a part that is moved", () => {
  // TRLC-LINKS: REQ-SND-957
  async function changesPlaces(): Promise<void> {
    const text = beginning("guitar");
    const { p, stand } = partOf(text, "make_it_rough");
    const now = changed(text, swapped(p, stand, 1));
    expect(now).toContain("process = cut_the_rumble : soften_the_edge : make_it_rough : loudness;");
    const back = partOf(now, "make_it_rough");
    expect(changed(now, swapped(back.p, back.stand, -1))).toBe(text);
    await good(now);
  }
  test("changes places with its neighbour, and back", changesPlaces);
});
