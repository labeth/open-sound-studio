// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { changed } from "../../src/workshop/edit.ts";
import { lettersApart, type Mend, mendsFor } from "../../src/workshop/mend.ts";
import { compile, refusal } from "../helpers.ts";
import { beginning } from "./helpers.ts";

const FUNCTIONS = join(import.meta.dirname, "../../public/library/functions.json");
const LIBRARY = (JSON.parse(readFileSync(FUNCTIONS, "utf8")) as [string][]).map(([name]) => name);
const GOOD = beginning("guitar");
/** The texts that the compiler takes, of those that the remedies make; as the page finds them. */
// TRLC-LINKS: REQ-SND-956
async function mended(text: string): Promise<{ m: Mend; now: string }[]> {
  const [first] = await refusal(text);
  const all = mendsFor(text, first, LIBRARY).map((m) => ({ m, now: changed(text, m.changes) }));
  const tried = await Promise.all(all.map(async (x) => ({ ...x, ok: (await compile(x.now)).ok })));
  return tried.filter((x) => x.ok);
}
describe("a mistake", () => {
  // TRLC-LINKS: REQ-SND-956
  async function isMended(right: string, wrong: string, says: RegExp): Promise<void> {
    const text = GOOD.replace(right, wrong);
    expect(text).not.toBe(GOOD);
    const [first] = await mended(text);
    expect(first?.now).toBe(GOOD);
    expect(first.m.wrong).toMatch(says);
  }
  test.each<[string, string, RegExp]>([
    ["cut_the_rumble = fi.highpass(1, 90);", "cut_the_rumble = fi.highpass(1, 90)", /Line \d+ has no end/],
    [": loudness;", ": loudness", /has no end/],
    ["fi.highpass(1, 90);", "fi.highpass(1, 90;", /A bracket is opened in line \d+ and not closed/],
    ["fi.highpass(1, 90);", "fi.highpass(1, 90));", /one \) too many/],
    ["*(0.3)", "*(0,3)", /0,3 means two numbers/],
    ["fi.highpass(1, 90)", "fi.higpass(1, 90)", /Nothing is called fi\.higpass/],
    ["fi.highpass(1, 90)", "highpass(1, 90)", /Nothing is called highpass/],
    [": soften_the_edge :", ": soften_the_edges :", /Nothing is called soften_the_edges/],
    ['import("stdfaust.lib");\n', "", /does not fetch the libraries/],
    ["process =", "Process =", /has to be called process/],
    ["*(push) : ma.tanh", "×(push) : ma.tanh", /does not know the sign ×/],
    ['declare name "My guitar sound"', "declare name “My guitar sound”", /does not know the sign “/],
  ])("is mended: %s written as %s", isMended);
  // TRLC-LINKS: REQ-SND-956
  async function getsAnOutput(): Promise<void> {
    const text = GOOD.replace(/process = .*\n/, "")
      .replace(/push = [\s\S]*/, "")
      .replace("*(push)", "*(9)");
    const [first] = await mended(text.replace("edge)", "900)"));
    expect(first.now).toMatch(/process = loudness;\n$/);
  }
  test("a program without process gets one", getsAnOutput);
  // TRLC-LINKS: REQ-SND-956
  async function isNotGuessed(): Promise<void> {
    expect(await mended(GOOD.replace("ma.tanh", "wobbulator"))).toEqual([]);
  }
  test("that nobody can guess has no remedy", isNotGuessed);
  // TRLC-LINKS: REQ-SND-956
  function counts(a: string, b: string, n: number): void {
    expect(lettersApart(a, b)).toBe(n);
  }
  test.each<[string, string, number]>([
    ["edge", "edge", 0],
    ["rough", "rouhg", 2],
    ["low", "lows", 1],
    ["", "abc", 3],
  ])("%s and %s are so far apart", counts);
});
