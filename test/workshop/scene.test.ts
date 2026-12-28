// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { arrives, type Scene, sceneOf } from "../../src/workshop/scene.ts";
import { beginning } from "./helpers.ts";

const template = (n: string) => readFileSync(join(import.meta.dirname, `../../src/templates/${n}.dsp`), "utf8");
// TRLC-LINKS: REQ-SND-966
function seen(text: string, { instrument = false, standing = false } = {}): Scene {
  const definitions = allDefinitions(parse(text));
  const rows = definitions.filter((d) => d.name === "process");
  // a tone has nothing to go in; everything else here takes one signal and gives one
  const arity = ({ from, to }: { from: number; to: number }) =>
    /tone|pipe|players/.test(text.slice(from, to)) ? { inputs: 0, outputs: 1 } : { inputs: 1, outputs: 1 };
  return sceneOf({ rows, text, definitions, arity, standing, instrument });
}
const lies = (n: number, from: number, size: number) => n >= from && n <= from + size;
// TRLC-LINKS: REQ-SND-951
function giftsOf(s: Scene): [string, string[]][] {
  return s.gifts.map((g) => {
    const [x, y] = g.d
      .split(/[ ,L]+/)
      .slice(-2)
      .map(Number);
    const b = s.f.boxes.find((o) => lies(x, o.x, o.w) && lies(y, o.y, o.h))!;
    return [b.title, g.takes];
  });
}
const meet = ([a, long]: number[], [b, wide]: number[]) => a < b + wide && b < a + long;
describe("the picture", () => {
  // TRLC-LINKS: REQ-SND-951
  function beginsWithTheGuitar(): void {
    const s = seen(beginning("guitar"));
    expect(s.ends.map((e) => e.t)).toEqual(["in", "out"]);
    expect(s.f.boxes.map((b) => b.title)).toEqual(["Cut the rumble", "Make it rough", "Soften the edge", "Loudness"]);
    expect(s.gifts).toEqual([]);
  }
  test("of an effect begins with the guitar", beginsWithTheGuitar);
  // TRLC-LINKS: REQ-SND-951
  function beginsWithTheKey(): void {
    const s = seen(beginning("keys"), { instrument: true });
    expect(s.ends.map((e) => e.t)).toEqual(["keys", "out"]);
    expect(giftsOf(s)).toEqual([
      ["Make the tone", ["freq"]],
      ["Follow the key", ["gate", "gain"]],
    ]);
  }
  test("of an instrument begins with the key, and says which part takes what from it", beginsWithTheKey);
  // TRLC-LINKS: REQ-SND-951
  function onlyThePipesTakeThePitch(): void {
    const s = seen(template("seen-organ"), { instrument: true });
    const pitch = giftsOf(s).filter(([, takes]) => takes.includes("freq"));
    expect(pitch.map(([title]) => title)).toEqual(["Low pipe", "Middle pipe", "High pipe"]);
  }
  test("gives the pitch to the tones, not to what adds them", onlyThePipesTakeThePitch);
  // TRLC-LINKS: REQ-SND-951
  function knowsTheKeyOfTheLibrary(): void {
    const s = seen('in = library("inst.lib"); tone = os.osc(in.pitch); process = tone;', { instrument: true });
    expect(giftsOf(s)).toEqual([["Tone", ["freq"]]]);
  }
  test("knows what the library calls the pitch", knowsTheKeyOfTheLibrary);
  // TRLC-LINKS: REQ-SND-966
  function showsWhatAFrameHolds(): void {
    const s = seen('fx = library("fx_line.lib"); later = @(9); process = fx.insert1(30, 0, later);');
    expect(s.f.boxes.map((b) => b.title)).toEqual(["Later", "Mix with the untouched sound"]);
  }
  test("shows the effect that a frame of the library holds", showsWhatAFrameHolds);
  // TRLC-LINKS: REQ-SND-966
  function arrowsEndAtParts(): void {
    const s = seen("process = _ <: _, *(2) :> _;");
    const all = [...s.f.wires, ...s.outs].map((w) => arrives(s, w.d));
    expect(all.filter((x) => x)).toHaveLength(2); // at the part, and at the end
  }
  test("has arrowheads only where a wire arrives", arrowsEndAtParts);
  // TRLC-LINKS: REQ-SND-966
  function nothingCovers(standing: boolean): void {
    const { f, ends } = seen(beginning("keys"), { instrument: true, standing });
    const all = [...f.boxes, ...ends];
    const over = all.filter((a, i) =>
      all.slice(i + 1).some((b) => meet([a.x, a.w], [b.x, b.w]) && meet([a.y, a.h], [b.y, b.h])),
    );
    expect(over).toEqual([]);
  }
  test.each([false, true])("never lays one part over another (standing: %s)", nothingCovers);
});
