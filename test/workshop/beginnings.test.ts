// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { drawn, LOOKS } from "../../src/workshop/figure.ts";
import { parse } from "../../src/workshop/parse.ts";
import { WISHES } from "../../src/workshop/pieces.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { wordsOf } from "../../src/workshop/says.ts";
import { waysTo } from "../../src/workshop/ways.ts";
import { good } from "../helpers.ts";
import { heard, PLAYED, placesIn, withWay } from "./helpers.ts";

const FOLDER = join(import.meta.dirname, "../../src/templates");
const FILES = readdirSync(FOLDER).filter((n) => /^(start|seen)-/.test(n));
const read = (n: string) => readFileSync(join(FOLDER, n), "utf8");

describe.each(FILES)("%s", (file) => {
  const text = read(file);
  // TRLC-LINKS: REQ-SND-950
  async function sounds(): Promise<void> {
    const { info } = await good(text);
    expect(info.problems).toEqual([]);
    const m = await heard(text, PLAYED[info.nIn ? "guitar" : "keys"]);
    expect(m.loud).toBeGreaterThan(-26);
    expect(m.loud).toBeLessThan(-10);
    expect(m.peak).toBeLessThan(-1);
  }
  test("sounds, neither too quiet nor too loud", sounds);
  // TRLC-LINKS: REQ-SND-950, REQ-SND-968
  function isExplained(): void {
    const p = parse(text);
    const definitions = allDefinitions(p);
    const of = (name: string) => definitions.find((d) => d.name === name)!;
    const { boxes } = drawn(of("process"), { text, definitions, arity: () => undefined, look: LOOKS.lying });
    expect(boxes.length).toBeLessThanOrEqual(7);
    for (const b of boxes) expect(wordsOf(b, p, definitions).by, b.title).not.toBe("nobody");
    const named = boxes.filter((b) => b.kind === "name");
    expect(named.length).toBeGreaterThan(1);
    for (const b of named) expect(wordsOf(b, p, definitions).by, b.title).toBe("author");
  }
  test("has few parts, and each is explained", isExplained);
  // TRLC-LINKS: REQ-SND-953
  async function canBeChanged(): Promise<void> {
    const end = (await placesIn(text)).at(-1)!;
    const mine = WISHES.filter((w) => !w.for || (w.for === "instrument") === end.instrument);
    for (const w of mine) for (const way of waysTo(w, end)) await good(withWay(text, way));
  }
  test("can be changed by every word", canBeChanged);
});
