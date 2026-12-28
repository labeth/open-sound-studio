// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What the player reads about a note or chord that was just played.
import { chordOf } from "./coach.ts";
import type { Mark } from "./mark.ts";
import { type Due, STRINGS } from "./song.ts";

/** The strings of these notes, in words. */
// TRLC-LINKS: REQ-SND-904
function stringsOf(d: Due, pitches: readonly number[]): string {
  const at = d.notes.filter((n) => pitches.includes(n.pitch) && n.string !== undefined);
  return at.length === 1 ? `the ${STRINGS[at[0].string!]} string` : `${at.length} strings`;
}
/** Not sure of a chord still says what was heard of it, when that is most of it. */
// TRLC-LINKS: REQ-SND-904
function doubt(d: Due, { unsure, lost }: Mark): string {
  if (lost) return "Your sound had a gap, does not count";
  const name = chordOf(d);
  if (!name || 2 * unsure.length >= d.notes.length) return "Not sure, does not count";
  return `${name}, not sure about ${stringsOf(d, unsure)}`;
}
/** After the sign of a mark: its word, by how much, and which string. */
// TRLC-LINKS: REQ-SND-904
export function saying(d: Due, mark: Mark): string {
  if (mark.verdict === "unsure") return doubt(d, mark);
  if (mark.verdict === "missed") return "Missed";
  const ring = stringsOf(d, mark.wrong);
  if (mark.verdict === "wrong") return d.notes[0].string === undefined ? "Wrong" : `Wrong: ${ring} did not ring`;
  if (mark.timing === "on time") return "Right";
  return `${mark.timing === "early" ? "Early" : "Late"} by ${Math.abs(mark.off!)} ms`;
}
