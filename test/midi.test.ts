// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The C template on this computer: the notes that it makes of a string.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";

const dir = mkdtempSync(join(tmpdir(), "studio-midi-"));
const program = join(dir, "midi_host");
beforeAll(() => {
  const warnings = ["-std=c11", "-Wall", "-Wextra", "-Werror"];
  execFileSync("cc", [
    ...warnings,
    "-I",
    "../open-sharc-sounds/crates/soundpack/abi",
    "test/files/midi_host.c",
    "-o",
    program,
    "-lm",
  ]);
});
afterAll(() => rmSync(dir, { recursive: true }));

// TRLC-LINKS: REQ-SND-703
function playsTheKeyOf(_: string, hertz: number, key: number): void {
  expect(execFileSync(program, [String(hertz)], { encoding: "utf8" })).toBe(`on ${key}\noff ${key}\n`);
}
test.each([
  ["the low E of a bass", 41.2, 28],
  ["the low E", 82.41, 40],
  ["the A string", 110, 45],
  ["the high E", 329.63, 64],
  ["the high E an octave up", 659.3, 76],
])("%s is played once and let go", playsTheKeyOf);
