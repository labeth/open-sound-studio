// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Library sounds in C, compiled for the page as tools/build-index.mjs does it, in the preview's engine.
// They need emcc: without it they are skipped on a developer's computer, and fail in CI.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { Chain, ModuleNode, type ModuleSpec } from "../src/audio/dsp.ts";
import { BLOCK } from "../src/audio/instance.ts";
import type { Phrase } from "../src/audio/messages.ts";
import { render } from "../src/audio/print.ts";
import type { NoteEvent } from "../src/audio/voices.ts";
import { specOf as moduleSpec } from "../src/lib/faustmodule.ts";
import { infoFromC } from "../src/lib/source.ts";
import { compileC, hasEmcc } from "../tools/csound.mjs";

const EMCC = hasEmcc();
if (process.env.CI && !EMCC) throw new Error("emcc of Emscripten is not on the PATH.");
const BUILD_MS = 60_000;
const RATE = 48000;
const LIBRARY = join(import.meta.dirname, "../../open-sharc-sounds/library");

// TRLC-LINKS: REQ-SND-783
function sound(name: string, dir = LIBRARY): { spec: ModuleSpec; at: (label: string) => number } {
  const path = join(dir, `${name}.c`);
  const info = infoFromC(readFileSync(path, "utf8"), readFileSync(join(dir, `${name}.ui.json`), "utf8"));
  const half = (n: number) => {
    const { code, shape } = compileC(path, n, info);
    return { main: { ...shape.main, code }, effect: null };
  };
  const second = info.size === "unit" ? moduleSpec(info, { key: "", ...half(1), second: null }) : null;
  const spec = moduleSpec(info, { key: "", ...half(0), second });
  return { spec, at: (label) => info.params.findIndex((p) => p.label === label) };
}
/** One click after a while, for a chain that processes. */
const CLICK_AT = 4 * BLOCK;
const click: Phrase = { t: "audio", left: new Float32Array(RATE), right: null };
click.left[CLICK_AT] = 0.1;
// TRLC-LINKS: REQ-SND-708
function left(node: ModuleNode, blocks: number): number[] {
  const all: number[] = [];
  for (const { l } of render(new Chain([node]), click, blocks)) all.push(...l);
  return all;
}
// TRLC-LINKS: REQ-SND-708
function peak(x: ArrayLike<number>): number {
  return Array.from(x).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
}
/** What is heard a while after each of the events, at the end. */
// TRLC-LINKS: REQ-SND-709, REQ-SND-783
function played(spec: ModuleSpec, events: NoteEvent[], blocks: number): number {
  const chain = new Chain([new ModuleNode(spec, RATE)]);
  for (const e of events) {
    chain.event(e);
    for (const _ of render(chain, null, blocks));
  }
  return Math.max(...Array.from(render(chain, null, 100), ({ l, r }) => Math.max(peak(l), peak(r))));
}

