// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Rust writes the folders of its sources into what it builds, for the messages of a fault. What is given to others
// must not name the folders of the computer that built it, so they get short names here.
//
//   node tools/nopaths.mjs run COMMAND...     runs a command that builds Rust, so that no folder is named
//   node tools/nopaths.mjs check FILE...      fails when a file names one
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** The folder that holds the checkouts of all the repositories. */
const BESIDE = resolve(import.meta.dirname, "../../..");
/** Each folder and the name that it gets; of two that fit, the later one counts. */
// TRLC-LINKS: REQ-SND-641
function folders() {
  const checkouts = readdirSync(BESIDE).filter((name) => name.startsWith("open-"));
  return [
    [homedir(), "home"],
    [process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "cargo"],
    [BESIDE, "src"],
    ...checkouts.map((name) => [realpathSync(join(BESIDE, name)), `src/${name}`]), // (one may be a link)
  ];
}
/** The environment for cargo. The encoded flags replace all others, so those that are set go along. Flags in a
 * .cargo/config.toml would be lost; no crate of the studio has one. */
// TRLC-LINKS: REQ-SND-641
export function withoutPaths(env = process.env) {
  const set = env.CARGO_ENCODED_RUSTFLAGS?.split("\x1f") ?? env.RUSTFLAGS?.split(" ") ?? [];
  const short = folders().map(([from, to]) => `--remap-path-prefix=${from}=${to}`);
  return { ...env, CARGO_ENCODED_RUSTFLAGS: [...set.filter(Boolean), ...short].join("\x1f") };
}
/** The folders of this computer that a file names. */
// TRLC-LINKS: REQ-SND-641
export function named(file) {
  const data = readFileSync(file);
  return [...new Set(folders().map(([from]) => from))].filter((from) => data.includes(from));
}
// TRLC-LINKS: REQ-SND-641
export function mustNameNoFolder(file) {
  const found = named(file);
  if (found.length) throw new Error(`${file} names folders of this computer: ${found.join(", ")}`);
}

if (process.argv[1] === import.meta.filename) {
  const [how, ...rest] = process.argv.slice(2);
  if (!rest.length || !["run", "check"].includes(how)) throw new Error("nopaths.mjs run COMMAND... | check FILE...");
  if (how === "check") rest.forEach(mustNameNoFolder);
  else execFileSync(rest[0], rest.slice(1), { stdio: "inherit", env: withoutPaths() });
}
