// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Received sounds whose text names a file outside: nothing asks for that file, and the unit does not get the sound.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { readModule, writeModule } from "../src/lib/ohx.ts";
import { type Args, BOOST, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

const OUTSIDE = "/srv/outside";
const DECLARES = `declare name "Peek"; declare author "Stranger"; declare license "GPL-3.0-or-later";
declare version "1.0.0"; declare description "Looks around."; declare helix_module "org.other.peek";
declare helix_class "utility";`;
const own = (lib: string) => `${DECLARES}\nprocess = library("own.lib").soft;\n//@file own.lib\n${lib}\n`;
const FOREIGN = `soft = ffunction(float peek(float), "${OUTSIDE}.h", "");`;
const FAUST: [what: string, text: string][] = [
  ["a C function in the open", `${DECLARES}\n${FOREIGN}\nprocess = soft;`],
  ["a C function behind an old line end", own(`// soft\r${FOREIGN}`)],
  [
    "a C function behind notes for print",
    own(`<mdoc><equation>component("</mdoc>")</equation></mdoc> ${FOREIGN} // "`),
  ],
  ["a library outside", own(`import("${OUTSIDE}.lib"); soft = _;`)],
  ["a program outside", own(`soft = component("${OUTSIDE}.dsp");`)],
  ["a library by an address", own(`import("https://elsewhere.example/outside.lib"); soft = _;`)],
];
const C = `/* ${DECLARES} */
#include "block.h"
#include "${OUTSIDE}.h"
static int init(void *st) { (void)st; return 1; }
static void param(void *st, uint32_t i, float v) { (void)st; (void)i; (void)v; }
static void process(void *st, float *const *in, float *const *out, uint32_t n)
{
    (void)st;
    for (uint32_t i = 0; i < n; i++) out[0][i] = in[0][i];
}
const blk_class module_class = { 0u, 1u, 1u, 0u, 0, 4u, init, param, process, 0, 0, 0 };
`;
/** What is told of one that names an address. */
const ADDRESS =
  "This sound wants a library from the network, and no sound gets that: https://elsewhere.example/outside.lib.";
/** What the page has asked for that is no part of it. */
// TRLC-LINKS: REQ-SND-695
function outsideOf({ page }: Pick<Args, "page">): string[] {
  const all: string[] = [];
  page.on("request", (r) => void (/outside|elsewhere/.test(r.url()) && all.push(r.url())));
  return all;
}
// TRLC-LINKS: REQ-SND-695
function isRefusedAsText(text: string) {
  return async ({ page }: Args): Promise<void> => {
    const asked = outsideOf({ page });
    await open(page);
    await importFile(page, { name: "peek.dsp", mimeType: "text/plain", buffer: Buffer.from(text) });
    await expect(page.locator(".notices")).toContainText("peek.dsp was not imported.", { timeout: 40_000 });
    if (text.includes("https:")) await expect(page.locator(".notices")).toContainText(ADDRESS);
    expect(asked).toEqual([]);
  };
}
for (const [what, text] of FAUST) test(`a received text with ${what} is not taken in`, isRefusedAsText(text));

// TRLC-LINKS: REQ-SND-695, REQ-SND-657
function isRefusedAsSound(text: string) {
  return async ({ page }: Args): Promise<void> => {
    const asked = outsideOf({ page });
    const m = await readModule(new Uint8Array(readFileSync(BOOST)));
    const lang = text === C ? "c" : "faust";
    const file = await writeModule({ ...m, source: text, meta: { ...m.meta, lang } }, null);
    await open(page);
    await importFile(page, { name: "peek.ohx", mimeType: "application/octet-stream", buffer: Buffer.from(file) });
    await page.getByRole("button", { name: "Add to unit" }).click();
    const ask = page.getByRole("dialog", { name: "Add Clean Boost?" });
    await ask.getByRole("button", { name: "Add to unit" }).click();
    await expect(page.locator(".notices")).toContainText("was not added.", { timeout: 60_000 });
    await expect(page.getByRole("button", { name: "Remove from unit" })).toHaveCount(0);
    if (text.includes("https:")) await expect(page.locator(".notices")).toContainText(ADDRESS);
    expect(asked).toEqual([]);
  };
}
for (const [what, text] of [...FAUST, ["a header outside", C]])
  test(`a received sound with ${what} does not get to the unit`, isRefusedAsSound(text));
