// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What a part adds to a sound on the unit, and what is said when that is not known for sure.
import { afterEach, describe, expect, test, vi } from "vitest";
import { LIMITS } from "../../src/lib/limits.ts";
import type { Measured } from "../../src/lib/ohx.ts";
import { estimate, OFF } from "../../src/lib/partsizes.ts";
import { loadPartSizes, sizeOf } from "../../src/state/partsizes.ts";
import { added, digest, stillTrue, unmeasured } from "../../tools/partsizes.mjs";

const { sound: ONE } = LIMITS;
const size = (cycles: number, more: Partial<Measured> = {}): Measured => ({
  ...{ cycles, code: 100, state: 10, data: 10 },
  ...more,
});
const with1 = (sound: Measured | undefined, part: Measured | null, voices = 1) =>
  estimate({ sound, parts: [{ size: part, voices }] });

describe("the room for a part", () => {
  // TRLC-LINKS: REQ-SND-993
  function isToldForSure(): void {
    expect(with1(size(1000), size(1000))).toEqual({ room: "fits", sure: true, unknown: 0 });
    const large = with1(size(ONE.cycles), size(1000));
    expect(large).toEqual({ room: "large", sure: true, unknown: 0 });
    expect(with1(size(ONE.large), size(1000))).toEqual({ room: "too much", sure: true, unknown: 0 });
  }
  test("is told for sure when the sum is far from every limit", isToldForSure);
  // TRLC-LINKS: REQ-SND-993
  function isNearALimit(): void {
    const part = 40_000;
    const near = ONE.cycles - part * (1 + OFF / 2);
    expect(with1(size(near), size(part))).toEqual({ room: "fits", sure: false, unknown: 0 });
    expect(with1(size(ONE.cycles - part * (1 + 2 * OFF)), size(part)).sure).toBe(true);
  }
  test("is not told for sure when the sum may be wrong by more than what is left", isNearALimit);
  // TRLC-LINKS: REQ-SND-993
  function withoutASize(): void {
    expect(with1(size(1000), null)).toEqual({ room: "fits", sure: false, unknown: 1 });
    expect(with1(undefined, size(1000))).toEqual({ room: "fits", sure: false, unknown: 1 });
    expect(with1(size(2 * ONE.large), null)).toEqual({ room: "too much", sure: true, unknown: 1 });
    expect(estimate({ sound: undefined, parts: [] })).toEqual({ room: "fits", sure: false, unknown: 1 });
  }
  test("is not told for sure when nobody has measured something, unless it is too much already", withoutASize);
  // TRLC-LINKS: REQ-SND-993
  function inEachVoice(): void {
    const part = size(50_000, { code: 5000 });
    expect(with1(size(1000), part, 1).room).toBe("fits");
    expect(with1(size(1000), part, 6).room).toBe("too much");
    expect(with1(size(1000), size(10, { code: 5000 }), 6).room, "its program is there once").toBe("fits");
  }
  test("counts a part in the voice of an instrument for each key", inEachVoice);
  // TRLC-LINKS: REQ-SND-993
  function ofMemory(): void {
    expect(with1(size(10), size(10, { code: ONE.code + 1 }))).toMatchObject({ room: "large" });
    expect(with1(size(10), size(10, { code: 2 * LIMITS.code }))).toMatchObject({ room: "too much" });
    expect(with1(size(10), size(10, { data: ONE.internal + 1 }))).toMatchObject({ room: "large" });
    expect(with1(size(10), size(10, { state: 2 * LIMITS.internal }))).toMatchObject({ room: "too much" });
  }
  test("is that of the memory, too", ofMemory);
});

describe("the sizes", () => {
  afterEach(() => vi.unstubAllGlobals());
  // TRLC-LINKS: REQ-SND-993
  async function areReadOnce(): Promise<void> {
    expect(sizeOf("a"), "before").toBeNull();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ a: size(5) })));
    await loadPartSizes();
    expect([sizeOf("a"), sizeOf("b"), sizeOf("toString")]).toEqual([size(5), null, null]);
  }
  test("are none for a part that nobody has measured", areReadOnce);
  // TRLC-LINKS: REQ-SND-993
  async function withoutTheFile(): Promise<void> {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 200 }));
    await expect(loadPartSizes()).resolves.toBeUndefined();
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")));
    await expect(loadPartSizes()).resolves.toBeUndefined();
  }
  test("may be missing", withoutTheFile);
  // TRLC-LINKS: REQ-SND-993
  function belongToAText(): void {
    const texts: Record<string, string> = { a: "borrowed = _;", b: "borrowed = *(2);", c: "borrowed = *(3);" };
    const digestOf = (id: string) => digest(texts[id] ?? "");
    const all = {
      a: { of: digestOf("a"), ...size(5) },
      b: { of: digestOf("a"), ...size(6) },
      z: { of: "0", ...size(7) },
    };
    expect(stillTrue(all, digestOf)).toEqual({ a: size(5) });
    const kinds = Object.keys(texts).map((id) => ({ id }));
    expect(unmeasured(kinds, all, digestOf).map((k: { id: string }) => k.id)).toEqual(["b", "c"]);
  }
  test("belong to the text that was measured", belongToAText);
  // TRLC-LINKS: REQ-SND-993
  function areWhatIsAdded(): void {
    const plain = size(85, { code: 92, state: 6, data: 14 });
    expect(added(size(100, { code: 90, state: 7, data: 14 }), plain)).toEqual({
      cycles: 15,
      code: 0,
      state: 1,
      data: 0,
    });
  }
  test("are what a part adds to a sound that has only its ends, and never less than nothing", areWhatIsAdded);
});
