// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Finds the strums of a chord in the signal: when, which way, and whether the strings were damped. The chord is known
// from the song; what the pattern wants is not asked, so that it cannot be mistaken for what was heard.
import { network, type Said, type Weights } from "./net.ts";
import { FRAMES, figuresAt, HOP, LEAD, type Rises, risesOf, type Struck } from "./rises.ts";
import { RATE } from "./spectrum.ts";

export interface Strum {
  /** Seconds in the signal: its first string, and its middle, which is its beat. */
  first: number;
  at: number;
  /** How surely it goes down (above 0) or up (below 0), and how surely it is damped. */
  way: number;
  damped: number;
  /** How surely there is a strum at all, above 0. */
  there: number;
  /** Decibels, over the tenth of a second after its first string. */
  level: number;
}
const FRAME = HOP / RATE;
const EVERY = 3; // frames between two moments that are asked about
const APART = 0.07; // seconds between two strums at the least
const LOUDNESS = 0.1; // seconds
const SILENT = -75; // decibels of full scale: the noise of an input whose guitar is still
/** Seconds of signal that are needed after a moment. */
export const AFTER = (FRAMES - LEAD) * FRAME + 0.02;

interface Moment extends Said {
  /** Seconds. */
  t: number;
}
// TRLC-LINKS: REQ-SND-917
function levelAt(x: Float32Array, first: number): number {
  const from = Math.round(first * RATE);
  const piece = x.subarray(Math.max(0, from), from + LOUDNESS * RATE);
  return 10 * Math.log10(piece.reduce((sum, v) => sum + v * v, 1e-12) / (LOUDNESS * RATE));
}
/** Of moments that say there is a strum, the surest within reach of each other. */
// TRLC-LINKS: REQ-SND-917
function surest(all: Moment[]): Moment[] {
  const kept: Moment[] = [];
  for (const m of all.filter((m) => m.there > 0).sort((a, b) => b.there - a.there))
    if (kept.every((k) => Math.abs(k.t + k.first / 1000 - m.t - m.first / 1000) >= APART)) kept.push(m);
  return kept.sort((a, b) => a.t - b.t);
}
export type Ear = (x: Float32Array, span: { from: number; to: number }, chord: readonly Struck[]) => Strum[];

/** `x` at 12 kHz; strums whose first string is between the two moments, in seconds. */
// TRLC-LINKS: REQ-SND-917
export function earOf(weights: Weights): Ear {
  const ask = network(weights);
  const at = (r: Rises, start: number, frame: number): Moment => ({
    ...ask(figuresAt(r, frame)),
    t: start + (frame + LEAD) * FRAME,
  });
  return (x, { from, to }, chord) => {
    const moments = Math.max(1, Math.ceil((to - from) / FRAME / EVERY) + 1);
    const start = from - (LEAD + EVERY) * FRAME;
    const r = risesOf(x, { at: start, frames: (moments + 1) * EVERY + FRAMES + EVERY }, chord);
    const all = Array.from({ length: moments + 1 }, (_, i) => at(r, start, i * EVERY));
    return surest(all).flatMap((m) => {
      // Once more with the first string in its place, as in most of what was learned.
      const place = Math.round((m.t + m.first / 1000 - start) / FRAME) - LEAD;
      const s = at(r, start, Math.max(0, Math.min((moments + 1) * EVERY + EVERY, place)));
      const first = s.t + s.first / 1000;
      const level = levelAt(x, first);
      if (first < from || first >= to || level < SILENT) return [];
      return [{ first, at: s.t + s.middle / 1000, way: s.way, damped: s.damped, there: m.there, level }];
    });
  };
}
