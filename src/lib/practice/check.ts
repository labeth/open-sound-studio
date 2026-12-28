// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Was it this note, or this chord? The song says what is due, so nothing has to be guessed. There are three
// answers: right, wrong, and not sure, which never costs the player anything.
import { evidence, type Piece } from "./evidence.ts";

export type Verdict = "right" | "wrong" | "unsure";
export interface Limits {
  /** Below this a note was not struck. */
  no: number;
  /** From here on it was. */
  yes: number;
}
/** Set on the learning players of listen-proof/ (ways.py), for less than 1 % of right notes marked wrong and 5 % of
 *  wrong ones marked right; measured on others. */
export const ONE_NOTE: Limits = { no: -2.288, yes: -1.495 };
export const CHORD: Limits = { no: -2.68, yes: -1.511 };

export interface Heard {
  note: number;
  evidence: number;
  verdict: Verdict;
}
export interface Answer {
  verdict: Verdict;
  notes: Heard[];
}
// TRLC-LINKS: REQ-SND-910
export function verdictOf(evidence: number, { no, yes }: Limits): Verdict {
  if (evidence < no) return "wrong";
  return evidence < yes ? "unsure" : "right";
}
/** One wrong note makes a chord wrong; one that is not sure leaves the chord open. */
// TRLC-LINKS: REQ-SND-910
export function together(notes: readonly { verdict: Verdict }[]): Verdict {
  if (notes.some((n) => n.verdict === "wrong")) return "wrong";
  return notes.some((n) => n.verdict === "unsure") ? "unsure" : "right";
}
/** The answer for the notes that are due at one attack. */
// TRLC-LINKS: REQ-SND-910
export function check(p: Piece, asked: readonly number[], limits = asked.length > 1 ? CHORD : ONE_NOTE): Answer {
  const due = [...new Set(asked)];
  const notes = due.map((note) => {
    const others = due.filter((o) => o !== note);
    const e = evidence(p, note, others);
    return { note, evidence: e, verdict: verdictOf(e, limits) };
  });
  return { verdict: together(notes), notes };
}
