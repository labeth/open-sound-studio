// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The figures that a file may say are the same for the studio and for the unit: protocol/figures.json.
import { describe, expect, test } from "vitest";
import cases from "../../open-sharc-sounds/protocol/figures.json" with { type: "json" };
import { hasGoodFigures } from "../src/lib/figures.ts";
import { type ModuleParts, readModule, writeModule } from "../src/lib/ohx.ts";
import { imageOf, parts, partsWith } from "./helpers.ts";

type Control = [number, number, number, number, boolean];
// TRLC-LINKS: REQ-SND-724
async function read(p: Partial<ModuleParts>) {
  return readModule(await writeModule(partsWith({ presets: [], ...p }), null));
}
describe("a control", () => {
  // TRLC-LINKS: REQ-SND-969
  async function isTakenAsTheUnitTakesIt(...[min, max, def, step, good]: Control): Promise<void> {
    const f32 = Math.fround;
    expect(hasGoodFigures({ min: f32(min), max: f32(max), def: f32(def), step: f32(step) })).toBe(good);
    const file = read({ params: [{ ...parts.params[0], min, max, def, step }] });
    if (good) await expect(file).resolves.toBeTruthy();
    else await expect(file).rejects.toThrow("The unit cannot calculate with the range, default or step of Time.");
  }
  test.each(cases.controls as Control[])("from %d to %d, at %d, in steps of %d: %s", isTakenAsTheUnitTakesIt);
  // TRLC-LINKS: REQ-SND-969
  function withoutANumberIsRefused(key: string): void {
    const good = { min: 0, max: 1, def: 0.5, step: 0.1 };
    for (const x of [NaN, Infinity, -Infinity]) expect(hasGoodFigures({ ...good, [key]: x })).toBe(false);
  }
  test.each(["min", "max", "def", "step"])("whose %s is no number is refused", withoutANumberIsRefused);
});
// TRLC-LINKS: REQ-SND-977
async function otherControlsThanInTheProgramAreRefused(): Promise<void> {
  const [time] = parts.params;
  const images = [imageOf([time])];
  const says = "The controls of the sound are not those of its DSP program.";
  for (const x of [{ min: 10 }, { max: 900 }, { def: 381 }, { integer: false }])
    await expect(read({ params: [{ ...time, ...x }], images })).rejects.toThrow(says);
  await expect(read({ images: [new Uint8Array(8)] })).rejects.toThrow(says);
  await expect(read({ params: [{ ...time, step: 5, smooth: false }], images })).resolves.toBeTruthy(); // it has no step, and nobody sees the smoothing
  const header = { ...parts.header, size: "unit" as const };
  await expect(read({ header, images: [...images, imageOf([{ ...time, max: 900 }])] })).rejects.toThrow(says);
}
test("other controls than in the DSP program are refused", otherControlsThanInTheProgramAreRefused);
