// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Marks one strum of the guitar: which of the strums near the beat it is, its notes, and what the hand did.
import { type Answer, check } from "./check.ts";
import { type Piece, pieceAt } from "./evidence.ts";
import { listed, type Question, REACH, silent, TAIL } from "./hear.ts";
import { type Mark, type Strictness, timingOf } from "./mark.ts";
import type { Stroke, Way } from "./pattern.ts";
import type { Struck } from "./rises.ts";
import type { Ear, Strum } from "./strum.ts";

/** How sure it has to be: set on the learning players of listen-proof/ for less than 2 % wrong, measured on others. */
export interface WayLimits {
  down: number;
  up: number;
  damped: number;
  rings: number;
}
export const LIMITS: WayLimits = { down: 0.8, up: -1.1, damped: 1.5, rings: -1.5 };
/** `lean`: what this guitar adds to every strum, found by the strumming step (lean.ts). */
// TRLC-LINKS: REQ-SND-917
export function wayOf({ way }: Pick<Strum, "way">, lean = 0, limits = LIMITS): Way | null {
  if (way - lean > limits.down) return "down";
  return way - lean < limits.up ? "up" : null;
}
// TRLC-LINKS: REQ-SND-917
export function dampedOf({ damped }: Pick<Strum, "damped">, limits = LIMITS): boolean | null {
  if (damped > limits.damped) return true;
  return damped < limits.rings ? false : null;
}

export interface StrumQuestion extends Omit<Question, "asked"> {
  chord: readonly Struck[];
  /** With a pattern: what the hand should do. */
  stroke?: Stroke;
}
export interface StrumMark {
  mark: Mark;
  strum: Strum | null;
  /** Strums near the beat that were not taken. */
  others: Strum[];
}
/** The part of the signal that belongs to a beat. With a pattern it goes to the middle between two strokes, so that a
 *  stroke that nobody asked for is found too. */
// TRLC-LINKS: REQ-SND-917
export function spanOf({ due, before, after, stroke }: Omit<StrumQuestion, "chord" | "index">): {
  from: number;
  to: number;
} {
  const reach = stroke ? Number.POSITIVE_INFINITY : REACH;
  return { from: due - Math.min(reach, (due - before) / 2), to: due + Math.min(reach, (after - due) / 2) };
}
/** Seconds of signal that are needed after the beat for an answer. */
// TRLC-LINKS: REQ-SND-917
export function patienceOf(q: Omit<StrumQuestion, "chord" | "index">): number {
  return spanOf(q).to - q.due + TAIL;
}
export interface Judge {
  ear: Ear;
  strictness: Strictness;
}
const DAMPED: Answer = { verdict: "right", notes: [] };
/** A damped stroke has no notes to look at: the click is enough. */
// TRLC-LINKS: REQ-SND-917
function answerTo(q: StrumQuestion, piece: () => Piece): Answer {
  if (q.stroke?.muted) return DAMPED;
  return check(
    piece(),
    q.chord.map(([p]) => p),
  );
}
/** `x` at 12 kHz. The strum whose middle is nearest to the beat is the one that was meant. */
// TRLC-LINKS: REQ-SND-917
export function markStrum(x: Float32Array, q: StrumQuestion, { ear, strictness }: Judge): StrumMark {
  const far = (s: Strum) => Math.abs(s.at - q.due);
  const all = ear(x, spanOf(q), q.chord).sort((a, b) => far(a) - far(b));
  const strum = all[0] && far(all[0]) <= REACH ? all[0] : null;
  if (!strum) return { mark: silent(x, { ...q, asked: q.chord.map(([p]) => p) }), strum, others: all };
  const others = all.slice(1);
  const next = Math.min(
    ...others.map((s) => s.first).filter((t) => t > strum.first),
    Math.max(q.after, strum.at + REACH),
  );
  const a = answerTo(q, () => pieceAt(x, strum.first, next));
  const off = Math.round(1000 * (strum.at - q.due));
  const mark: Mark = {
    ...{ index: q.index, verdict: a.verdict, off, timing: timingOf(off, strictness) },
    ...{ wrong: listed(a, "wrong"), unsure: listed(a, "unsure") },
  };
  return { mark, strum, others };
}
