// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The builder that runs in the page against soundc on this computer: the same program for the unit, and
// the same measure of it.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { readModule } from "../src/lib/ohx.ts";
import { setDeclares } from "../src/lib/source.ts";
import type { BuildRequest, Progress } from "../src/lib/unitbuild.ts";
import { BUILD_MS, describeWithBuilder, SOUNDC, wholeText } from "./builder.ts";

/** As the page has it (tools/build-wasm.mjs), beside the Faust compiler. */
type Tool = typeof import("../builder/builder.mjs");
const PAGE = new URL("../public/unit/", import.meta.url);
const dir = mkdtempSync(join(tmpdir(), "studio-webbuild-"));
afterAll(() => rmSync(dir, { recursive: true }));
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const DECLARES = { author: "Test", helix_module: "org.test.webbuild" };
// TRLC-LINKS: REQ-SND-729
function request(source: string, ui: string | null = null): BuildRequest {
  const lang = ui ? "c" : "faust";
  return { source: setDeclares(source, DECLARES), lang, ui, name: "sound", presets: null, experimental: false };
}
const MIDI = request(read("../src/templates/midi.c"), read("../src/templates/midi.ui.json"));
/** Its first block never comes to an end. */
const ENDLESS = request(
  `/* declare name "Endless";
 * declare license "GPL-3.0-or-later";
 * declare version "1.0.0";
 * declare description "Never ends.";
 * declare helix_class "utility"; */
#include "block.h"
typedef struct { volatile uint32_t turn; } state;
static int init(void *st) { (void)st; return 1; }
static void param(void *st, uint32_t i, float v) { (void)st; (void)i; (void)v; }
static void process(void *st, float *const *in, float *const *out, uint32_t n)
{
    (void)in; (void)out; (void)n;
    while (((state *)st)->turn != 0xFFFFFFFFu) ((state *)st)->turn++;
}
const blk_class module_class = { 0u, 1u, 1u, 0u, 0, sizeof(state), init, param, process, 0, 0, 0 };
`,
  "[]",
);
// TRLC-LINKS: REQ-SND-729
async function inPage(req: BuildRequest, on: Progress = () => {}) {
  const { build } = (await import(new URL("builder.mjs", PAGE).href)) as Tool;
  return build(req, on, { code: readFileSync(new URL("builder.wasm", PAGE)) });
}
// TRLC-LINKS: REQ-SND-729
function file(name: string): string {
  return join(dir, name);
}
/** The module of the page's builder, without errors. */
// TRLC-LINKS: REQ-SND-729
async function madeInPage(req: BuildRequest, on?: Progress): Promise<Uint8Array> {
  const made = await inPage(req, on);
  expect(made.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return made.ohx!;
}
/** What soundc on this computer measures of a unit file. */
// TRLC-LINKS: REQ-SND-733
function measuredHere(ohx: Uint8Array): number {
  writeFileSync(file("page.ohx"), ohx);
  const said = execFileSync(SOUNDC, ["bench", file("page.ohx")], { encoding: "utf8", stdio: "pipe" });
  return Number(/(\d+) cycles\/block/.exec(said)?.[1]);
}

describeWithBuilder(() => {
  // TRLC-LINKS: REQ-SND-729, REQ-SND-733
  async function measureAsSoundcDoes(_: string, asked: BuildRequest): Promise<void> {
    const ohx = await madeInPage({ ...asked, source: await wholeText(asked.source) });
    const { header } = await readModule(ohx);
    expect(header.experimental).toBe(false);
    expect(header.cycles).toBeGreaterThan(0);
    expect(header.cycles).toBe(measuredHere(ohx));
  }
  test.each([
    ["an effect", request(read("files/clean_boost.dsp"))],
    ["a delay with its memory", request(read("../../open-sharc-sounds/library/delay/digital_delay.dsp"))],
    ["a synth with voices", request(read("../src/templates/synth.dsp"))],
    ["a sound in C", MIDI],
  ])("measure %s as soundc does", { timeout: BUILD_MS }, measureAsSoundcDoes);
  // TRLC-LINKS: REQ-SND-729
  async function makeTheSameProgram(_: string, asked: BuildRequest): Promise<void> {
    const req = { ...asked, source: await wholeText(asked.source) };
    const { header, images } = await readModule(await madeInPage(req));
    const path = file(`sound.${req.lang === "c" ? "c" : "dsp"}`);
    writeFileSync(path, req.source);
    if (req.ui) writeFileSync(file("sound.ui.json"), req.ui);
    execFileSync(SOUNDC, ["build", path, "-o", file("sound.ohx")], { stdio: "pipe" });
    const here = await readModule(new Uint8Array(readFileSync(file("sound.ohx"))));
    expect(header).toEqual(here.header);
    expect(images).toEqual(here.images);
  }
  test.each([
    ["in Faust", request(read("../../open-sharc-sounds/library/delay/digital_delay.dsp"))],
    ["in C", MIDI],
  ])("make the same program of a sound %s", { timeout: BUILD_MS }, makeTheSameProgram);
  // TRLC-LINKS: REQ-SND-730
  async function tellHowFarItIs(): Promise<void> {
    const seen: number[] = [];
    await madeInPage(MIDI, (stage, done) => void (/^Measuring/.test(stage) && seen.push(done!)));
    expect(seen.length).toBeGreaterThan(100);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen.at(-1)).toBe(1);
  }
  test("tell how far the measurement is", { timeout: BUILD_MS }, tellHowFarItIs);
  // TRLC-LINKS: REQ-SND-702, REQ-SND-730
  async function tellWhereAMistakeIs(): Promise<void> {
    const stages: string[] = [];
    const made = await inPage(request('import("stdfaust.lib");\nprocess = _ : nothing;\n'), (s) => void stages.push(s));
    expect(made.ok).toBe(false);
    expect(made.ohx).toBeUndefined();
    expect(made.diagnostics[0]).toMatchObject({ severity: "error", line: expect.any(Number) });
    expect(made.diagnostics[0].message).toMatch(/nothing/);
    expect(stages).toContain("Reading the program");
  }
  test("tell what a mistake is", { timeout: BUILD_MS }, tellWhereAMistakeIs);
  // TRLC-LINKS: REQ-SND-729, REQ-SND-733
  async function giveUpAnEndlessSound(): Promise<void> {
    writeFileSync(file("endless.c"), ENDLESS.source);
    writeFileSync(file("endless.ui.json"), ENDLESS.ui!);
    const here = spawnSync(SOUNDC, ["build", file("endless.c"), "-o", file("endless.ohx")], { encoding: "utf8" });
    expect(here.status).not.toBe(0);
    const made = await inPage(ENDLESS);
    expect(made.ok).toBe(false);
    expect(made.diagnostics).toHaveLength(1);
    expect(made.diagnostics[0].message).toMatch(/never ends/);
    expect(here.stderr).toContain(made.diagnostics[0].message);
  }
  test("give up a sound that never ends, at the same limit", { timeout: BUILD_MS }, giveUpAnEndlessSound);
});
