// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a run of the tests says about a broken studio. Only a test that fails with a message of its own
// shows that the tests notice something: a crash, or a test that ran out of time, does not.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

/** What vitest and Playwright say of a test, or of a step in it, that did not end in time. */
const TOO_LATE = /\bTest timed out in|\bTest timeout of|^TimeoutError|: Timeout \d+ms exceeded/;
const LONGEST = 240;
// TRLC-LINKS: REQ-SND-772
function failure(name, message = "") {
  const text = stripVTControlCharacters(message).replace(/\s+/g, " ").trim();
  return { name, message: text.slice(0, LONGEST), late: TOO_LATE.test(text) };
}
/** The tests that failed, from the JSON report of vitest. */
// TRLC-LINKS: REQ-SND-772
export function ofVitest({ testResults }) {
  const failed = testResults.flatMap((f) => f.assertionResults).filter((t) => t.status === "failed");
  return failed.map((t) => failure(t.fullName, t.failureMessages[0]));
}
// TRLC-LINKS: REQ-SND-772
function specsIn({ specs = [], suites = [] }) {
  return [...specs, ...suites.flatMap(specsIn)];
}
/** The same from the report of Playwright. */
// TRLC-LINKS: REQ-SND-772
export function ofPlaywright(report) {
  return specsIn(report)
    .filter((s) => !s.ok)
    .map((s) => failure(s.title, s.tests.at(-1)?.results.at(-1)?.error?.message));
}
/** `passed`, or `caught` and `late` with the test that says so, or `unclear`: it failed without one. */
// TRLC-LINKS: REQ-SND-772
export function verdict(passed, failures) {
  if (passed) return { is: "passed" };
  const own = failures.find((f) => f.message && !f.late);
  if (own) return { is: "caught", by: own };
  const late = failures.find((f) => f.late);
  return late ? { is: "late", by: late } : { is: "unclear" };
}

/** How each tool is told where its report goes: by an option, or by an environment variable. */
const TOOLS = {
  vitest: { read: ofVitest, option: "--outputFile", alone: "--maxWorkers=1" },
  playwright: { read: ofPlaywright, variable: "PLAYWRIGHT_JSON_OUTPUT_NAME", alone: "--workers=1" },
};
/** Runs a command; `through` is a program that it goes through, if any. */
// TRLC-LINKS: REQ-SND-772
function run(command, through, env = {}) {
  const [program, ...args] = [...through, "npx", ...command];
  return spawnSync(program, args, { stdio: "ignore", env: { ...process.env, ...env } }).status === 0;
}
// TRLC-LINKS: REQ-SND-772
export function builds(through) {
  return run(["vite", "build"], through);
}
// TRLC-LINKS: REQ-SND-772
function failuresIn(file, read) {
  try {
    return read(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return []; // It ended before it wrote a report.
  }
}
// TRLC-LINKS: REQ-SND-772
function once(command, through) {
  const { read, option, variable } = TOOLS[command[0]];
  const dir = mkdtempSync(join(tmpdir(), "studio-tests-"));
  const file = join(dir, "report.json");
  const to = option ? [`${option}=${file}`] : [];
  const passed = run([...command, "--reporter=json", ...to], through, variable && { [variable]: file });
  const said = verdict(passed, failuresIn(file, read));
  rmSync(dir, { recursive: true });
  return said;
}
/** Runs tests. What ran out of time runs once more, one test at a time. */
// TRLC-LINKS: REQ-SND-772
export function tests(command, through) {
  const said = once(command, through);
  return said.is === "late" ? once([...command, TOOLS[command[0]].alone], through) : said;
}
