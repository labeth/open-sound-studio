// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The loudness is brought back after a change, and what a picture of a wire shows of it.
import { describe, expect, test } from "vitest";
import { evened } from "../../src/workshop/balance.ts";
import { changed } from "../../src/workshop/edit.ts";
import { rowFrom } from "../../src/workshop/groups.ts";
import type { Measured } from "../../src/workshop/measure.ts";
import { heightOf, mostApart, outline, STRETCH, takesTime } from "../../src/workshop/moment.ts";
import { PIECES } from "../../src/workshop/pieces.ts";
import { without } from "../../src/workshop/rows.ts";
import { carriedText } from "../../src/workshop/says.ts";
import { tippedBy } from "../../src/workshop/taken.ts";
import { putIn } from "../../src/workshop/ways.ts";
import { beginning, heard, PLAYED, placesIn, withWay } from "./helpers.ts";

const TEXT = beginning("guitar");
// TRLC-LINKS: REQ-SND-958
function gap(a: Measured, b: Measured): number {
  return b.loud - a.loud;
}
describe("the loudness", () => {
  // TRLC-LINKS: REQ-SND-958
  async function comesBack(text: string): Promise<string> {
    const [spot] = await placesIn(text);
    const [was, now] = [await heard(TEXT, PLAYED.guitar), await heard(text, PLAYED.guitar)];
    const e = evened(spot, 10 ** (-gap(was, now) / 20))!;
    const back = changed(text, e.changes);
    expect(Math.abs(gap(was, await heard(back, PLAYED.guitar)))).toBeLessThan(0.7);
    return e.says;
  }
  // TRLC-LINKS: REQ-SND-958
  async function byTheLastVolume(): Promise<void> {
    const [spot] = await placesIn(TEXT);
    const { row, at } = rowWith("make_it_rough", spot);
    const text = changed(TEXT, without(spot.program, spot.shown, { row, at }));
    expect(await comesBack(text)).toMatch(/^“Loudness” went from 0.3 to /);
  }
  test("comes back by the last volume of the sound", byTheLastVolume, 30_000);
  // TRLC-LINKS: REQ-SND-958
  async function byANewPart(): Promise<void> {
    const spots = await placesIn(TEXT);
    const loud = withWay(TEXT, putIn({ ...PIECES.louder, code: "ma.tanh : *(4)" }, spots.at(-1)!)[0]);
    expect(await comesBack(loud)).toContain("is a new part at the end");
  }
  test("comes back by a new part when the sound ends in something else", byANewPart, 30_000);
  // TRLC-LINKS: REQ-SND-958
  function isToldFromFourDecibels(): void {
    const at = (loud: number, peak = loud + 3): Measured => ({
      id: "",
      wave: new Float32Array(1),
      phrase: 1,
      peak,
      loud,
    });
    const told = (was: Measured, now: Measured) => tippedBy(was, now, { louder: "by a", quieter: "by b" });
    expect(told(at(-20), at(-23.5))).toBeNull();
    expect(told(at(-20), at(-16.5))).toBeNull();
    expect(told(at(-20), at(-26))).toMatchObject({
      says: "The whole sound is quieter now, by b.",
      by: expect.closeTo(2, 1),
    });
    expect(told(at(-20), at(-14))).toMatchObject({
      says: "The whole sound is louder now, by a.",
      by: expect.closeTo(0.5, 1),
    });
    expect(told(at(-20), at(-26, -3))!.by).toBeLessThan(1.4);
    expect(told(at(-20), at(-26, 0))).toBeNull();
  }
  test("is told from 4 dB on, and is never raised above the full level", isToldFromFourDecibels);
});
type Spots = Awaited<ReturnType<typeof placesIn>>;
// TRLC-LINKS: REQ-SND-958
function rowWith(name: string, { shown, program }: Spots[number]) {
  const row = rowFrom(shown.body);
  return { row, at: row.findIndex((x) => program.text.slice(x.from, x.to) === name) };
}

describe("the picture of a wire", () => {
  // TRLC-LINKS: REQ-SND-967
  async function lastingOrNot(): Promise<void> {
    const spots = await placesIn(TEXT);
    const was = await heard(TEXT, PLAYED.guitar);
    const seen = async (p: keyof typeof PIECES) =>
      takesTime(was, await heard(withWay(TEXT, putIn(PIECES[p], spots.at(-1)!)[0]), PLAYED.guitar));
    for (const p of ["echo", "slap", "farEcho", "room", "hall", "tremble", "sweep", "swell", "evenOut"] as const)
      expect(await seen(p), p).toBe(true);
    for (const p of ["louder", "closeDoor", "lessBite", "sparkle", "thin", "body", "fifth"] as const)
      expect(await seen(p), p).toBe(false);
  }
  test("shows two seconds of what repeats, trembles or fades in, and not of a filter", lastingOrNot, 60_000);
  // TRLC-LINKS: REQ-SND-967
  function whereItDiffers(): void {
    const a = new Float32Array(5 * STRETCH).fill(0.5);
    const b = a.slice();
    b.fill(0, 3 * STRETCH, 3.5 * STRETCH);
    const at = mostApart({ wave: a }, { wave: b });
    expect(at).toBeLessThanOrEqual(3 * STRETCH);
    expect(at + STRETCH).toBeGreaterThanOrEqual(3.5 * STRETCH);
  }
  test("begins where the two differ most", whereItDiffers);
  // TRLC-LINKS: REQ-SND-967
  function isAsHighAsThePicture(): void {
    const wave = new Float32Array(48_000).map((_, i) => (i < 24_000 ? 0 : 0.01 * Math.sin(i / 20)));
    const m = { id: "", wave, phrase: wave.length, peak: -40, loud: -43 };
    const [quiet, loud] = [...outline(wave, { from: 0, to: wave.length }, 2)].map((x) => heightOf(x, m));
    expect(quiet).toBe(0);
    expect(loud).toBeGreaterThan(0.98);
    expect(carriedText(m).text).toBe("quiet");
  }
  test("is as high as the picture, however quiet the wire is", isAsHighAsThePicture);
  // TRLC-LINKS: REQ-SND-967
  function numbers(): void {
    const slow = new Float32Array(48_000).map((_, i) => 0.65 + 0.35 * Math.sin((i * 2 * Math.PI * 5) / 48_000));
    const m = { id: "", wave: slow, phrase: slow.length, peak: 0, loud: -3 };
    expect(carriedText(m)).toMatchObject({ text: "0.3 to 1", still: true });
  }
  test("a number that moves slowly is told by where it goes", numbers);
});
