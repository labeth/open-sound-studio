// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { collect, fileOf, parseBundle, withFile, writeBundle } from "../src/lib/bundle.ts";

const TEXT = 'import("a.lib");\nprocess = _;\n';
const BUNDLE = `${TEXT}//@file a.lib\nx = 1;\n//@file b.lib\ny = 2;\n`;
// TRLC-LINKS: REQ-SND-727
function aBundleIsTakenApartAndPutTogetherAgain(): void {
  const b = parseBundle(BUNDLE);
  expect(b).toEqual({
    text: TEXT,
    files: [
      { name: "a.lib", text: "x = 1;\n" },
      { name: "b.lib", text: "y = 2;\n" },
    ],
  });
  expect(writeBundle(b)).toBe(BUNDLE);
}
test("a bundle is taken apart and put together again", aBundleIsTakenApartAndPutTogetherAgain);
// TRLC-LINKS: REQ-SND-727
function oneFileIsReadAndChangedWithoutTouchingTheOthers(): void {
  expect(fileOf(BUNDLE, "a.lib")).toBe("x = 1;\n");
  expect(fileOf(BUNDLE, "")).toBe(TEXT);
  expect(withFile(BUNDLE, "a.lib", "x = 3;\n")).toBe(BUNDLE.replace("x = 1", "x = 3"));
  expect(withFile(BUNDLE, "", "process = 0;\n")).toBe(BUNDLE.replace(TEXT, "process = 0;\n"));
}
test("one file is read and changed without touching the others", oneFileIsReadAndChangedWithoutTouchingTheOthers);
// TRLC-LINKS: REQ-SND-727
function theNameIsRefused(name: string): void {
  expect(() => parseBundle(`x;\n//@file ${name}\ny`)).toThrow(/not the name of a file/);
}
test.each(["../x.lib", "/etc/passwd", "a/b.lib", ".profile", ""])("the name '%s' is refused", theNameIsRefused);
// TRLC-LINKS: REQ-SND-726
async function theFilesThatASourceNeedsAreAddedAlsoThoseThatAFileNeeds(): Promise<void> {
  const known: Record<string, string> = { "a.lib": 'b = library("b.lib");\n', "b.lib": "z = 1;\n" };
  const all = await collect(`import("stdfaust.lib"); ${TEXT}`, async (n) => known[n] ?? null);
  expect(parseBundle(all).files.map((f) => f.name)).toEqual(["a.lib", "b.lib"]);
  expect(await collect(all, async (n) => known[n] ?? null)).toBe(all);
}
test(
  "the files that a source needs are added, also those that a file needs",
  theFilesThatASourceNeedsAreAddedAlsoThoseThatAFileNeeds,
);
