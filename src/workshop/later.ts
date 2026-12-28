// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Finds out whether one signal is another one that comes later, so that the same moments are compared.
import { decibels } from "./measure.ts";

/** What is left of `b` when `a` is taken out of it as well as a volume knob can, in dB. */
// TRLC-LINKS: REQ-SND-967
export function remainder(a: Float32Array, b: Float32Array): number {
  let [aa, ab, bb] = [1e-9, 0, 1e-9];
  for (let i = 0; i < b.length; i++) {
    aa += a[i] * a[i];
    ab += a[i] * b[i];
    bb += b[i] * b[i];
  }
  return decibels(Math.sqrt(Math.max(0, 1 - (ab * ab) / (aa * bb))));
}
const STEP = 128; // samples of one point of the outline
const LONGEST = (4 * 48000) / STEP;
/** The loudness of every short step. */
// TRLC-LINKS: REQ-SND-967
function outline(x: Float32Array): Float32Array {
  return Float32Array.from({ length: Math.floor(x.length / STEP) }, (_, i) =>
    x.subarray(i * STEP, (i + 1) * STEP).reduce((s, v) => s + Math.abs(v), 0),
  );
}
/** How well two outlines agree when the second is taken `by` steps later: 1 is wholly. */
// TRLC-LINKS: REQ-SND-967
function agreement(a: Float32Array, b: Float32Array, by: number): number {
  let [aa, ab, bb] = [1e-9, 0, 1e-9];
  for (let i = by; i < b.length; i++) {
    aa += a[i - by] * a[i - by];
    ab += a[i - by] * b[i];
    bb += b[i] * b[i];
  }
  return ab / Math.sqrt(aa * bb);
}
// TRLC-LINKS: REQ-SND-967
function bestOf(from: number, to: number, value: (x: number) => number): { x: number; value: number } {
  let best = { x: from, value: value(from) };
  for (let x = from + 1; x < to; x++) {
    const now = value(x);
    if (now > best.value + 1e-9) best = { x, value: now };
  }
  return best;
}
const PIECE = 4096;
const AROUND = 8 * STEP; // more than a period of the lowest string, or a tone is taken for its neighbour
/** The exact place near a rough one, from the loudest piece of the later signal. */
// TRLC-LINKS: REQ-SND-967
function exactly(a: Float32Array, b: Float32Array, rough: number): number {
  const [from, to] = [Math.max(0, rough - AROUND), rough + AROUND];
  const last = b.length - PIECE;
  if (to > last) return 0;
  const top = bestOf(Math.ceil(to / STEP), Math.floor(last / STEP) + 1, (i) =>
    b.subarray(i * STEP, (i + 1) * STEP).reduce((s, v) => s + v * v, 0),
  );
  const at = Math.min(top.x * STEP, last);
  const piece = b.subarray(at, at + PIECE);
  return bestOf(from, to, (by) => -remainder(a.subarray(at - by, at - by + PIECE), piece)).x;
}
const MOMENT = 48; // samples: less than a thousandth of a second is no delay but the work of a filter
const FAR = 960; // samples: beyond the length of a low wave, a likeness is no chance
const ALIKE = -20; // dB
/** What is left of `b` that is not `a`, `by` samples later. */
// TRLC-LINKS: REQ-SND-967
export function leftAt(a: Float32Array, b: Float32Array, by: number): number {
  return remainder(a.subarray(0, a.length - by), b.subarray(by));
}
const NEARLY = 0.02;
const MOST = 6;
/** The rough places where the outlines agree best, the earliest first: a phrase that repeats itself has several. */
// TRLC-LINKS: REQ-SND-967
function places(a: Float32Array, b: Float32Array): number[] {
  const [oa, ob] = [outline(a), outline(b)];
  const all = Array.from({ length: Math.min(LONGEST, ob.length >> 1) }, (_, by) => agreement(oa, ob, by));
  const enough = Math.max(...all) - NEARLY;
  const tops = all.flatMap((v, i) =>
    v >= enough && v >= (all[i - 1] ?? 0) && v > (all[i + 1] ?? 0) ? [i * STEP] : [],
  );
  return [0, ...tops.slice(0, MOST)];
}
/** By how many samples `b` is `a` later; 0 when it is not, or when that cannot be said for sure. */
// TRLC-LINKS: REQ-SND-967
export function latenessOf(a: Float32Array, b: Float32Array): number {
  const now = leftAt(a, b, 0);
  if (now < ALIKE) return 0;
  const found = places(a, b).map((rough) => {
    const by = exactly(a, b, rough);
    return { by, left: leftAt(a, b, by) };
  });
  const copy = found.find((x) => x.left < ALIKE);
  if (copy) return copy.by < MOMENT ? 0 : copy.by;
  const best = found.reduce((x, y) => (y.left < x.left ? y : x));
  return best.by > FAR && best.left < Math.min(-3, now - 3) ? best.by : 0;
}
