// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The spectrum of a short piece of the player's signal, fine enough to tell neighbouring frets apart.

/** Of the signal that is looked at: every fourth sample of 48 kHz. */
export const RATE = 12000;
const EVERY = 4;
export const TAPS = 65;
const CUT = 0.105; // of 48 kHz: 5 kHz

// TRLC-LINKS: REQ-SND-910
function lowPass(): Float64Array {
  const mid = (TAPS - 1) / 2;
  const h = Float64Array.from({ length: TAPS }, (_, i) => {
    const t = i - mid;
    const sinc = t === 0 ? 2 * CUT : Math.sin(2 * Math.PI * CUT * t) / (Math.PI * t);
    return sinc * (0.54 + 0.46 * Math.cos((Math.PI * t) / mid));
  });
  const sum = h.reduce((a, b) => a + b);
  return h.map((v) => v / sum);
}
const FILTER = lowPass();
/** The value in the middle of TAPS samples from `from` on, without what lies above 6 kHz. */
// TRLC-LINKS: REQ-SND-910
export function filtered(x: Float32Array, from: number): number {
  let sum = 0;
  for (let k = 0; k < TAPS; k++) sum += FILTER[k] * x[from + k];
  return sum;
}
/** 48 kHz to 12 kHz. */
// TRLC-LINKS: REQ-SND-910
export function slower(x: Float32Array): Float32Array {
  const padded = new Float32Array(x.length + TAPS);
  padded.set(x, (TAPS - 1) / 2);
  const out = new Float32Array(Math.ceil(x.length / EVERY));
  for (let i = 0; i < out.length; i++) out[i] = filtered(padded, i * EVERY);
  return out;
}

const SIZE = 8192;
const HALF = SIZE / 2;
/** Hertz from one bin to the next. */
export const BIN = RATE / SIZE;
const COS = Float64Array.from({ length: HALF }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = Float64Array.from({ length: HALF }, (_, i) => -Math.sin((2 * Math.PI * i) / SIZE));
const REVERSED = Uint16Array.from({ length: SIZE }, (_, i) => {
  let r = 0;
  for (let bit = 1, v = i; bit < SIZE; bit <<= 1, v >>= 1) r = (r << 1) | (v & 1);
  return r;
});

/** One stage of the transform: joins pairs of blocks of `half` values. */
// TRLC-LINKS: REQ-SND-910
function join(re: Float64Array, im: Float64Array, half: number): void {
  const step = HALF / half;
  for (let from = 0; from < SIZE; from += 2 * half)
    for (let k = 0; k < half; k++) {
      const a = from + k;
      const b = a + half;
      const c = COS[k * step];
      const s = SIN[k * step];
      const x = re[b] * c - im[b] * s;
      const y = re[b] * s + im[b] * c;
      re[b] = re[a] - x;
      im[b] = im[a] - y;
      re[a] += x;
      im[a] += y;
    }
}
/** The size of each partial in the piece `[from, from + length)`; what lies outside the signal is silence. */
// TRLC-LINKS: REQ-SND-910
export function spectrum(x: Float32Array, from: number, length: number): Float32Array {
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  const n = Math.min(SIZE, length);
  for (let i = 0; i < n; i++) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n);
    re[REVERSED[i]] = (x[from + i] ?? 0) * window * (4 / n);
  }
  for (let half = 1; half < SIZE; half *= 2) join(re, im, half);
  return Float32Array.from({ length: HALF }, (_, i) => Math.hypot(re[i], im[i]));
}

const NEAR = 2 ** (30 / 1200); // a string is at most this much out of tune
/** The largest partial within 30 cents of a frequency. */
// TRLC-LINKS: REQ-SND-910
export function partialAt(s: Float32Array, hertz: number): number {
  const first = Math.max(1, Math.min(Math.floor(hertz / NEAR / BIN), Math.round(hertz / BIN) - 1));
  const last = Math.min(s.length - 1, Math.max(Math.ceil((hertz * NEAR) / BIN), Math.round(hertz / BIN) + 1));
  let top = 0;
  for (let i = first; i <= last; i++) top = Math.max(top, s[i]);
  return top;
}
