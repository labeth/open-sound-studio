// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Which piece of what a wire carries is shown in a picture, and how high it stands there.

import type { Measured } from "./measure.ts";
import { onceFor } from "./once.ts";

const LATE = 100; // ms: a report of the engine that is older says that nothing plays any more
/** The place in a phrase of `length` samples, `since` ms after the engine said that it was at `pos` (0..1). */
// TRLC-LINKS: REQ-SND-967
export function placeAt(pos: number, since: number, length: number): number {
  return Math.floor((pos * length + Math.min(LATE, since) * 48) % length);
}
const SILENT = 0.003; // -50 dB
/** How high a level stands in the picture of a whole phrase, 0..1, against its loudest moment. */
// TRLC-LINKS: REQ-SND-967
export function heightOf(level: number, m: Pick<Measured, "peak">): number {
  return Math.min(1, level / Math.max(SILENT, 10 ** (m.peak / 20))) ** 0.6;
}
const outlines = onceFor((x, key) => {
  const [from, to, n] = key.split(" ").map(Number);
  return outlineOf(x, { from, to }, n);
});
/** The highest point of each of `n` equal steps from `from` to `to`; to be read only, as it is kept. */
// TRLC-LINKS: REQ-SND-967
export function outline(x: Float32Array, { from, to }: { from: number; to: number }, n: number): Float32Array {
  return outlines(x, `${from} ${to} ${n}`);
}
// TRLC-LINKS: REQ-SND-967
function outlineOf(x: Float32Array, { from, to }: { from: number; to: number }, n: number): Float32Array {
  const step = (to - from) / n;
  return Float32Array.from({ length: n }, (_, i) => {
    let top = 0;
    const end = Math.min(x.length, from + (i + 1) * step);
    for (let k = Math.floor(from + i * step); k < end; k += 4) top = Math.max(top, Math.abs(x[k]));
    return top;
  });
}

/** Two seconds, in which an echo or a slow movement can be seen. */
export const STRETCH = 96_000;
const WINDOW = 960; // 20 ms
const WINDOWS = STRETCH / WINDOW;
/** The course of the loudness, against its own mean: a change of volume alone is no other course. */
// TRLC-LINKS: REQ-SND-967
function courseOf(x: Float32Array): Float32Array {
  const l = Float32Array.from({ length: Math.max(1, Math.floor(x.length / WINDOW)) }, (_, i) =>
    Math.sqrt(x.subarray(i * WINDOW, (i + 1) * WINDOW).reduce((s, v) => s + v * v, 0)),
  );
  const mean = l.reduce((s, v) => s + v, 0) / l.length || 1;
  return l.map((v) => v / mean);
}
type Heard = Pick<Measured, "wave">;
// TRLC-LINKS: REQ-SND-967
function apart(a: Heard, b: Heard): Float32Array {
  const [x, y] = [courseOf(a.wave), courseOf(b.wave)];
  return x.map((v, i) => Math.abs(v - (y[i] ?? 0)));
}
/** A filter moves a tenth of the moments by up to a quarter of the mean, one echo by more than a third. */
const OTHER = 0.32;
/** Whether a part changes the course of the loudness: it repeats, trembles, rings on or fades in. */
// TRLC-LINKS: REQ-SND-967
export function takesTime(a: Heard, b: Heard): boolean {
  const d = apart(a, b).sort();
  return d[Math.floor(d.length * 0.9)] > OTHER;
}
/** Where the two seconds begin in which two wires differ most. */
// TRLC-LINKS: REQ-SND-967
export function mostApart(a: Heard, b: Heard): number {
  const d = apart(a, b);
  let sum = d.subarray(0, WINDOWS).reduce((s, v) => s + v, 0);
  let [best, at] = [sum, 0];
  for (let i = WINDOWS; i < d.length; i++) {
    sum += d[i] - d[i - WINDOWS];
    if (sum > best) [best, at] = [sum, i - WINDOWS + 1];
  }
  return at * WINDOW;
}
