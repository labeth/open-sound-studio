// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The network that hears a strum, as listen-proof/strokes.py trains it: each string of the chord by itself with the
// same weights, then all of them and the whole signal together.
import { ABOUT, BANDS, type Figures, FRAMES, PARTIALS, STRINGS } from "./rises.ts";

export interface Table {
  size: number[];
  values: number[];
}
/** The names are those of strokes.py. */
export type Weights = Record<string, Table>;
interface Layer {
  /** Values in and out. */
  from: number;
  to: number;
  weight: Float32Array;
  bias: Float32Array;
}
const STEP = 2;
const REACH = 2; // values on each side of the middle of a filter
const WIDTH = 2 * REACH + 1;

// TRLC-LINKS: REQ-SND-917
function layer(w: Weights, name: string): Layer {
  const { size, values } = w[`${name}.weight`];
  return {
    to: size[0],
    from: size[1],
    weight: Float32Array.from(values),
    bias: Float32Array.from(w[`${name}.bias`].values),
  };
}
const positive = (v: Float32Array): Float32Array => v.map((x) => Math.max(0, x));
// TRLC-LINKS: REQ-SND-917
function dense({ from, to, weight, bias }: Layer, x: Float32Array): Float32Array {
  const out = Float32Array.from(bias);
  for (let o = 0; o < to; o++) {
    let sum = 0;
    for (let i = 0; i < from; i++) sum += weight[o * from + i] * x[i];
    out[o] += sum;
  }
  return out;
}
/** Filters over rows of `length` values, at every second one; beyond the ends is zero. */
// TRLC-LINKS: REQ-SND-917
function filtered({ from, to, weight, bias }: Layer, x: Float32Array, length: number): Float32Array {
  const wide = Math.ceil(length / STEP);
  const out = new Float32Array(to * wide);
  const padded = new Float32Array(length + 2 * REACH);
  for (let row = 0; row < from; row++) {
    padded.set(x.subarray(row * length, (row + 1) * length), REACH);
    for (let o = 0; o < to; o++) {
      const at = (o * from + row) * WIDTH;
      add(out.subarray(o * wide, (o + 1) * wide), padded, weight.subarray(at, at + WIDTH));
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, out[i] + bias[Math.floor(i / wide)]);
  return out;
}
/** Adds what one filter makes of one row. */
// TRLC-LINKS: REQ-SND-917
function add(to: Float32Array, row: Float32Array, [a, b, c, d, e]: Float32Array): void {
  for (let i = 0, k = 0; i < to.length; i++, k += STEP)
    to[i] += a * row[k] + b * row[k + 1] + c * row[k + 2] + d * row[k + 3] + e * row[k + 4];
}
/** The sizes, and once more on a scale of decibels. */
// TRLC-LINKS: REQ-SND-917
function both(x: Float32Array): Float32Array {
  const out = new Float32Array(2 * x.length);
  out.set(x);
  for (let i = 0; i < x.length; i++) out[x.length + i] = Math.log10(x[i] + 0.01) / 2 + 1;
  return out;
}
/** What it says of one moment; above 0 is yes. Times in milliseconds after the moment. */
export interface Said {
  there: number;
  way: number;
  damped: number;
  first: number;
  middle: number;
}
const SCALE = 30; // ms
const ROWS = 2 * PARTIALS * FRAMES;

// TRLC-LINKS: REQ-SND-917
export function network(w: Weights): (f: Figures) => Said {
  const [rise, shape, string, band, all, end] = ["rise", "shape", "string", "band", "all", "out"].map((n) =>
    layer(w, n),
  );
  const each = (f: Figures, s: number): Float32Array => {
    const about = f.about.subarray(s * ABOUT, (s + 1) * ABOUT);
    if (!about[ABOUT - 2]) return new Float32Array(string.to);
    const seen = filtered(rise, both(f.rises.subarray(s * ROWS, (s + 1) * ROWS)), FRAMES);
    const shaped = filtered(shape, seen, FRAMES / STEP);
    return positive(dense(string, joined([shaped, about])));
  };
  return (f) => {
    const strings = Array.from({ length: STRINGS }, (_, s) => each(f, s));
    const bands = filtered(band, both(f.bands.subarray(0, BANDS * FRAMES)), FRAMES);
    const [there, way, damped, first, middle] = dense(end, positive(dense(all, joined([...strings, bands, f.levels]))));
    return { there, way, damped, first: first * SCALE, middle: middle * SCALE };
  };
}
// TRLC-LINKS: REQ-SND-917
function joined(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
