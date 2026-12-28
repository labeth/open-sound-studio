// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// How each string of a chord comes up, in steps of 4 ms: the size of its own partials, and of five bands of the whole
// signal. A strum crosses the strings one after the other, and this shows in which order.
import { partial } from "./evidence.ts";
import { RATE } from "./spectrum.ts";

/** The pitch of a note in a chord, and its string. */
export type Struck = [number, number];

export const HOP = 48; // samples: 4 ms
export const FRAMES = 46;
/** Frames before the moment that is asked about. */
export const LEAD = 15;
export const STRINGS = 6;
export const PARTIALS = 8;
export const BANDS = 5;
/** Numbers that describe a string besides its rises: three for each partial, whether it is used, and its pitch. */
export const ABOUT = 3 * PARTIALS + 2;
const LONG = 288; // samples of a window: fine in frequency
const SHORT = 144; // and fine in time
const [LOWEST, HIGHEST] = [75, 5200]; // hertz
const APART = 60; // hertz from another partial at which one is clear of it

/** Cosine and sine under a window, for one frequency. */
interface Tone {
  re: Float32Array;
  im: Float32Array;
}
// TRLC-LINKS: REQ-SND-917
function tone(f: number, length: number): Tone {
  const middle = length / 2;
  const w = (i: number) => (1 - Math.cos((2 * Math.PI * i) / length)) / length;
  const at = (i: number) => (2 * Math.PI * f * (i - middle)) / RATE;
  return {
    re: Float32Array.from({ length }, (_, i) => w(i) * Math.cos(at(i))),
    im: Float32Array.from({ length }, (_, i) => w(i) * Math.sin(at(i))),
  };
}
const BIN = 125;
const EDGES = [200, 400, 800, 1600, HIGHEST];
const NARROW = 96;
/** The frequencies of each band. */
const BAND_TONES = EDGES.map((to, b) => {
  const from = b ? EDGES[b - 1] : 80;
  const inside = Array.from({ length: 42 }, (_, i) => (i + 1) * BIN).filter((f) => f >= from && f < to);
  return inside.map((f) => tone(f, NARROW));
});

/** The size of a tone at the middle of a window. */
// TRLC-LINKS: REQ-SND-917
function sizeAt(x: Float32Array, middle: number, { re, im }: Tone): number {
  const from = middle - re.length / 2;
  let a = 0;
  let b = 0;
  for (let i = 0; i < re.length; i++) {
    const v = x[from + i];
    a += v * re[i];
    b += v * im[i];
  }
  return Math.hypot(a, b);
}

interface Asked {
  string: number;
  pitch: number;
  partials: { k: number; clear: number; long: Tone; short: Tone }[];
}
// TRLC-LINKS: REQ-SND-917
function clearOf(f: number, others: readonly number[]): number {
  const near = others.flatMap((o) => Array.from({ length: 24 }, (_, i) => Math.abs(partial(o, i + 1) - f)));
  return Math.min(1, Math.min(APART, ...near) / APART);
}
/** The tones of the last chords: a song has few, and making them takes longer than using them. */
const KEPT = 12;
const made = new Map<string, Asked[]>();
// TRLC-LINKS: REQ-SND-917
function askedFor(chord: readonly Struck[]): Asked[] {
  const key = chord.join(" ");
  const asked = made.get(key) ?? askedOf(chord);
  made.delete(key);
  made.set(key, asked);
  if (made.size > KEPT) made.delete(made.keys().next().value!);
  return asked;
}
// TRLC-LINKS: REQ-SND-917
function askedOf(chord: readonly Struck[]): Asked[] {
  return chord.map(([pitch, string]) => {
    const others = chord.filter(([, s]) => s !== string).map(([p]) => p);
    const all = Array.from({ length: PARTIALS }, (_, i) => ({ k: i, f: partial(pitch, i + 1) }));
    const heard = all.filter(({ f }) => f >= LOWEST && f <= HIGHEST);
    const partials = heard.map(({ k, f }) => ({
      ...{ k, clear: clearOf(f, others) },
      ...{ long: tone(f, LONG), short: tone(f, SHORT) },
    }));
    return { string, pitch, partials };
  });
}

