// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { overLimit } from "../src/lib/diagnostics.ts";
import licences from "../src/licences.json";
import { documented } from "../tools/functions.mjs";

interface LockEntry {
  dev?: boolean;
  optional?: boolean;
  version: string;
  license: string;
}
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const lock = JSON.parse(read("../package-lock.json")) as { packages: Record<string, LockEntry> };
const nameOf = (path: string) => path.replace(/^.*node_modules\//, "");
// TRLC-LINKS: REQ-SND-757
function theAboutPageNamesEveryLibraryInThePageWithItsLicence(): void {
  const shipped = Object.entries(lock.packages)
    .filter(([path, p]) => path && !p.dev && !p.optional)
    .map(([path, p]) => [nameOf(path), p.license]);
  expect(licences.libraries.map((l) => [l.name, l.licence]).sort()).toEqual(shipped.sort());
}
test(
  "the About page names every library in the page with its licence",
  theAboutPageNamesEveryLibraryInThePageWithItsLicence,
);
// TRLC-LINKS: REQ-SND-757
function docsThirdPartyMdListsEveryNpmPackageAlsoThoseForDevelopment(): void {
  const doc = read("../../docs/third-party.md");
  const direct = lock.packages[""] as unknown as { dependencies: object; devDependencies: object };
  for (const name of [
    ...Object.keys(direct.dependencies),
    ...Object.keys(direct.devDependencies),
    ...licences.libraries.map((l) => l.name),
  ])
    expect(doc).toContain(`\`${name}\``);
}
test(
  "docs/third-party.md lists every npm package, also those for development",
  docsThirdPartyMdListsEveryNpmPackageAlsoThoseForDevelopment,
);
// TRLC-LINKS: REQ-SND-757
function theAboutPageNamesEveryLibraryInRust(): void {
  const locks = ["src-tauri", "convert", "builder", "screen"].map((d) => read(`../${d}/Cargo.lock`));
  const packages = locks.join("\n").split("[[package]]");
  const names = packages.filter((p) => p.includes("\nsource =")).map((p) => /name = "([^"]+)"/.exec(p)![1]);
  expect(licences.native.map((l) => l.name).sort()).toEqual([...new Set(names)].sort());
  const doc = read("../../docs/third-party.md");
  expect(names.filter((n) => !doc.includes(`\`${n}\``))).toEqual([]);
}
test("the About page names every library in Rust", theAboutPageNamesEveryLibraryInRust);
// TRLC-LINKS: REQ-SND-1007
function dataThatAPartWasTrainedOnIsCredited(): void {
  const rows = read("../../docs/third-party.md").split("\n");
  expect(licences.data).not.toEqual([]);
  for (const { file, licence, source, terms } of licences.data) {
    expect(read(`../src/lib/practice/${file}`)).not.toBe("");
    // (a data set may have other rows, for other uses)
    const credits = rows.filter((r) => r.startsWith("|") && [file, licence, source, terms].every((x) => r.includes(x)));
    expect(credits, `one row for ${file} with its data set and licence`).toHaveLength(1);
  }
}
test(
  "the data that a part was trained on is credited in About and in the list of the docs",
  dataThatAPartWasTrainedOnIsCredited,
);
// TRLC-LINKS: REQ-SND-758
function aDocumentedFunctionGivesItsNameUseAndFirstWords(): void {
  const lib =
    "//---------------`(fi.)lowpass`------------\n// Nth-order low pass.\n//\n// #### Usage\n//\n// ```\n// _ : lowpass(N,fc) : _\n// ```\n//----\nlowpass = 1;\n" +
    "//---`(ba.)if`---\n// One or the other.\n\n// It is strict.\n//\n// #### Usage\n//\n// *   `if(cond, then, else) : _`\n//---\nif = 1;\n";
  expect(documented(lib)).toEqual([
    ["fi.lowpass", "_ : lowpass(N,fc) : _", "Nth-order low pass."],
    ["ba.if", "if(cond, then, else) : _", "One or the other. It is strict."],
  ]);
}
test("a documented function gives its name, use and first words", aDocumentedFunctionGivesItsNameUseAndFirstWords);
// TRLC-LINKS: REQ-SND-729
function aSoundOverALimitIsToldFromOtherErrors(): void {
  const e = (message: string) => [{ severity: "error" as const, line: 0, col: 0, message }];
  expect(overLimit(e("250000 cycles per block: the limit is 210000"))).toMatch(/250000/);
  expect(overLimit(e("undefined symbol : x"))).toBeNull();
}
test("a sound over a limit is told from other errors", aSoundOverALimitIsToldFromOtherErrors);
