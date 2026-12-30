// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every message that the studio can give is met by a test: in the table of promises, or in another.
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// TRLC-LINKS: REQ-SND-776
function read(folder: string, kinds: RegExp): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((f) => kinds.test(f))
    .map((f) => readFileSync(`${folder}/${f}`, "utf8"));
}
/** Where a message begins in the source: a notice, an error, or the title of a note or an empty page. */
const BEGINS =
  /(?:notify\(|fail\(\s*e,|new Error\(|new Refuse\([\w.]+,|<(?:Note|Empty|Ask)[^<>]*? title=)\s*(?:\{[^"`]*?)?(["`])((?:\\.|(?!\1).)+)\1/gs;
/** The longest piece between the values that are put in. */
// TRLC-LINKS: REQ-SND-776
function core(text: string): string {
  const pieces = text.split(/\$\{[^}]*\}/).map((x) => x.trim());
  return pieces.reduce((a, b) => (b.length > a.length ? b : a));
}
// TRLC-LINKS: REQ-SND-776
function everyMessageIsMet(): void {
  const told = read("src", /\.tsx?$/).flatMap((s) => [...s.matchAll(BEGINS)].map((m) => core(m[2])));
  const tests = [
    ...read("test", /\.(ts|json)$/),
    ...read("e2e", /\.ts$/),
    ...read("../open-sharc-sounds/protocol", /\.json$/),
  ]
    .join("\n")
    .replaceAll('\\"', '"');
  const words = [...new Set(told)].filter((t) => t.includes(" "));
  expect(words.length).toBeGreaterThan(50);
  expect(words.filter((t) => !tests.includes(t))).toEqual([]);
}
test("every message of the studio is met by a test", everyMessageIsMet);