/** Raw sizes over a stretch of the signal, one row for each thing that is followed. */
export interface Rises {
  asked: Asked[];
  /** For each string that is asked for, a row for each of its partials. */
  long: Float32Array[][];
  short: Float32Array[][];
  bands: Float32Array[];
}
const ROOM = LONG / 2;
/** Follows a chord from `at` seconds on, for `frames` steps. `x` at 12 kHz; what lies outside of it is silence. */
// TRLC-LINKS: REQ-SND-917
export function risesOf(
  x: Float32Array,
  { at, frames }: { at: number; frames: number },
  chord: readonly Struck[],
): Rises {
  const first = Math.round(at * RATE) - ROOM;
  const piece = new Float32Array(frames * HOP + 2 * ROOM);
  const from = Math.max(0, first);
  piece.set(x.subarray(from, Math.max(from, first + piece.length)), from - first);
  const row = (size: (middle: number) => number) =>
    Float32Array.from({ length: frames }, (_, i) => size(ROOM + i * HOP));
  const asked = askedFor(chord);
  return {
    asked,
    long: asked.map((a) => a.partials.map((p) => row((m) => sizeAt(piece, m, p.long)))),
    short: asked.map((a) => a.partials.map((p) => row((m) => sizeAt(piece, m, p.short)))),
    bands: BAND_TONES.map((tones) =>
      row((m) => Math.sqrt(tones.reduce((sum, t) => sum + sizeAt(piece, m, t) ** 2, 0))),
    ),
  };
}

/** What the network sees around one moment: all from 0 to 1. */
export interface Figures {
  /** [string][partial, long then short][frame]. */
  rises: Float32Array;
  /** [string][ABOUT]. */
  about: Float32Array;
  /** [band][frame]. */
  bands: Float32Array;
  levels: Float32Array;
}
export const SIZES = {
  rises: STRINGS * 2 * PARTIALS * FRAMES,
  about: STRINGS * ABOUT,
  bands: BANDS * FRAMES,
  levels: BANDS,
};
const TINY = 1e-9;
const top = (v: Float32Array): number => v.reduce((a, b) => Math.max(a, b), 0);
/** 1 for the largest, 0 for 60 dB below it. */
const level = (size: number, largest: number): number => Math.log10(size / (largest + TINY) + 1e-3) / 3 + 1;
/** Puts a row into `to`, its largest value as 1. */
// TRLC-LINKS: REQ-SND-917
function put(to: Float32Array, at: number, row: Float32Array): void {
  const largest = top(row) + TINY;
  for (let i = 0; i < row.length; i++) to[at + i] = row[i] / largest;
}
/** The figures whose window begins at a frame. */
// TRLC-LINKS: REQ-SND-917
export function figuresAt(r: Rises, frame: number): Figures {
  const cut = (row: Float32Array) => row.subarray(frame, frame + FRAMES);
  const out = {
    rises: new Float32Array(SIZES.rises),
    about: new Float32Array(SIZES.about),
    bands: new Float32Array(SIZES.bands),
    levels: new Float32Array(SIZES.levels),
  };
  const largest = Math.max(...r.long.flat().map((row) => top(cut(row))));
  r.asked.forEach((a, n) => {
    const about = out.about.subarray(a.string * ABOUT, (a.string + 1) * ABOUT);
    a.partials.forEach(({ k, clear }, i) => {
      const line = (a.string * 2 * PARTIALS + k) * FRAMES;
      put(out.rises, line, cut(r.long[n][i]));
      put(out.rises, line + PARTIALS * FRAMES, cut(r.short[n][i]));
      about.set([1, clear, level(top(cut(r.long[n][i])), largest)], 3 * k);
    });
    about.set([1, (a.pitch - 55) / 12], 3 * PARTIALS);
  });
  const loudest = r.bands.map((row) => top(cut(row)));
  r.bands.forEach((row, b) => {
    put(out.bands, b * FRAMES, cut(row));
    out.levels[b] = level(loudest[b], Math.max(...loudest));
  });
  return out;
}
