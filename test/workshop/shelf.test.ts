// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every part on the shelf is taken into both beginnings and played: it has to sound, to stay as loud as the sound was,
// not to grow, and to fit at each place that it is offered for.
import { describe, expect, test } from "vitest";
import type { Phrase } from "../../src/audio/messages.ts";
import { asLoud, borrowed, endOf, found, goesAt } from "../../src/workshop/borrow.ts";
import { whatChanged } from "../../src/workshop/change.ts";
import { type Measured, measure } from "../../src/workshop/measure.ts";
import { offeredIn } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import type { Kind } from "../../src/workshop/shelf.ts";
import { GROUPS } from "../../src/workshop/shelfwords.ts";
import { type Beginning, beginning, goodWithLibrary, PLAYED, placesIn, withWay } from "./helpers.ts";
import { kinds as all, boxes, EVERYWHERE, partText as textOf, tried } from "./shelfparts.ts";

const MOST = 1.5; // dB: hardly heard

// TRLC-LINKS: REQ-SND-982
async function placesFor({ b, k }: (typeof all)[number], text: string) {
  const places = await placesIn(text);
  const end = endOf(places[0], 1);
  return places.flatMap((s) => goesAt(k, b.group, { s, end }) ?? []);
}
// TRLC-LINKS: REQ-SND-980
async function played(text: string, phrase: Phrase): Promise<Measured[]> {
  const { info, spec } = await goodWithLibrary(text);
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase });
}
/** The loudest sample of the last quarter against that of the rest. */
// TRLC-LINKS: REQ-SND-980
function growth({ wave }: Measured): number {
  const top = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-4);
  const at = Math.floor(wave.length * 0.75);
  return top(wave.subarray(at)) / top(wave.subarray(0, at));
}
const BEGINNINGS: Beginning[] = ["guitar", "keys"];
describe.skipIf(!all.length).each(BEGINNINGS)("on the shelf, for the first sound of the %s", (which) => {
  const text = beginning(which);
  const was = played(text, PLAYED[which]);
  // TRLC-LINKS: REQ-SND-980, REQ-SND-982
  async function sounds(x: (typeof all)[number]): Promise<void> {
    const places = await placesFor(x, text);
    expect(places.length).toBeGreaterThan(0);
    const [before] = await was;
    const nth = tried.indexOf(x) % places.length;
    for (const at of EVERYWHERE ? places : [places[nth]]) {
      const { m: now } = await asLoud(textOf(x.k), before.loud, async (part) => {
        const [m] = await played(withWay(text, borrowed(x.k, part, at)), PLAYED[which]);
        return { m };
      });
      expect(now.wave.every(Number.isFinite)).toBe(true);
      expect.soft(Math.abs(now.loud - before.loud), "the change of loudness in dB").toBeLessThan(MOST);
      expect.soft(growth(now) / growth(before), "how much it grows").toBeLessThan(2);
    }
  }
  test.each(tried.map((x) => [x.k.id, x] as const))("%s", (_, x) => sounds(x), 600_000);
});

describe.skipIf(!all.length)("the shelf", () => {
  // TRLC-LINKS: REQ-SND-981
  function staysSmall(): void {
    expect(new Set(boxes.map((b) => b.group))).toEqual(new Set(GROUPS));
    expect(new Set(boxes.map((b) => `${b.group} ${b.name}`)).size).toBe(boxes.length);
    for (const { kinds } of boxes)
      expect(kinds.map((k) => k.bright)).toEqual(kinds.map((k) => k.bright).sort((a, b) => a - b));
    expect(found(boxes, "speaker")[0].name).toBe("Speaker");
    expect(found(boxes, "wobble").length).toBeGreaterThan(0);
    expect(found(boxes, "nothing like it")).toEqual([]);
    expect(found(boxes, "wah")[0].name).toBe("Wah");
    // only the kinds that are meant
    const dark = found(boxes, "dark speaker").flatMap((b) => b.kinds);
    expect(dark.map((k) => k.from)).toContain("Dark Lead 4x12");
    expect(dark.length).toBeLessThan(5);
  }
  test("has one box for each thing, from dark to bright, and is searched by the words of the ear", staysSmall);
  const valves = boxes.find((b) => b.name === "A valve")?.kinds ?? [];
  /** At the level of a guitar a valve of an amplifier does next to nothing: it is pushed as it is there. */
  // TRLC-LINKS: REQ-SND-980
  async function bends(k: Kind): Promise<void> {
    const [was] = await played("process = _;", PLAYED.guitar);
    expect(textOf(k)).toContain('// "How hard it is pushed", 0.5 to 30');
    const [now] = await played(`${textOf(k)}\nprocess = borrowed;`, PLAYED.guitar);
    expect(whatChanged(was, now, true).join()).not.toMatch(/Hardly|nothing/);
  }
  const some = valves.filter((_, n) => EVERYWHERE || n % 10 === 0);
  test.each(some.map((k) => [k.id, k] as const))("%s bends the wave from the start", (_, k) => bends(k), 60_000);
  // TRLC-LINKS: REQ-SND-980, REQ-SND-983
  function isWhole(k: Kind): void {
    const text = textOf(k);
    expect(text).toContain(`// From “${k.from}” by `);
    expect(text).toMatch(/GPL-3\.0-or-later/);
    const program = parse(text);
    const d = allDefinitions(program).find((x) => x.name === "borrowed")!;
    for (const n of offeredIn(d.body, { text, all: allDefinitions(program), outer: d })) {
      if (n.t !== "number" || !n.take || n.of === "borrowed") continue;
      const v = Number(n.x.text);
      expect.soft(v, n.take.name).toBeGreaterThanOrEqual(n.take.lo);
      expect.soft(v, n.take.name).toBeLessThanOrEqual(n.take.hi);
    }
  }
  test.each(all.map(({ k }) => [k.id, k] as const))("%s names its origin and has numbers to turn", (_, k) =>
    isWhole(k),
  );
});
