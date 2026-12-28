// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the unit's builder remarks on a sound that it made: shown with the code, and gone when the code changes.
import { expect, type Locator, type Page } from "@playwright/test";
import { type Args, importFile, open } from "./helpers.ts";
import { test } from "./trace.ts";

const BUILT = { timeout: 120_000 };
/** A sound in C that is silent; `body` works on its state. */
// TRLC-LINKS: REQ-SND-652
function program(state: string, body: string): string {
  return `/* declare name "Remarks";
 * declare author "Test";
 * declare license "GPL-3.0-or-later";
 * declare helix_class "utility"; */
#include "block.h"
typedef struct { ${state} } state;
static int init(void *p) { (void)p; return 1; }
static void param(void *p, uint32_t i, float v) { (void)p, (void)i, (void)v; }
static void process(void *p, float *const *in, float *const *out, uint32_t n)
{
    state *s = p;
    (void)in;
${body}
    for (uint32_t i = 0; i < n; i++) out[0][i] = 0.0f;
}
const blk_class module_class = { .n_in = 1, .n_out = 1, .n_params = 0, .state_size = sizeof(state),
    .init = init, .param = param, .process = process };
`;
}
const LEAVES = program("float a[4], b[4]; uint32_t at;", "    s->a[s->at & 7u] = 1.0f;\n    s->at++;");
const LINE = LEAVES.split("\n").findIndex((l) => l.includes("s->a[")) + 1;
/** A delay written out step by step, and an index out of its end: the check follows it back and comes to its limit. */
const STEPS = 250;
const LONG = program(
  `uint32_t c[${STEPS + 1}]; float a[4];`,
  [
    ...Array.from({ length: STEPS }, (_, i) => `    s->c[${STEPS - i}] = s->c[${STEPS - i - 1}];`),
    "    s->c[0] = 1u;",
    `    s->a[s->c[${STEPS}] & 3u] = 1.0f;`,
  ].join("\n"),
);
/** Opens the source in the editor. */
// TRLC-LINKS: REQ-SND-652
async function opened(page: Page, source: string): Promise<Locator> {
  await open(page);
  await importFile(page, { name: "remarks.c", mimeType: "text/plain", buffer: Buffer.from(source) });
  await page.getByRole("button", { name: "Edit" }).click();
  return page.locator(".problems");
}
// TRLC-LINKS: REQ-SND-652
async function leavesItsArray({ page }: Args): Promise<void> {
  test.slow();
  const problems = await opened(page, LEAVES);
  await page.getByRole("button", { name: "Check the size" }).click();
  const remark = problems.getByRole("button", { name: /may go past the end of its array/ });
  await expect(remark).toContainText(`Line ${LINE}`, BUILT);
  await remark.click();
  await expect(page.locator(".cm-activeLine")).toContainText("s->a[s->at & 7u]");
  await page.locator(".cm-content").press("Control+End");
  await page.keyboard.type("/* changed */");
  await expect(remark).toHaveCount(0);
}
test("a sound that may leave its array is built, and the code says where", leavesItsArray);
// TRLC-LINKS: REQ-SND-652
async function checkGaveUp({ page }: Args): Promise<void> {
  test.slow();
  const problems = await opened(page, LONG);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Build without limits, as experimental" }).click();
  await expect(problems).toContainText("The check of its memory was not finished", BUILT);
  await expect(page.getByText("Experimental", { exact: true })).toBeVisible();
}
test("an experimental sound whose memory check gave up says so", checkGaveUp);
