// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Marks one note or chord of the guitar from the recorded signal: finds the strike that belongs to the beat, and
// asks whether it was what the song wants.
import { attacks } from "./attack.ts";
import { type Answer, check } from "./check.ts";
import { pieceAt } from "./evidence.ts";
import { type Mark, type Strictness, timingOf } from "./mark.ts";

export interface Question {
  index: number;
  /** Seconds in the signal: when it is due, and when the notes before and after it are. */
  due: number;
  before: number;
  after: number;
  asked: number[];
}
export const REACH = 0.25; // seconds on each side of the beat, but not past the middle to the next one
export const TAIL = 0.35; // seconds after the last strike that the check looks at
const SILENCE = 1e-3; // the largest partial, 60 dB below full scale: nothing sounds at all

/** Seconds of signal that are needed after the beat before the answer can be given. */
export const PATIENCE = REACH + TAIL;

export const listed = (a: Answer, verdict: "wrong" | "unsure"): number[] =>
  a.notes.filter((n) => n.verdict === verdict).map((n) => n.note);

/** Nothing was struck near the beat. A chord that still rings may have been struck too softly to see: not sure. */
// TRLC-LINKS: REQ-SND-911
export function silent(x: Float32Array, q: Question): Mark {
  const p = pieceAt(x, q.due, q.after);
  const nothing = {
    index: q.index,
    verdict: "missed" as const,
    off: null,
    timing: null,
    wrong: [...q.asked],
    unsure: [],
  };
  if (p.top < SILENCE) return nothing;
  const a = check(p, q.asked);
  if (a.verdict === "wrong") return { ...nothing, wrong: listed(a, "wrong") };
  return { ...nothing, verdict: "unsure", wrong: [], unsure: listed(a, "unsure") };
}
/** `x` at 12 kHz. Of several strikes near the beat the nearest with the right notes counts, else the nearest. */
// TRLC-LINKS: REQ-SND-910, REQ-SND-911
export function hear(x: Float32Array, q: Question, strictness: Strictness): Mark {
  const from = q.due - Math.min(REACH, (q.due - q.before) / 2);
  const to = q.due + Math.min(REACH, (q.after - q.due) / 2);
  const near = attacks(x, from, to).sort((a, b) => Math.abs(a - q.due) - Math.abs(b - q.due));
  if (!near.length) return silent(x, q);
  const answers = near.map((at) => ({ at, a: check(pieceAt(x, at, Math.max(q.after, at + REACH)), q.asked) }));
  const { at, a } = answers.find((c) => c.a.verdict !== "wrong") ?? answers[0];
  const off = Math.round(1000 * (at - q.due));
  return {
    ...{ index: q.index, verdict: a.verdict, off, timing: timingOf(off, strictness) },
    ...{ wrong: listed(a, "wrong"), unsure: listed(a, "unsure") },
  };
}
