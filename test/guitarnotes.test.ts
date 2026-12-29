// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Guitar to MIDI in the preview's engine against the same module on this computer: every note, its time, its
// velocity and every bend, for played cases and recordings (library/midi/test/for_page.py). They need emcc and
// Python with numpy and scipy (PYTHON names it, else python3): without them they are skipped on a developer's
// computer, and fail in CI. GUITARSET names the directory of the recordings, which are not in the repository.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { Chain, ModuleNode, type ModuleSpec } from "../src/audio/dsp.ts";
import { BLOCK } from "../src/audio/instance.ts";
import { render } from "../src/audio/print.ts";
import type { NoteEvent } from "../src/audio/voices.ts";
import { specOf } from "../src/lib/faustmodule.ts";
import { infoFromC } from "../src/lib/source.ts";
import { compileC, hasEmcc } from "../tools/csound.mjs";
import { BUILD_MS } from "./builder.ts";

const PYTHON = process.env.PYTHON ?? "python3";
const TOOLS = hasEmcc() && spawnSync(PYTHON, ["-c", "import numpy, scipy"]).status === 0;
if (process.env.CI && !TOOLS) throw new Error("emcc and Python with numpy and scipy are needed.");
const LIBRARY = join(import.meta.dirname, "../../open-sharc-sounds/library");
const RATE = 48000;
/** An event with its time in samples; velocities and bends to the digits that the module's own host writes. */
type Event = [at: number, kind: string, value: number, velocity: number];
/** Played cases, without the recordings. */
const LEAST = 15;

// TRLC-LINKS: REQ-SND-788
function guitarToMidi(): ModuleSpec {
  const path = join(LIBRARY, "midi/guitar-to-midi.c");
  const info = infoFromC(readFileSync(path, "utf8"), readFileSync(path.replace(/c$/, "ui.json"), "utf8"));
  const { code, shape } = compileC(path, 0, info);
  return specOf(info, { key: "", main: { ...shape.main, code }, effect: null, second: null });
}
const digits = (x: number, n: number) => Number(x.toFixed(n));
// TRLC-LINKS: REQ-SND-788
function eventOf(at: number, e: NoteEvent): Event {
  if (e.t === "on") return [at, "on", e.note, digits(e.vel, 3)];
  if (e.t === "bend") return [at, "bend", digits(e.semitones, 4), 0];
  return [at, e.t, e.t === "off" ? e.note : 0, 0];
}
/** The events for a sound and a fifth of a second of silence, as the module's own host plays it. */
// TRLC-LINKS: REQ-SND-788
function inThePage(spec: ModuleSpec, sound: Float32Array): Event[] {
  const left = new Float32Array(Math.floor((sound.length + RATE / 5) / BLOCK) * BLOCK);
  left.set(sound.subarray(0, left.length));
  const node = new ModuleNode(spec, RATE);
  const found: Event[] = [];
  let at = 0;
  node.notes = (e) => found.push(eventOf(at + BLOCK, e));
  const blocks = left.length / BLOCK;
  for (const _ of render(new Chain([node]), { t: "audio", left, right: null }, blocks)) at += BLOCK;
  return found;
}

describe.runIf(TOOLS)("guitar to MIDI in the page", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-guitar-"));
  afterAll(() => rmSync(dir, { recursive: true }));
  // TRLC-LINKS: REQ-SND-788
  function sameEvents(): void {
    const { GUITARSET } = process.env;
    const script = join(LIBRARY, "midi/test/for_page.py");
    execFileSync(PYTHON, [script, dir, ...(GUITARSET ? [GUITARSET] : [])], { stdio: "pipe" });
    const cases = JSON.parse(readFileSync(join(dir, "cases.json"), "utf8")) as { name: string; events: Event[] }[];
    expect(cases.length).toBeGreaterThanOrEqual(GUITARSET ? LEAST + 2 : LEAST);
    const spec = guitarToMidi();
    cases.forEach(({ name, events }, i) => {
      const sound = new Float32Array(new Uint8Array(readFileSync(join(dir, `${i}.f32`))).buffer);
      expect(events.filter(([, kind]) => kind === "on").length, name).toBeGreaterThan(0);
      expect(inThePage(spec, sound), name).toEqual(events);
    });
  }
  test("finds the same notes and bends as the module on this computer", { timeout: BUILD_MS }, sameEvents);
});
