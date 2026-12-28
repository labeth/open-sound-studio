// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A sound that gets too big for the unit is told, with the part that needs the most.
import { describe, expect, test } from "vitest";
import { LIMITS } from "../../src/lib/limits.ts";
import type { Measured } from "../../src/lib/ohx.ts";
import { type Known, partsOf, tipsOver, tooBig } from "../../src/workshop/bigness.ts";
import { borrowed } from "../../src/workshop/borrow.ts";
import { parse } from "../../src/workshop/parse.ts";
import { PIECES } from "../../src/workshop/pieces.ts";
import type { Item, Kind } from "../../src/workshop/shelf.ts";
import { putIn } from "../../src/workshop/ways.ts";
import { type Beginning, beginning, placesIn, withWay } from "./helpers.ts";

const { sound: ONE } = LIMITS;
const size = (more: Partial<Measured>): Measured => ({ ...{ cycles: 100, code: 100, state: 10, data: 10 }, ...more });
const kind = { id: "amp-big", from: "Big Amp", title: "Valve", says: "", tags: [], bright: 1, nIn: 1, nOut: 1 } as Kind;
const TEXT = `// "Valve": Bends the wave.\n// From “Big Amp” by somebody, GPL-3.0-or-later.\nborrowed = *(2);\n`;
const shelf = (of: Measured | null): Known => ({
  items: [{ name: "A valve", kinds: [kind] } as unknown as Item],
  sizeOf: (id) => (id === kind.id ? of : null),
});
const nothing: Known = { items: [], sizeOf: () => null };
/** The first sound with a borrowed part at its end, so many times. */
// TRLC-LINKS: REQ-SND-989
async function withValves(which: Beginning, many: number): Promise<string> {
  let text = beginning(which);
  for (let n = 0; n < many; n++) {
    const spot = (await placesIn(text)).at(-1)!;
    text = withWay(text, borrowed(kind, TEXT, { where: "here", spot }));
  }
  return text;
}
describe("a sound that the studio knows the parts of", () => {
  // TRLC-LINKS: REQ-SND-989
  function hasRoom(which: Beginning, voices: number): void {
    const parts = partsOf(parse(beginning(which)), voices, nothing);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every((p) => p.size && p.voices === Math.max(1, voices))).toBe(true);
    expect(tooBig(parts)).toBeNull();
  }
  test.each<[Beginning, number]>([
    ["guitar", 0],
    ["keys", 6],
  ])("has room at the beginning (%s)", hasRoom);
  // TRLC-LINKS: REQ-SND-989
  async function getsTooBig(): Promise<void> {
    const known = shelf(size({ cycles: ONE.large * 0.6 }));
    const one = partsOf(parse(await withValves("guitar", 1)), 0, known);
    expect(tooBig(one)).toBeNull();
    expect(tipsOver(one, { size: size({ cycles: ONE.large * 0.6 }), voices: 1 })).toBe(true);
    expect(tipsOver(one, { size: size({}), voices: 1 })).toBe(false);
    const two = partsOf(parse(await withValves("guitar", 2)), 0, known);
    expect(tooBig(two)).toEqual({ of: "work", percent: 123, most: { title: "Valve", percent: 60 }, sure: false });
    expect(tipsOver(two, { size: size({}), voices: 1 }), "it was too big before").toBe(false);
  }
  test("gets too big with a second large part", getsTooBig);
  // TRLC-LINKS: REQ-SND-989
  async function countsKeys(): Promise<void> {
    const parts = partsOf(parse(await withValves("keys", 1)), 6, shelf(size({ cycles: ONE.large * 0.3 })));
    expect(tooBig(parts)).toMatchObject({ of: "work", most: { title: "Valve", percent: 180 }, sure: true });
  }
  test("counts a part for each key", countsKeys);
  // TRLC-LINKS: REQ-SND-989
  async function countsMemory(): Promise<void> {
    const parts = partsOf(parse(await withValves("guitar", 1)), 0, shelf(size({ code: 2 * LIMITS.code })));
    expect(tooBig(parts)).toMatchObject({ of: "memory", percent: 200, most: { title: "Valve", percent: 200 } });
  }
  test("can need too much memory", countsMemory);
  // TRLC-LINKS: REQ-SND-989
  async function saysNothingUnknown(): Promise<void> {
    expect(tooBig(partsOf(parse(await withValves("guitar", 2)), 0, shelf(null)))).toBeNull();
  }
  test("is not called too big for a part that nobody has measured", saysNothingUnknown);
  // TRLC-LINKS: REQ-SND-989
  async function findsPieces(): Promise<void> {
    const text = beginning("guitar");
    const [way] = putIn(PIECES.room, (await placesIn(text)).at(-1)!);
    const titles = partsOf(parse(withWay(text, way)), 0, nothing).map((p) => p.title);
    expect(titles).toContain("A small room");
  }
  test("has the studio's own pieces, too", findsPieces);
});
