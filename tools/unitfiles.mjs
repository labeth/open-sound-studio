// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit file of a library sound, built with soundc when SOUNDC names it, and kept until the
// source changes. Its size is read from the file.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { promisify } from "node:util";
import { measuredOf, readModule } from "../src/lib/ohx.ts";

/** Changes when the builder does; without one, the files of the last builder are not used. */
// TRLC-LINKS: REQ-SND-731
export const builderHash = () => (process.env.SOUNDC ? String(statSync(process.env.SOUNDC).mtimeMs) : "none");
const run = promisify(execFile);
/** What soundc says when it fails, in one line. */
// TRLC-LINKS: REQ-SND-731
const reason = (e) =>
  String(e.stderr || e.message)
    .trim()
    .split("\n")
    .at(-1);
const unproven = readFileSync(new URL("../../open-sharc-sounds/library/unproven.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"));
/** Can soundc not prove the memory accesses of this sound yet? Then it is built as experimental and has that mark. */
// TRLC-LINKS: REQ-SND-792
export const isUnproven = (source) => unproven.some((path) => source.endsWith(`/${path}`));
// TRLC-LINKS: REQ-SND-731, REQ-SND-792
async function build(source, file) {
  try {
    const flags = isUnproven(source) ? ["--experimental"] : [];
    await run("nice", [process.env.SOUNDC, "build", source, "-o", file, ...flags]);
  } catch (e) {
    throw new Error(`unit build: ${reason(e)}`);
  }
}
const end = Date.now() + 60_000 * Number(process.env.UNIT_MINUTES ?? Infinity);
/** Path of the file and what it takes of a DSP; null when there is no builder or no time left. */
// TRLC-LINKS: REQ-SND-731, REQ-SND-733
export async function unitFile(source, file) {
  if (!existsSync(file)) {
    if (!process.env.SOUNDC || Date.now() > end) return null;
    await build(source, file);
  }
  const m = await readModule(new Uint8Array(readFileSync(file)));
  return { file, unitId: m.id, measured: measuredOf(m) };
}
