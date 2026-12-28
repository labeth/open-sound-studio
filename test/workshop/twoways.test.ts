// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Side by side and around again, at every part of both beginnings; and what comes back stays bounded, whatever is in the
// loop.
import { describe, expect, test } from "vitest";
import { changed } from "../../src/workshop/edit.ts";
import { measure } from "../../src/workshop/measure.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { definitionsOf, everyPart } from "../../src/workshop/tree.ts";
import { evenedOut, type Shape, shaped, throughQuietly } from "../../src/workshop/twoways.ts";
import type { Way } from "../../src/workshop/ways.ts";
import { good } from "../helpers.ts";
import { type Beginning, beginning, heard, PLAYED, placesIn, short, withWay } from "./helpers.ts";

const BEGINNINGS: Beginning[] = ["guitar", "keys"];
const KINDS: Shape[] = ["beside", "around"];
// TRLC-LINKS: REQ-SND-985
async function wave(text: string, which: Beginning): Promise<Float32Array> {
  const { info, spec } = await good(text);
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: PLAYED[which] })[0].wave;
}
const top = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** The program with a shape around the part of its row that has this text, or around each of them. */
// TRLC-LINKS: REQ-SND-985
async function around(k: Shape, text: string): Promise<string[]> {
  const program = parse(text);
  const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
  const behind = (await placesIn(text)).flatMap((s) => (s.behind ? [s.behind] : []));
  return behind.flatMap((at) => {
    const w = shaped(k, { program, all: allDefinitions(program), outer, at });
    return w ? [withWay(text, w)] : [];
  });
}
describe.each(BEGINNINGS)("in the first sound for the %s", (which) => {
  // TRLC-LINKS: REQ-SND-985
  async function fits(k: Shape): Promise<void> {
    const text = beginning(which);
    const was = top(await wave(text, which));
    const all = await around(k, text);
    expect(all.length).toBeGreaterThan(1);
    // (the first part of an instrument takes no sound in, so that it is not offered there)
    for (const now of which === "keys" ? all.slice(1) : all) {
      const t = top(await wave(now, which));
      expect.soft(t, now.slice(-300)).toBeGreaterThan(0.01);
      expect.soft(t / was, now.slice(-300)).toBeLessThan(4);
    }
  }
  test.each(KINDS)("“%s” fits at every part", fits);
});
describe("what goes around", () => {
  // TRLC-LINKS: REQ-SND-986
  async function staysBounded(part: string, again: string, louder: number): Promise<void> {
    const text = `import("stdfaust.lib");\npart = ${part};\nprocess = part;`;
    const [now] = await around("around", text);
    const full = now.replace("again = 0.5", `again = ${again}`).replace("time = 280", "time = 2");
    const out = await wave(full, "guitar");
    expect(out.every(Number.isFinite)).toBe(true);
    // what goes into the part is never more than the guitar and what comes back, which is below 1
    expect(top(out)).toBeLessThanOrEqual((top(PLAYED.guitar.t === "audio" ? PLAYED.guitar.left : out) + 1) * louder);
  }
  test.each([
    ["*(1)", "0.95", 1],
    ["*(100)", "0.95", 100],
    ["*(10 * (1 + os.osc(7)))", "0.95", 20],
    ["*(-40)", "0.95", 40],
  ])("never grows without end through %s", staysBounded);
});
describe("the first setting of what goes around", () => {
  const part = "make_it_rough";
  // TRLC-LINKS: REQ-SND-986
  async function diesAway(): Promise<void> {
    const text = beginning("guitar");
    const program = parse(text);
    const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
    const at = everyPart(outer.body).find((x) => x.t === "name" && x.text === part)!;
    const loud = async (t: string) => (await heard(t, PLAYED.guitar)).loud;
    const [a, b] = await Promise.all(throughQuietly({ program, at }).map((c) => loud(changed(text, c))));
    expect(b - a, "it makes much of a quiet sound").toBeGreaterThan(10);
    const w = shaped("around", { program, all: allDefinitions(program), outer, at })!;
    const played = short(PLAYED.guitar);
    const levels = async (way: Way) => {
      const { wave } = await heard(withWay(text, way), played);
      const round = (n: number) => top(wave.subarray(24000 + n * 13440, 24000 + (n + 1) * 13440));
      return [round(1), round(3), round(5)];
    };
    const [first, third, fifth] = await levels(evenedOut(w, 10 ** ((b - a) / 20)));
    expect(first).toBeGreaterThan(0.01);
    expect(third).toBeLessThan(first / 1.5);
    expect(fifth).toBeLessThan(third / 1.5);
  }
  test("dies away round by round, also through a distortion", diesAway);
});
