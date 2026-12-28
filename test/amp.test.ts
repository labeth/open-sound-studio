// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Neural models as the preview takes them, from files whose parts can say something false.
import { expect, test } from "vitest";
import { modelIn } from "../src/lib/amp.ts";
import { writeContainer } from "../src/lib/container.ts";

/** A model with one layer array of one channel and one layer: 1 weight, a layer of 7, a head of 2. */
interface Model {
  architecture: number;
  /** Decibels. */
  gains: [number, number];
  arrays: number;
  array: number[];
  weights: number[];
  type: number;
}
const WEIGHTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SMALL: Model = {
  architecture: 1,
  gains: [0, 20],
  arrays: 1,
  array: [1, 1, 1, 1, 3, 1, 0, 1, 1, 64],
  weights: WEIGHTS,
  type: 0,
};
const SCALE = 0.5;
/** Words, of which a number of the second list is a 32-bit float. */
// TRLC-LINKS: REQ-SND-787
function bytes(whole: number[], floats: number[], rest: number[] = []): Uint8Array {
  const parts = [new Uint32Array(whole), new Float32Array(floats), new Uint32Array(rest)];
  return new Uint8Array(parts.flatMap((p) => [...new Uint8Array(p.buffer)]));
}
// TRLC-LINKS: REQ-SND-787
function model(change: Partial<Model>): Parameters<typeof modelIn>[0] {
  const { architecture, gains, arrays, array, weights, type } = { ...SMALL, ...change };
  const [one, rest] = [weights.slice(0, 1), weights.slice(1)];
  // The second tensor starts at the next multiple of 16 bytes.
  const table = [2, 1, 0, 0, type, 1, 1, 1, 0, 4, 0, 2, 0, 0, type, rest.length, 1, 1, 16, 4 * rest.length, 0];
  const chunks = [
    { tag: "MDHD", data: bytes([architecture, 1, 0, 1, 1, 128, weights.length, 0], gains) },
    { tag: "ARCH", data: bytes([arrays], [SCALE], array) },
    { tag: "TENS", data: bytes(table, []) },
    { tag: "DATA", data: bytes([], [...one, 0, 0, 0, ...rest]) },
  ];
  return { name: "Combo", bytes: writeContainer("OHSM", chunks, true) };
}
// TRLC-LINKS: REQ-SND-787
function isLaidOutForThePlayer(): void {
  expect([...modelIn(model({}))]).toEqual([1, 10, 1, 1, 1, 1, 1, 1, 64, ...WEIGHTS, SCALE]);
}
test("a model is its gains, its shape, its weights and its scale", isLaidOutForThePlayer);
// TRLC-LINKS: REQ-SND-787
function hasTheGainsOfTheUnit(): void {
  expect([...modelIn(model({ gains: [-90, 90] })).slice(0, 2)]).toEqual([Math.fround(0.01), 100]);
}
test("gains stay within 40 dB, as on the unit", hasTheGainsOfTheUnit);

const KIND = "Combo is a model of a kind that the unit cannot play";
const COUNT = "Combo has fewer or more weights than its shape needs";
const FALSE_FILES: [string, Partial<Model>, string][] = [
  ["another architecture", { architecture: 2 }, KIND],
  ["too many arrays", { arrays: 5 }, KIND],
  ["no arrays", { arrays: 0 }, KIND],
  ["another activation", { array: [1, 1, 1, 1, 3, 4, 0, 1, 1, 64] }, KIND],
  ["gates", { array: [1, 1, 1, 1, 3, 1, 1, 1, 1, 64] }, KIND],
  ["another kernel", { array: [1, 1, 1, 1, 2, 1, 0, 1, 1, 64] }, KIND],
  ["too many layers", { array: [1, 1, 1, 1, 3, 1, 0, 1, 65, 64] }, KIND],
  ["too many channels", { array: [1, 1, 1, 17, 3, 1, 0, 1, 1, 64] }, KIND],
  ["a layer that looks too far back", { array: [1, 1, 1, 1, 3, 1, 0, 1, 1, 5000] }, KIND],
  ["a layer that looks nowhere", { array: [1, 1, 1, 1, 3, 1, 0, 1, 1, 0] }, KIND],
  ["two inputs", { array: [2, 1, 1, 1, 3, 1, 0, 1, 1, 64] }, KIND],
  ["two outputs", { array: [1, 1, 2, 1, 3, 1, 0, 1, 1, 64] }, KIND],
  ["a weight too few", { weights: WEIGHTS.slice(1) }, COUNT],
  ["a weight too many", { weights: [...WEIGHTS, 11] }, COUNT],
  ["packed weights", { type: 1 }, COUNT],
  ["a weight that is not a number", { weights: WEIGHTS.with(5, Number.NaN) }, "Combo holds values that are not"],
  ["a gain that is not a number", { gains: [Number.NaN, 0] }, "Combo holds values that are not"],
];
// TRLC-LINKS: REQ-SND-787
function aFalseFileIsRefused(_: string, change: Partial<Model>, message: string): void {
  expect(() => modelIn(model(change))).toThrow(message);
}
test.each(FALSE_FILES)("a model with %s is refused", aFalseFileIsRefused);
