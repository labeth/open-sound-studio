// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What is given to others names no folder of the computer that built it.
import { globSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { withoutFolder, withoutSourceFolder } from "../tools/copy-faust.mjs";
import { mustNameNoFolder, named, withoutPaths } from "../tools/nopaths.mjs";

const PUBLIC = join(import.meta.dirname, "../public");
const BESIDE = resolve(import.meta.dirname, "../../..");
// TRLC-LINKS: REQ-SND-641
function noPartNamesAFolder(file: string): void {
  expect(named(join(PUBLIC, file))).toEqual([]);
}
test.each([
  "screen/screen.wasm",
  "tools/convert.wasm",
  "unit/builder.wasm",
  "faust/libfaust-wasm.mjs",
  "faust/libfaust-wasm.wasm",
])("%s names none", noPartNamesAFolder);

// TRLC-LINKS: REQ-SND-641
function aFolderIsFound(): void {
  const dir = mkdtempSync(join(tmpdir(), "studio-nopaths-"));
  const file = join(dir, "part.bin");
  try {
    writeFileSync(file, Buffer.concat([Buffer.from([0, 255]), Buffer.from(`${BESIDE}/a.rs`), Buffer.from([0])]));
    expect(named(file)).toContain(BESIDE);
    expect(() => mustNameNoFolder(file)).toThrow("part.bin names folders of this computer");
    writeFileSync(file, "src/open-helixlt-sounds/a.rs");
    expect(named(file)).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true });
  }
}
test("a folder in a file is found", aFolderIsFound);

// TRLC-LINKS: REQ-SND-641
function flagsThatAreSetStay(): void {
  const flags = (env: Record<string, string>) => withoutPaths(env).CARGO_ENCODED_RUSTFLAGS.split("\x1f");
  expect(flags({ RUSTFLAGS: "-D warnings" }).slice(0, 2)).toEqual(["-D", "warnings"]);
  expect(flags({ RUSTFLAGS: "-D warnings", CARGO_ENCODED_RUSTFLAGS: "-g" })[0]).toBe("-g");
  const all = flags({});
  const at = (from: string) => all.findIndex((f) => f.startsWith(`--remap-path-prefix=${from}=`));
  expect(at(homedir())).toBe(0);
  expect(at(BESIDE)).toBeGreaterThan(0); // (the last one that fits counts)
}
test("flags that are set for the compiler stay, and the nearest folder counts", flagsThatAreSetStay);

// TRLC-LINKS: REQ-SND-641
function noConfigHasFlags(): void {
  const studio = resolve(import.meta.dirname, "..");
  expect(globSync(["*/Cargo.toml"], { cwd: studio }).length).toBeGreaterThan(4); // (it looks in the right place)
  expect(globSync([".cargo/*", "*/.cargo/*", "../.cargo/*"], { cwd: studio })).toEqual([]);
}
test("no crate has flags of its own that the mapping would replace", noConfigHasFlags);
// TRLC-LINKS: REQ-SND-641
function thePackerNamesNoFolder(): void {
  const text =
    'var PACKAGE_NAME="/build/work/x-y/libfaust-wasm.data",a="libfaust-wasm.data",b="datafile_/build/libfaust-wasm.data";';
  expect(withoutFolder(text)).toBe(
    'var PACKAGE_NAME="libfaust-wasm.data",a="libfaust-wasm.data",b="datafile_libfaust-wasm.data";',
  );
}
// TRLC-LINKS: REQ-SND-641
function sourcesKeepTheirLength(): void {
  const text = "\0\xff/build/a-b/faust-2.79.3/compiler/x.cpp\0/usr/share/faust\0";
  const now = withoutSourceFolder(Buffer.from(text, "latin1")).toString("latin1");
  expect(now).toBe("\0\xff///////////faust-2.79.3/compiler/x.cpp\0/usr/share/faust\0");
  expect(now).toHaveLength(text.length);
}
test("and its sources neither, with names as long as they were", sourcesKeepTheirLength);
test("the compiler in the page names no folder in which it was made", thePackerNamesNoFolder);