describe.runIf(EMCC)("a sound in C", () => {
  const cabinet = sound("cab/ircab");
  const values = [1, ...cabinet.spec.info.params.slice(1).map((p) => p.def)];
  /** Two taps, the second half as strong and turned over. */
  const [FIRST, SECOND] = [3, 700];
  const response = new Float32Array(1920);
  response[FIRST] = 0.5;
  response[SECOND] = -0.25;

  /** The size of the tap at a place, which the cabinet's filters spread over a few samples. */
  // TRLC-LINKS: REQ-SND-783
  function near(y: number[], tap: number): number {
    return peak(y.slice(tap, tap + 8));
  }
  // TRLC-LINKS: REQ-SND-783
  function playsTheChosenResponse(): void {
    const y = left(new ModuleNode(cabinet.spec, RATE, { values, item: { kind: 1, data: response } }), 40).slice(
      CLICK_AT,
    );
    expect(peak(y)).toBeGreaterThan(0.01);
    expect(near(y, FIRST)).toBe(peak(y));
    expect(near(y, SECOND) / near(y, FIRST)).toBeCloseTo(0.5, 1);
    // A response with only the first tap sounds different, and none at all is the cabinet's own voice.
    const one = response.map((x, i) => (i === FIRST ? x : 0));
    const other = left(new ModuleNode(cabinet.spec, RATE, { values, item: { kind: 1, data: one } }), 40).slice(
      CLICK_AT,
    );
    expect(near(other, SECOND)).toBeLessThan(0.05 * peak(other));
    const none = left(new ModuleNode(cabinet.spec, RATE), 40).slice(CLICK_AT);
    expect(peak(none.slice(20, 300))).toBeGreaterThan(5 * peak(y.slice(20, 300)));
  }
  test("plays the impulse response that is chosen, and its own voice without one", playsTheChosenResponse);
  // TRLC-LINKS: REQ-SND-783
  function runsForEachSide(): void {
    const node = new ModuleNode(cabinet.spec, RATE, { values, item: { kind: 1, data: response }, twice: true });
    const input = { l: new Float32Array(BLOCK), r: new Float32Array(BLOCK).fill(0.2) };
    for (let i = 0; i < 40; i++) node.process(input);
    expect(peak(node.out.l)).toBe(0);
    expect(peak(node.out.r)).toBeGreaterThan(0.01);
  }
  test("gives both sides of a stereo signal the response", runsForEachSide);
  // TRLC-LINKS: REQ-SND-716, REQ-SND-783
  function tooLongIsRefused(): void {
    const item = { kind: 1, data: new Float32Array(9_000_000) } as const;
    expect(() => new ModuleNode(cabinet.spec, RATE, { values, item })).toThrow(
      "This impulse response is too long for the preview.",
    );
  }
  test("refuses a response that does not fit into its memory", tooLongIsRefused);

  // TRLC-LINKS: REQ-SND-704, REQ-SND-783
  function followsItsControls(): void {
    const node = new ModuleNode(cabinet.spec, RATE, { values, item: { kind: 1, data: response } });
    const loud = peak(left(node, 40));
    node.setParam(cabinet.at("Level"), -24);
    left(node, 40);
    expect(peak(left(node, 40)) / loud).toBeCloseTo(10 ** (-24 / 20), 2);
  }
  test("follows its controls by their order", followsItsControls);

  // TRLC-LINKS: REQ-SND-709, REQ-SND-783
  function pianoPlaysNotes(): void {
    const { spec } = sound("keys/piano");
    expect([spec.main.nIn, spec.second?.main.nIn]).toEqual([0, 2]);
    const [soft, hard] = [0.2, 1].map((vel) => played(spec, [{ t: "on", note: 60, vel }], 300));
    expect(soft).toBeGreaterThan(0.001);
    expect(hard).toBeGreaterThan(2 * soft);
    const on: NoteEvent = { t: "on", note: 60, vel: 0.8 };
    const off: NoteEvent = { t: "off", note: 60 };
    const rings = played(spec, [{ t: "sustain", on: true }, on, off], 1500);
    const damped = played(spec, [on, off], 1500);
    expect(played(spec, [on, { t: "panic" }], 1500)).toBeLessThan(0.5 * rings);
    expect(damped).toBeLessThan(0.5 * rings);
  }
  test("on both DSPs plays, holds and ends notes", { timeout: BUILD_MS }, pianoPlaysNotes);
  // TRLC-LINKS: REQ-SND-710, REQ-SND-783
  function drumHearsItsNote(): void {
    const { spec } = sound("kick", join(import.meta.dirname, "files"));
    expect(spec.info.drumKeys).toMatchObject([{ note: 36, label: "Pad" }]);
    const chain = new Chain([new ModuleNode(spec, RATE)]);
    chain.event({ t: "on", note: 36, vel: 0.5 });
    for (const { l } of render(chain, null, 3)) expect(l[0]).toBe(0.75);
  }
  test("a drum is told of its note, and no control moves for it", drumHearsItsNote);
  /** A string that is plucked at the start: harmonics that decay. */
  // TRLC-LINKS: REQ-SND-788
  function pluck(hz: number, seconds: number): Phrase {
    const at = (i: number, k: number) => Math.sin((2 * Math.PI * hz * k * i) / RATE) / k;
    const string = (i: number) => 0.2 * Math.exp((-3 * i) / RATE) * (at(i, 1) + at(i, 2) + at(i, 3));
    const left = Float32Array.from({ length: seconds * RATE }, (_, i) => string(i));
    return { t: "audio", left, right: null };
  }
  const A3 = { hz: 220, note: 57 };
  const HALF_A_SECOND = RATE / BLOCK / 2;
  // TRLC-LINKS: REQ-SND-788
  function guitarSendsNotes(): void {
    const node = new ModuleNode(sound("midi/guitar-to-midi").spec, RATE);
    const keys = new Chain([]);
    const heard: NoteEvent[] = [];
    keys.event = (e) => heard.push(e);
    const chain = new Chain([node], { chain: keys, gain: { l: 1, r: 1 } });
    const run = () => [...render(chain, pluck(A3.hz, 1), HALF_A_SECOND)];
    run();
    expect(heard.filter((e) => e.t === "on")).toEqual([{ t: "on", note: A3.note, vel: expect.closeTo(0.5, 0) }]);
    expect(heard.some((e) => e.t === "panic")).toBe(false);
    node.on = false;
    expect(heard.at(-1)).toEqual({ t: "panic" });
    heard.length = 0;
    run();
    expect(heard).toEqual([]);
  }
  test("finds the note of a guitar, and ends it when it is switched off", { timeout: BUILD_MS }, guitarSendsNotes);
  // TRLC-LINKS: REQ-SND-788
  function anotherPartPlaysThem(): void {
    const guitar = [new ModuleNode(sound("midi/guitar-to-midi").spec, RATE)];
    const piano = new Chain([new ModuleNode(sound("keys/piano").spec, RATE)]);
    const chain = new Chain(guitar, { chain: piano, gain: { l: 0.5, r: 0 } });
    const all = Array.from(render(chain, pluck(A3.hz, 1), HALF_A_SECOND), () => [
      chain.alongside("l", 0),
      0.5 * piano.out.l[0],
      chain.alongside("r", 0),
    ]);
    expect(peak(all.map(([l]) => l))).toBeGreaterThan(0.0005);
    expect(all.every(([l, half, r]) => l === half && r === 0)).toBe(true);
  }
  test("gives its notes to another part, at the level of that part", { timeout: BUILD_MS }, anotherPartPlaysThem);
  // TRLC-LINKS: REQ-SND-783
  function wrongPanelIsRefused(): void {
    const path = join(LIBRARY, "cab/ircab.c");
    const info = infoFromC(readFileSync(path, "utf8"), readFileSync(join(LIBRARY, "cab/ircab.ui.json"), "utf8"));
    const [a, b, ...rest] = info.params;
    expect(() => compileC(path, 0, { ...info, params: [b, a, ...rest] })).toThrow("other controls");
  }
  test("whose panel names its controls in another order is refused", wrongPanelIsRefused);
});
