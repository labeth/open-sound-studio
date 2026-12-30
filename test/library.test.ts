// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Making the library of the page (npm run index), in a copy of the tools beside a library of three
// sounds. A script stands in for soundc: it notes how it was called, and refuses a sound named broken.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { IndexEntry } from "../src/state/library.ts";

const here = resolve(import.meta.dirname, "..");
const SOUNDC = `#!/bin/sh
echo "$@" >> "$(dirname "$0")/calls"
case "$2" in */broken.dsp) echo "error: no room for this sound" >&2; exit 1;; esac
cp "${here}/test/files/clean_boost.ohx" "$4"
`;
let dir = "";
let library = "";
// TRLC-LINKS: REQ-SND-718, REQ-SND-731
function copyOfTheTools(): void {
  dir = mkdtempSync(join(tmpdir(), "studio-library-"));
  library = join(dir, "open-sharc-sounds/library");
  for (const part of ["src", "tools", "package.json"])
    cpSync(join(here, part), join(dir, "open-sound-studio", part), { recursive: true });
  symlinkSync(join(here, "node_modules"), join(dir, "open-sound-studio/node_modules"));
  mkdirSync(join(dir, "open-sharc-sounds"), { recursive: true });
  symlinkSync(join(here, "../open-sharc-sounds/crates"), join(dir, "open-sharc-sounds/crates"));
  mkdirSync(join(library, "drive"), { recursive: true });
  for (const part of ["host", "lib"])
    cpSync(join(here, "../open-sharc-sounds/library", part), join(library, part), { recursive: true });
  writeFileSync(join(dir, "soundc"), SOUNDC, { mode: 0o755 });
  writeFileSync(join(library, "unproven.txt"), "# Read: no fault found.\nlibrary/drive/unsure.dsp\n");
  for (const name of ["sure", "unsure"]) add(name);
}
beforeEach(copyOfTheTools);
afterEach(() => rmSync(dir, { recursive: true }));
/** Each has a text of its own, as files that were made before are taken by the text of the sound. */
// TRLC-LINKS: REQ-SND-718
function add(name: string, more = ""): void {
  const source = readFileSync(join(here, "test/files/clean_boost.dsp"), "utf8");
  writeFileSync(join(library, `drive/${name}.dsp`), `${source}\n// ${name}\n${more}`);
}
// TRLC-LINKS: REQ-SND-718, REQ-SND-731
function index(soundc = join(dir, "soundc"), more: NodeJS.ProcessEnv = {}) {
  const env = { ...process.env, ...more, SOUNDC: soundc, STUDIO_LIBRARY: "", FAUST_WASM: join(here, "public/faust") };
  return spawnSync(process.execPath, [join(dir, "open-sound-studio/tools/build-index.mjs")], { env, encoding: "utf8" });
}
// TRLC-LINKS: REQ-SND-718
function shipped(): Pick<IndexEntry, "slug" | "ohx" | "experimental">[] {
  const { sounds } = JSON.parse(readFileSync(join(dir, "open-sound-studio/public/library/index.json"), "utf8"));
  return sounds.map(({ slug, ohx, experimental }: IndexEntry) => ({ slug, ohx, experimental }));
}
// TRLC-LINKS: REQ-SND-792
function onlyTheListedAreExperimental(): void {
  expect(index()).toMatchObject({ status: 0, stderr: "" });
  expect(shipped()).toEqual([
    { slug: "drive-sure", ohx: "s/drive-sure.ohx" },
    { slug: "drive-unsure", ohx: "s/drive-unsure.ohx", experimental: true },
  ]);
  const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").sort();
  expect(calls).toEqual([
    expect.stringMatching(/^build \S+\/drive\/sure\.dsp -o \S+\.ohx$/),
    expect.stringMatching(/^build \S+\/drive\/unsure\.dsp -o \S+\.ohx --experimental$/),
  ]);
}
test("only the sounds of the list of unproven ones are built as experimental", onlyTheListedAreExperimental);
// TRLC-LINKS: REQ-SND-792
function markedWithoutABuilder(): void {
  expect(index("")).toMatchObject({ status: 0, stderr: "" });
  expect(shipped()).toEqual([
    { slug: "drive-sure", ohx: null },
    { slug: "drive-unsure", ohx: null, experimental: true },
  ]);
}
test("an unproven sound has its mark in a page that is made without the builder", markedWithoutABuilder);
// TRLC-LINKS: REQ-SND-793
function aFailureStops(name: string, more: string, why: string): void {
  expect(index()).toMatchObject({ status: 0, stderr: "" });
  const before = shipped();
  add(name, more);
  const { status, stderr } = index();
  expect(status).toBe(1);
  expect(stderr).toContain(`drive/${name}.dsp: ${why}`);
  expect(stderr).not.toContain("sure.dsp");
  expect(shipped()).toEqual(before);
  expect(existsSync(join(dir, "open-sound-studio/public/library/s/drive-sure.ohx"))).toBe(true);
}
test("a sound that soundc refuses stops the step with its name", () =>
  aFailureStops("broken", "", "unit build: error: no room for this sound"));
test("a sound that the preview cannot compile stops the step with its name", () =>
  aFailureStops("wrong", "process = nothing_of_this_name;", "line "));
// TRLC-LINKS: REQ-SND-793
function soundsInCNeedTheirCompiler(): void {
  for (const end of ["c", "ui.json"])
    cpSync(join(here, `../open-sharc-sounds/library/amp/capture.${end}`), join(library, `drive/spoken.${end}`));
  const noEmcc = { PATH: "/nowhere" };
  const { status, stderr } = index(undefined, noEmcc);
  expect(status).toBe(1);
  expect(stderr).toContain("drive/spoken.c: it cannot be heard without emcc");
  expect(existsSync(join(dir, "open-sound-studio/public/library"))).toBe(false);
  expect(index("", noEmcc)).toMatchObject({ status: 0, stdout: expect.stringContaining("emcc is missing") });
}
test("a library with unit files is not made without the compiler of its sounds in C", soundsInCNeedTheirCompiler);
