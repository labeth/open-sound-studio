// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit in the page's memory has one name everywhere, and it is unlike that of the Practice page.
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** Also over the end of a line, with the signs of a comment or a quoted text in between. */
const OLD = /practice[-\s"\\/*]+unit\b/i;
const PLACES = ["src", "src-tauri/src", "../docs", "../model"];
// TRLC-LINKS: REQ-SND-741
function texts(): string[] {
  const all = PLACES.flatMap((p) => readdirSync(p, { recursive: true, encoding: "utf8" }).map((f) => `${p}/${f}`));
  return ["index.html", "DESIGN.md", "../README.md", ...all].filter((f) =>
    /\.(tsx?|html|svg|md|ya?ml|rs|json)$/.test(f),
  );
}
// TRLC-LINKS: REQ-SND-741
function isTheTrialUnitEverywhere(): void {
  const all = texts();
  for (const f of [
    "src/app.tsx",
    "src/dialogs/help.tsx",
    "src/pages/unit/connection.tsx",
    "../docs/editor-protocol.md",
  ])
    expect(all).toContain(f);
  expect(all.filter((f) => OLD.test(readFileSync(f, "utf8")))).toEqual([]);
  expect(readFileSync("src/pages/unit/connection.tsx", "utf8")).toContain('name="Trial unit"');
}
test("no page and no document has the old name of the trial unit", isTheTrialUnitEverywhere);
