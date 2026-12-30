// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { inOurs, npmPackages, textsOf, written } from "../tools/notices.mjs";

const work = mkdtempSync(join(tmpdir(), "notices-"));
// TRLC-LINKS: REQ-SND-1003
function cleanUp(): void {
  rmSync(work, { recursive: true });
}
afterAll(cleanUp);
/** A package in a folder of its own, with these files. */
// TRLC-LINKS: REQ-SND-1003
function pack(name: string, files: Record<string, string> = {}) {
  const folder = join(work, name);
  mkdirSync(folder);
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
  return { name, version: "1.0.0", licence: "MIT", folder };
}
const MARIJN = "Copyright (C) 2018 by M\n";
const all = [
  pack("one", { "LICENSE-MIT": MARIJN, "README.md": "not a licence" }),
  pack("two", { "license.txt": MARIJN }),
  pack("bare"),
  pack("cssparser", { LICENSE: "Mozilla Public License" }),
  pack("selectors"),
  pack("dlopen2_derive"),
];
const named = (name: string) => all.find((p) => p.name === name)!;
describe("the licence texts", () => {
  // TRLC-LINKS: REQ-SND-1003
  function areThoseOfThePackage(): void {
    expect(textsOf(named("one"), all)).toEqual({ texts: [MARIJN] });
  }
  test("are those of the package", areThoseOfThePackage);
  // TRLC-LINKS: REQ-SND-1003
  function sayWhereElseTheyAreFrom(): void {
    expect(textsOf(named("selectors"), all).from).toContain("cssparser");
    const { texts, from } = textsOf(named("dlopen2_derive"), all);
    expect(texts[0]).toContain("Copyright (c) 2017 Szymon Wieloch");
    expect(from).toContain("https://github.com/OpenByteDev/dlopen2, commit ");
  }
  test("say where they are from when the package has none", sayWhereElseTheyAreFrom);
  // TRLC-LINKS: REQ-SND-1003
  function stopTheBuildWhenOneIsMissing(): void {
    const bare = { ...named("bare"), ...textsOf(named("bare"), all) };
    expect(() => written([bare])).toThrow("bare 1.0.0 has no licence text");
    expect(() => written([{ ...bare, texts: [" \n"] }])).toThrow("bare 1.0.0 has no licence text");
  }
  test("stop the build when one is missing", stopTheBuildWhenOneIsMissing);
  // TRLC-LINKS: REQ-SND-1003
  function areWrittenOnceForAllThatShareThem(): void {
    const text = written([named("one"), named("two")].map((p) => ({ ...p, ...textsOf(p, all) })));
    expect(text.split(MARIJN.trim())).toHaveLength(2);
    expect(text).toContain("one 1.0.0: MIT\ntwo 1.0.0: MIT\n");
  }
  test("are written once for all that share them", areWrittenOnceForAllThatShareThem);
  // TRLC-LINKS: REQ-SND-1003
  function areThereForEveryNpmPackage(): void {
    const packages = npmPackages();
    expect(packages.length).toBeGreaterThan(20);
    for (const p of packages)
      expect(textsOf(p, []).texts.join("\n"), p.name).toMatch(/copyright.+\d{4}|copyright.+\w/i);
  }
  test("are there for every npm package in the page", areThereForEveryNpmPackage);
  test("include hxtra with its copyright and GPL notice", () => {
    const text = written(inOurs([]));
    expect(text).toContain(
      "hxtra (HX Stomp RAM runner, WebUSB runner, and 3.80.0 patching layout) 1.2.1: GPL-3.0-or-later",
    );
    expect(text).toContain("Copyright (C) 2026 Derek Bui");
    expect(text).toContain("https://github.com/wisemandenny/hxtra");
    expect(text).toContain("GNU GENERAL PUBLIC LICENSE");
  });
});
