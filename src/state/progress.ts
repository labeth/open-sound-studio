// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What the player has played, by day and points. It stays in this browser.
import { AGAIN, type Kept, keptAfter } from "../lib/practice/plan.ts";
import { fieldsOf, whole } from "../lib/untrusted.ts";
import { Note } from "./notes.ts";

const DAY = 24 * 60 * 60 * 1000; // ms
export const pointNotes = new Note<Record<string, Kept>>({
  key: "practice progress",
  what: "Your practice points",
  none: {},
});
export const progress = pointNotes.now;
/** Days since 1970 where the player is, so that a new one begins at midnight. */
// TRLC-LINKS: REQ-SND-653
export function today(now = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / DAY);
}
// TRLC-LINKS: REQ-SND-653
export function keep(piece: string, points: number): void {
  pointNotes.set({ ...progress.value, [piece]: keptAfter(progress.value[piece], points, today()) });
}
const LAST_DAY = 100_000;
// TRLC-LINKS: REQ-SND-653, REQ-SND-670
function keptIn(v: unknown): Kept {
  const f = fieldsOf(v);
  return {
    day: whole(f.day, [0, LAST_DAY]),
    step: whole(f.step, [0, AGAIN.length - 1]),
    points: whole(f.points, [0, 100]),
    best: whole(f.best, [0, 100]),
  };
}
/** From a file with the player's work: of two notes on a piece the later one counts. */
// TRLC-LINKS: REQ-SND-653, REQ-SND-670
export async function takeProgress(saved: unknown): Promise<void> {
  const theirs = Object.entries(fieldsOf(saved)).map(([piece, v]) => [piece, keptIn(v)] as const);
  const later = theirs.filter(([piece, k]) => k.day > (progress.value[piece]?.day ?? -1));
  if (later.length) await pointNotes.put({ ...progress.value, ...Object.fromEntries(later) });
}
