// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Breaks the studio's code on purpose, one change of test/breakages*.json at a time, and counts what the
// tests catch: node tools/breakages.mjs ["WORDS OF ONE BREAKAGE" ...]. First everything must pass
// unbroken. A breakage is caught when the broken studio builds and a test fails with its message. It
// changes the files in place and puts them back, so it wants a checkout without other changes; best is a
// clone beside this one. RUN names a program that each step goes through, such as one that waits for a
// free place on the computer.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { builds, tests } from "./testrun.mjs";

const THROUGH = process.env.RUN ? [process.env.RUN] : [];
const SPECS = readdirSync("e2e").filter((f) => f.endsWith(".spec.ts"));
const UNITS = ["vitest", "run", "--bail=1", "--exclude=test/breakages.test.ts"];
// TRLC-LINKS: REQ-SND-772
function page(spec) {
  return ["playwright", "test", `e2e/${spec}`, "-x", "--retries=1"];
}

/** The nearest tests first. */
// TRLC-LINKS: REQ-SND-772
function commandsFor({ file, spec }) {
  const nearest = SPECS.filter((f) => f.startsWith(spec));
  const specs = [...nearest, ...SPECS.filter((f) => !nearest.includes(f))];
  return [["vitest", "related", file, "--run", "--bail=1"], UNITS, ...specs.map(page)];
}
/** The first test that fails with its message ends it; else what there was besides passing. */
// TRLC-LINKS: REQ-SND-772
function outcome(b) {
  if (!builds(THROUGH)) return { is: "unbuilt" };
  let other;
  for (const command of commandsFor(b)) {
    const said = tests(command, THROUGH);
    if (said.is === "caught") return said;
    if (said.is !== "passed") other ??= said;
  }
  return other ?? { is: "passed" };
}
// TRLC-LINKS: REQ-SND-772
function broken(b) {
  const text = readFileSync(b.file, "utf8");
  try {
    writeFileSync(
      b.file,
      text.replace(b.from, () => b.to),
    );
    return outcome(b);
  } finally {
    writeFileSync(b.file, text);
  }
}
const WORDS = {
  caught: "caught",
  passed: "NOT CAUGHT",
  late: "does not count, a test ran out of time, alone too",
  unclear: "does not count, the tests stopped without naming one",
  unbuilt: "does not count, it does not build",
};
// TRLC-LINKS: REQ-SND-772
function told({ is, by }) {
  return by ? `${WORDS[is]}: "${by.name}": ${by.message}` : WORDS[is];
}
// TRLC-LINKS: REQ-SND-772
function mustPassUnbroken() {
  if (!builds(THROUGH)) throw new Error("The studio does not build as it is.");
  for (const command of [UNITS, ...SPECS.map(page)]) {
    const said = tests(command, THROUGH);
    if (said.is !== "passed") throw new Error(`Unbroken, ${command.slice(0, 3).join(" ")} fails: ${told(said)}`);
  }
}

if (execFileSync("git", ["status", "--porcelain", "src"], { encoding: "utf8" }))
  throw new Error("src has changes that are not committed.");
const asked = process.argv.slice(2);
const LISTS = ["test/breakages.json", "test/breakages-practice.json", "test/breakages-parts.json"];
const all = LISTS.flatMap((f) => JSON.parse(readFileSync(f, "utf8")));
const list = asked.length ? all.filter((b) => asked.some((words) => b.what.includes(words))) : all;
mustPassUnbroken();
console.log("Unbroken, everything passes");
let caught = 0;
for (const b of list) {
  const said = broken(b);
  caught += said.is === "caught" ? 1 : 0;
  console.log(`${b.requirement} ${b.what}: ${told(said)}`);
}
console.log(`${caught} of ${list.length} caught`);
process.exitCode = caught === list.length ? 0 : 1;
