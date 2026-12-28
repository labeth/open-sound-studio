// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// No part of the shelf lies in wait: one that is hardly heard, and is made up for with much loudness, jumps to full
// level as soon as something pushes it a little harder.
import { describe, expect, test } from "vitest";
import type { Phrase } from "../../src/audio/messages.ts";
import { asLoud, borrowed, endOf, goesAt } from "../../src/workshop/borrow.ts";
import { type Measured, measure } from "../../src/workshop/measure.ts";
import { moves, ofNumber } from "../../src/workshop/movers.ts";
import { offeredIn } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { beginning, goodWithLibrary, PLAYED, placesIn, withWay } from "./helpers.ts";
import { kinds, partText } from "./shelfparts.ts";

/** 18 dB: what a boost gives at a moment when it is turned up. The most that a part of the library needs is 5.5. */
const MOST_LOUDNESS = 8;
/** The wave pushes three times as hard as before, which is 9.5 dB louder where nothing bends; and a little for a part
 * that opens. */
const MOST_RISE = 12; // dB
const riff = PLAYED.guitar as Extract<Phrase, { t: "audio" }>;
/** Two rounds of the slow wave. */
const SHORT = 4 * 48000;
/** As quiet as a guitar is played: what opens only for a loud sound is closed then. */
const QUIET: Phrase = { t: "audio", left: riff.left.slice(0, SHORT).map((x) => x * 0.15), right: null };
const loudnessOf = (text: string) => Number(/^ *part_loudness = 1 \* ([\d.e-]+);/m.exec(text)?.[1]);

// TRLC-LINKS: REQ-SND-982
async function played(text: string, phrase: Phrase): Promise<Measured> {
  const { info, spec } = await goodWithLibrary(text);
  return measure({ spec, values: info.params.map((p) => p.def), taps: { main: [], effect: [] }, phrase })[0];
}
describe.skipIf(!kinds.length)("a part on the shelf", () => {
  // TRLC-LINKS: REQ-SND-980, REQ-SND-982
  function needsLittle(): void {
    const all = kinds.map(({ k }) => ({ id: k.id, by: loudnessOf(partText(k)) }));
    expect(all.filter(({ by }) => !(by <= MOST_LOUDNESS))).toEqual([]);
  }
  test("does not need much loudness to be as loud as what goes in", needsLittle);
  const START = beginning("guitar");
  const was = played(START, PLAYED.guitar);
  /** The sound with the part at its end, as the page adds it; and the same with the wave on each number that it offers. */
  // TRLC-LINKS: REQ-SND-982, REQ-SND-984
  async function risesLittle({ b, k }: (typeof kinds)[number]): Promise<void> {
    const s = (await placesIn(START)).at(-1)!;
    const at = goesAt(k, b.group, { s, end: endOf(s, 1) })!;
    const { text, mark } = await asLoud(partText(k), (await was).loud, async (part) => {
      const w = borrowed(k, part, at);
      const now = withWay(START, w);
      return { text: now, mark: w.mark, m: await played(now, PLAYED.guitar) };
    });
    expect.soft(loudnessOf(text), "how much loudness it needs").toBeLessThanOrEqual(MOST_LOUDNESS);
    const program = parse(text);
    const all = allDefinitions(program);
    const part = all.find((d) => d.name === mark)!;
    const before = (await played(text, QUIET)).loud;
    for (const n of offeredIn(part.body, { text, all, outer: part })) {
      const target = n.t === "number" ? ofNumber(n) : null;
      if (!target) continue;
      const way = moves("wave", { program, all, target, part, hears: k.nIn === 1, labels: [] }, part);
      const { loud } = await played(withWay(text, way), QUIET);
      expect.soft(loud - before, `“${target.name}” makes it louder by`).toBeLessThan(MOST_RISE);
    }
  }
  const distortions = kinds.filter(({ b }) => b.name === "A distortion");
  test.each(distortions.map((x) => [x.k.id, x] as const))(
    "%s does not jump when the slow wave moves a number of it",
    (_, x) => risesLittle(x),
    60_000,
  );
});
