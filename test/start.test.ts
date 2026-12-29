// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

/** Runs start.sh in a folder that has only these checkouts beside it. */
// TRLC-LINKS: REQ-SND-767
function start(beside: string[], ...args: string[]): { status: number | null; stderr: string } {
  const all = mkdtempSync(join(tmpdir(), "clean-"));
  for (const d of ["open-sound-studio", ...beside]) mkdirSync(join(all, d), { recursive: true });
  const script = join(all, "open-sound-studio/start.sh");
  copyFileSync(join(import.meta.dirname, "../start.sh"), script);
  const env = { ...process.env, FAUST_WASM: join(all, "none") };
  const { status, stderr } = spawnSync("bash", [script, ...args], { encoding: "utf8", env });
  rmSync(all, { recursive: true });
  return { status, stderr };
}
const PAGE = ["open-sharc-sounds", "open-sharc-toolchain", "open-helixlt-sim", "open-helixlt-firmware"];
// TRLC-LINKS: REQ-SND-767
function namesWhatIsMissing(beside: string[], args: string[], says: RegExp): void {
  const { status, stderr } = start(beside, ...args);
  expect(status).toBe(1);
  expect(stderr).toMatch(says);
}
test.each<[string[], string[], RegExp]>([
  [[], [], /open-sharc-sounds is missing; clone it to/],
  [PAGE.slice(0, 1), [], /open-sharc-toolchain is missing; clone it to/],
  [PAGE.slice(0, 3), [], /open-helixlt-firmware is missing/],
  [PAGE, ["native"], /open-helixlt-sdk is missing/],
  [PAGE, ["other"], /usage/],
  [PAGE, [], /cannot build Faust for the page/],
])("beside %j, start.sh %j names what it lacks", namesWhatIsMissing);
