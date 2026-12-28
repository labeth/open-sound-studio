// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Which open string is this, and how far is it from its pitch?
import { evidence, type Piece, partial } from "./evidence.ts";
import { TUNING } from "./song.ts";
import { BIN } from "./spectrum.ts";

export interface Tuned {
  string: number;
  /** Hundredths of a semitone above the right pitch. */
  cents: number;
}
/** A string within this many cents needs no tuning. */
export const IN_TUNE = 5;
const AROUND = 2; // semitones that a string may be off: the next one is four or five away
const STEP = 0.25; // semitones between two pitches that are tried
const SURE = -1.5; // evidence from which on it is a string and not a noise (check.ts)
const LOUD = 1e-4; // the largest partial, 80 dB below full scale
const USED = [1, 2, 3, 4, 5, 6];
const NEAR = 2 ** (40 / 1200);

const TRIED = TUNING.flatMap((open, string) =>
  Array.from({ length: (2 * AROUND) / STEP + 1 }, (_, i) => ({ string, pitch: open - AROUND + i * STEP })),
);
/** The top of the partial near a frequency: a parabola through three bins has it between them. */
// TRLC-LINKS: REQ-SND-918
function peakAt(s: Float32Array, f: number): { f: number; size: number } | null {
  const [first, last] = [Math.floor(f / NEAR / BIN), Math.ceil((f * NEAR) / BIN)];
  let at = first;
  for (let i = first; i <= last; i++) if (s[i] > s[at]) at = i;
  const [a, b, c] = [s[at - 1], s[at], s[at + 1]];
  if (at === first || at === last || b <= 0) return null;
  return { f: (at + (a - c) / (2 * (a - 2 * b + c))) * BIN, size: b };
}
/** Null when nothing sounds, or no single string. */
// TRLC-LINKS: REQ-SND-918
export function tuned(p: Piece): Tuned | null {
  if (p.top < LOUD) return null;
  const all = TRIED.map((t) => ({ ...t, sure: evidence(p, t.pitch, []) }));
  const best = all.reduce((a, b) => (b.sure > a.sure ? b : a));
  if (best.sure < SURE) return null;
  const peaks = USED.flatMap((k) => {
    const peak = peakAt(p.now, partial(best.pitch, k));
    return peak ? [{ ...peak, cents: 1200 * Math.log2(peak.f / partial(TUNING[best.string], k)) }] : [];
  });
  if (!peaks.length) return null;
  // The strong partials say most, and one that belongs to something else says nothing.
  const middle = peaks.map((q) => q.cents).sort((a, b) => a - b)[peaks.length >> 1];
  const close = peaks.filter((q) => Math.abs(q.cents - middle) < 15);
  const weight = close.reduce((sum, q) => sum + q.size, 0);
  return { string: best.string, cents: close.reduce((sum, q) => sum + q.cents * q.size, 0) / weight };
}
