// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// When was a string struck? The moment comes from the place in the recorded signal, not from the time at
// which the answer is ready, so that the computer's delay costs the player nothing.
import { RATE } from "./spectrum.ts";

const STEP = 24; // samples: 2 ms
const SPAN = 4; // steps on each side of a rise
const LOW = 300; // hertz: the pick is heard above it, the ringing strings mostly below
const FAINT = 10 ** (-60 / 20);
const RISE = Math.log(10 ** (5 / 20)); // the level after a strike against the level before it
const LOUD = 0.12; // of the loudest moment that is looked at
/** Two rises closer than this are the strings of one strum. */
const STRUM = 0.07;

/** The size of the signal above 300 Hz in steps of 2 ms. */
// TRLC-LINKS: REQ-SND-911
function levels(x: Float32Array, from: number, steps: number): Float64Array {
  const keep = Math.exp((-2 * Math.PI * LOW) / RATE);
  let slow = 0;
  let slower = 0;
  const lead = RATE / 50;
  const out = new Float64Array(steps);
  for (let i = -lead; i < steps * STEP; i++) {
    const v = x[from + i] ?? 0;
    slow += (v - slow) * (1 - keep);
    const once = v - slow;
    slower += (once - slower) * (1 - keep);
    if (i >= 0) out[Math.floor(i / STEP)] += (once - slower) ** 2 / STEP;
  }
  return out.map((p) => Math.sqrt(p) + FAINT * 0.01);
}
const mean = (v: Float64Array, from: number, n: number): number =>
  v.subarray(from, from + n).reduce((a, b) => a + b, 0) / n;

/** The strikes between two moments, in seconds; a strum counts once, at its first string. */
// TRLC-LINKS: REQ-SND-911
export function attacks(x: Float32Array, from: number, to: number): number[] {
  const first = Math.round(from * RATE);
  const n = Math.ceil(((to - from) * RATE) / STEP);
  const level = levels(x, first, n + 2 * SPAN);
  const top = Math.max(...level);
  const rise = Array.from({ length: n }, (_, i) => {
    const after = mean(level, i + SPAN, SPAN);
    return after < Math.max(FAINT, LOUD * top) ? 0 : Math.log(after / mean(level, i, SPAN));
  });
  const peaks = rise.flatMap((r, i) => {
    const near = rise.slice(Math.max(0, i - SPAN), i + SPAN + 1);
    return r > RISE && r === Math.max(...near) ? [(first + (i + SPAN) * STEP) / RATE] : [];
  });
  return peaks.filter((t, i) => i === 0 || t - peaks[i - 1] > STRUM);
}
