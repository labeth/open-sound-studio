// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The click that the player hears: one round of it as sound, so that it is exact to the sample.
export interface Clicks {
  beats: number;
  bpm: number;
  /** Every so many beats a higher one, which is the first of a bar. */
  bar: number;
}
const RATE = 48000;
const LENGTH = 0.03; // seconds
const [HIGH, LOW] = [1568, 1046]; // hertz
const SIZE = 0.4;

// TRLC-LINKS: REQ-SND-920
export function clicks({ beats, bpm, bar }: Clicks): Float32Array {
  const beat = (60 / bpm) * RATE;
  const out = new Float32Array(Math.round(beats * beat));
  for (let b = 0; b < beats; b++) {
    const w = (2 * Math.PI * (b % bar ? LOW : HIGH)) / RATE;
    const from = Math.round(b * beat);
    for (let i = 0; i < LENGTH * RATE; i++) out[from + i] = SIZE * Math.sin(w * i) * (1 - i / (LENGTH * RATE)) ** 2;
  }
  return out;
}
