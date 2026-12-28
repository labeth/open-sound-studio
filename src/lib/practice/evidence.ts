// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What the spectrum says about one note that should sound among others: do its partials stand out against those of
// the likeliest mistakes (a fret off, an octave off, the chord before still ringing)?
import { partialAt, RATE, spectrum } from "./spectrum.ts";

/** Partials of a note that are looked at. */
export const PARTIALS = 8;
const STIFFNESS = 6e-5; // of a middle string: partial k lies at k f sqrt(1 + B k^2)
const LOWEST = 70; // hertz
const TOP = 5000;
const FLOOR = 10; // octaves of level under the largest partial that still count
const SAME = 40; // cents within which two partials cannot be told apart

/** Seconds of the signal that are looked at, counted from the attack. */
export const SKIP = 0.03;
export const LOOK = 0.25;
export const LEAST = 0.08;
const BEFORE = 0.12;

/** The signal around one attack. */
export interface Piece {
  /** After and before the attack. */
  now: Float32Array;
  then: Float32Array;
  /** The largest partial after it. */
  top: number;
  /** Seconds that were looked at. */
  length: number;
}
// TRLC-LINKS: REQ-SND-910
export function hertz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}
// TRLC-LINKS: REQ-SND-910
function largest(s: Float32Array): number {
  const bins = (s.length * 2) / RATE;
  let top = 1e-6;
  for (let i = Math.floor(LOWEST * bins); i < TOP * bins; i++) top = Math.max(top, s[i]);
  return top;
}
/** `x` at 12 kHz; the attack at `onset` seconds; the next one, which ends the look, at `next`. */
// TRLC-LINKS: REQ-SND-910
export function pieceAt(x: Float32Array, onset: number, next = Number.POSITIVE_INFINITY): Piece {
  const length = Math.max(LEAST, Math.min(LOOK, next - 0.01 - onset - SKIP));
  const now = spectrum(x, Math.round((onset + SKIP) * RATE), Math.round(length * RATE));
  const then = spectrum(x, Math.round((onset - 0.01 - BEFORE) * RATE), Math.round(BEFORE * RATE));
  return { now, then, top: largest(now), length };
}

/** 0 for the largest partial, -1 for one that is 60 dB below it or less. */
// TRLC-LINKS: REQ-SND-910
export function levelOf(size: number, top: number): number {
  return Math.max(-1, Math.log2(size / top + 1e-9) / FLOOR);
}
// TRLC-LINKS: REQ-SND-910
export function partial(note: number, k: number): number {
  return hertz(note) * k * Math.sqrt(1 + STIFFNESS * k * k);
}
/** How strongly partials of other notes fall on this frequency: 1 for a fundamental, less for high ones. */
// TRLC-LINKS: REQ-SND-910
export function covered(f: number, others: readonly number[]): number {
  return others.reduce((sum, o) => {
    const k = Math.round(f / hertz(o));
    if (k < 1 || k > 12) return sum;
    return Math.abs(1200 * Math.log2(f / partial(o, k))) < SAME ? sum + 1 / k : sum;
  }, 0);
}

const STEPS = Array.from({ length: PARTIALS }, (_, i) => i + 1);
/** Of a string an octave lower, which would sound halfway between the partials of the note. */
const HALFWAY = [1 / 2, 3 / 2, 5 / 2];
// The numbers of the rule, found by trying about 700 sets on the learning players of listen-proof/.
const RISE = 0.4; // of what a partial rose since the moment before the strike
const RISEN = 0.1; // that a partial which did not fall is given
const STRONG = 2.5; // how much the strength of a partial counts
const SHARED = 0.05; // how much a partial counts that another note of the chord has too

interface Partial {
  k: number;
  value: number;
  weight: number;
}
// TRLC-LINKS: REQ-SND-910
function mean(all: Partial[]): number {
  return all.reduce((s, p) => s + p.value * p.weight, 0) / all.reduce((s, p) => s + p.weight, 0);
}
/** How surely the note was struck: about 0 at most, -4 when nothing speaks for it. `others` are the notes that
 *  should sound with it. */
// TRLC-LINKS: REQ-SND-910
export function evidence(p: Piece, note: number, others: readonly number[]): number {
  const seen = (f: number) => levelOf(partialAt(p.now, f), p.top);
  const partials = STEPS.map((k): Partial => {
    const f = partial(note, k);
    const level = seen(f);
    const beside = level - Math.max(seen(partial(note - 1, k)), seen(partial(note + 1, k)));
    const risen = level - levelOf(partialAt(p.then, f), p.top);
    const value = Math.min(beside, RISE * risen + RISEN) + STRONG * level;
    return { k, value, weight: (covered(f, others) ? SHARED : 1) / Math.sqrt(k) };
  });
  // A note an octave lower lacks the odd partials, so these alone must say it too.
  const odd = partials.filter(({ k }) => k % 2 === 1);
  const free = HALFWAY.map((k) => k * hertz(note)).filter((f) => !covered(f, others));
  const against = free.reduce((sum, f) => sum + seen(f) + 1, 0) / HALFWAY.length;
  return Math.min(mean(partials), mean(odd)) - against;
}
