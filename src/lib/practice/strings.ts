// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A string of a chord that did not ring: told only when it keeps coming back. A finger that damps a string does it
// again; what came once or twice is wrong too often to be told to a player who did not ask.
import type { Mark } from "./mark.ts";
import { habit } from "./rounds.ts";
import { type Due, STRINGS } from "./song.ts";

/** A chord that was struck, and how often the same comes again. */
export interface Strike {
  mark: Mark;
  due: Due;
  /** What is compared: the same step of a pattern in all rounds, or the same chord in all its strikes. */
  same: string;
  /** Where that is, in words: "on 3", "in Em". */
  place: string;
  /** Rounds, or strikes of the chord. */
  all: number;
}
const REPEATED = 4; // strikes of a chord from which on they are compared, when no pattern gives rounds
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
function silentTimes(strikes: readonly Strike[]): Map<string, number> {
  const times = new Map<string, number>();
  // (of a stroke that was missed nothing is said about its strings)
  for (const { mark, same } of strikes.filter((s) => s.mark.verdict !== "missed"))
    for (const pitch of mark.wrong) times.set(`${same} ${pitch}`, (times.get(`${same} ${pitch}`) ?? 0) + 1);
  return times;
}
/** A mark without the strings that are only a doubt: they are not sure, and neither is the chord without any other. */
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
function without(mark: Mark, doubted: (pitch: number) => boolean): Mark {
  const some = mark.wrong.filter(doubted);
  if (!some.length) return mark;
  const wrong = mark.wrong.filter((pitch) => !doubted(pitch));
  const verdict = mark.verdict === "wrong" && !wrong.length ? "unsure" : mark.verdict;
  return { ...mark, verdict, wrong, unsure: [...mark.unsure, ...some] };
}
/** The marks as the player is told them, and the doubts for when he asks. */
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
export function settledStrings(strikes: readonly Strike[]): { marks: Mark[]; doubts: string[] } {
  const times = silentTimes(strikes);
  const doubts = new Set<string>();
  const marks = strikes.map(({ mark, due, same, place, all }) => {
    if (mark.verdict === "missed") return mark;
    return without(mark, (pitch) => {
      const n = times.get(`${same} ${pitch}`)!;
      if (habit(n, all)) return false;
      const string = due.notes.find((d) => d.pitch === pitch)?.string ?? 0;
      doubts.add(`I did not hear the ${STRINGS[string]} string ${place}, ${n} of ${all} times.`);
      return true;
    });
  });
  return { marks, doubts: [...doubts] };
}
/** The strikes of a run without a pattern; a chord that comes less often is not compared, and told as it was heard. */
// TRLC-LINKS: REQ-SND-906
export function strikesOf(dues: readonly Due[], marks: readonly Mark[], nameOf: (d: Due) => string): Strike[] {
  const same = (d: Due) => d.notes.map((n) => n.pitch).join();
  const often = (d: Due) => d.notes.length > 2 && dues.filter((o) => same(o) === same(d)).length >= REPEATED;
  const struck = marks.map((mark) => ({ mark, due: dues[mark.index] })).filter(({ due }) => often(due));
  return struck.map(({ mark, due }) => {
    const all = struck.filter((s) => same(s.due) === same(due)).length;
    return { mark, due, same: same(due), place: `in ${nameOf(due)}`, all };
  });
}
