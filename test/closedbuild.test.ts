// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Sources that name files outside their own: the builder of the page, which gets the code of others, has no files to
// give. A file with a word that is nowhere else stands for one of the player's.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { BuildRequest } from "../src/lib/unitbuild.ts";
import { describeWithBuilder } from "./builder.ts";

type Tool = typeof import("../builder/builder.mjs");
const PAGE = new URL("../public/unit/", import.meta.url);
const WORD = "xyzzy_4711";
const dir = mkdtempSync(join(tmpdir(), "studio-private-"));
afterAll(() => rmSync(dir, { recursive: true }));
/** A private file that is C, Faust and assembler, each of which would work if it were read. */
// TRLC-LINKS: REQ-SND-695
function secret(name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
}
/** What the compilers say of a file that is not there, and of ways to a file that they do not have at all. */
const REFUSED =
  /file not found|unable to open file|file-scope assembly must not contain|soundfile is not supported|calls a function whose memory accesses are not known|internal error in Faust/;
const H = secret("secret.h", `#error ${WORD}\n`);
const LIB = secret("secret.lib", `${WORD} = 1;\n`);
const DSP = secret("secret.dsp", `declare name "${WORD}"; process = _;\n`);
const upTo = (path: string) => relative("/a/b/c", path);

const DECLARES = `declare name "Peek";
declare author "Test";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Looks around.";
declare helix_module "org.test.peek";
declare helix_class "utility";`;
const C = (line: string) => `/* ${DECLARES} */
#include "block.h"
${line}
static int init(void *st) { (void)st; return 1; }
static void param(void *st, uint32_t i, float v) { (void)st; (void)i; (void)v; }
static void process(void *st, float *const *in, float *const *out, uint32_t n)
{
    (void)st;
    for (uint32_t i = 0; i < n; i++) out[0][i] = in[0][i];
}
const blk_class module_class = { 0u, 1u, 1u, 0u, 0, 4u, init, param, process, 0, 0, 0 };
`;
// TRLC-LINKS: REQ-SND-695
async function build(lang: BuildRequest["lang"], source: string) {
  const { build: run } = (await import(new URL("builder.mjs", PAGE).href)) as Tool;
  const ui = lang === "c" ? "[]" : null;
  const whole = lang === "c" ? source : `${DECLARES}\n${source}`;
  const req: BuildRequest = { source: whole, lang, ui, name: "peek", presets: null, experimental: false };
  return run(req, () => {}, { code: readFileSync(new URL("builder.wasm", PAGE)) });
}

describeWithBuilder(() => {
  // TRLC-LINKS: REQ-SND-695
  async function readsNothing(lang: BuildRequest["lang"], source: string): Promise<void> {
    const { ok, ohx, diagnostics } = await build(lang, source);
    expect(ok).toBe(false);
    expect(ohx).toBeUndefined();
    expect(diagnostics.find((d) => d.severity === "error")?.message).toMatch(REFUSED);
    expect(JSON.stringify(diagnostics)).not.toContain(WORD);
  }
  test.each([
    ["c", C(`#include "${H}"`)],
    ["c", C(`#include "${upTo(H)}"`)],
    ["c", C(`#include <${H}>`)],
    ["c", C(`__asm__(".include \\"${H}\\"");`)],
    ["faust", `import("${LIB}"); process = _;`],
    ["faust", `import("${upTo(LIB)}"); process = _;`],
    ["faust", `import("file://${LIB}"); process = _;`],
    ["faust", `process = _*library("${LIB}").${WORD};`],
    ["faust", `process = component("${DSP}");`],
    ["faust", `process = component("http://127.0.0.1:9/secret.dsp");`],
    ["faust", `process = _ : ffunction(float half(float), "${H}", "");`],
    // hidden from a reader of words: behind an old line end in a comment, and behind a page of notes
    ["faust", `// loud\rimport("${LIB}");\nprocess = _;`],
    ["faust", `// loud\rhalf = ffunction(float half(float), "${H}", "");\nprocess = _ : half;`],
    [
      "faust",
      `<mdoc><equation>component("</mdoc>")</equation></mdoc> half = ffunction(float half(float), "${H}", ""); // "\nprocess = _ : half;`,
    ],
    ["faust", `process = 0,_ : soundfile("s[url:{'${H}'}]", 1) : !,!,_;`],
  ] as const)("in %s reads nothing with %s", readsNothing);
  // TRLC-LINKS: REQ-SND-695
  async function worksWithoutTheNames(): Promise<void> {
    expect((await build("c", C(""))).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect((await build("faust", "process = _*0.5;")).ok).toBe(true);
  }
  test("and works without those names", worksWithoutTheNames);
});
