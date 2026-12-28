// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What was heard of a performance whose every stroke is known, counted by tempo, by spread and by mistake.
import type { Told } from "../src/lib/practice/listener.ts";
import { type Pattern, placeOf } from "../src/lib/practice/pattern.ts";
import {
  adviseOn,
  doubtsOf,
  type HeardStroke,
  matched,
  type PatternAdvice,
  type Rounds,
  type StepMark,
  wayOver,
  without,
} from "../src/lib/practice/rounds.ts";
import type { Mistake, Performance, Plan, PlayedStroke } from "./perform.ts";

type Counts = Map<string, Map<string, number>>;
const counts: Counts = new Map();
// TRLC-LINKS: REQ-SND-912
function count(row: string, answer: string): void {
  const now = counts.get(row) ?? new Map<string, number>();
  counts.set(row, now.set(answer, (now.get(answer) ?? 0) + 1));
}
export interface Case {
  plan: Plan;
  done: Performance;
  told: Told[];
}
// TRLC-LINKS: REQ-SND-912
function answer<T>(told: T | null, truth: T): string {
  if (told === null) return "not sure";
  return told === truth ? "right" : "wrong";
}
const MATCH = 0.08; // seconds
// TRLC-LINKS: REQ-SND-912
function heardIn(told: Told[]): HeardStroke[] {
  return told.flatMap((t) => (t.m === "mark" ? [...(t.stroke ? [t.stroke] : []), ...t.others] : []));
}
/** The beats of the strokes whose sound did not arrive. */
// TRLC-LINKS: REQ-SND-912
function lostIn(told: Told[], p: Pattern): number[] {
  const steps = p.strokes.flatMap((due, step) => (due ? [step / p.steps] : []));
  const at = (index: number) => Math.floor(index / steps.length) * p.beats + steps[index % steps.length];
  return told.flatMap((t) => (t.m === "mark" && t.mark.lost ? [at(t.mark.index)] : []));
}
/** One stroke that was played, and what was heard of it. */
// TRLC-LINKS: REQ-SND-912
function compare(rows: string[], s: PlayedStroke, h: HeardStroke | undefined): void {
  for (const row of rows) count(`${row}: stroke`, h ? "heard" : "not heard");
  if (!h) return;
  count("damped or not", answer(h.muted, s.muted));
  if (!s.muted) for (const row of [s.way, ...rows]) count(`${row}: way`, answer(h.way, s.way));
}
/** Every stroke that was played against the nearest one that was heard, and those that nobody played. */
// TRLC-LINKS: REQ-SND-912
function strokes({ plan, done, told }: Case): void {
  const beat = 60 / plan.bpm;
  const heard = heardIn(told);
  const free = new Set(heard);
  for (const s of done.strokes) {
    const far = (h: HeardStroke) => Math.abs(h.at * beat - s.at);
    const [h] = [...free].filter((h) => far(h) < MATCH).sort((a, b) => far(a) - far(b));
    free.delete(h);
    compare([`${plan.bpm} bpm`, `spread ${Math.round(1000 * plan.spread)} ms`], s, h);
  }
  const share = "heard where nobody played, before its loudness is asked";
  for (const h of heard) count(share, free.has(h) ? "nobody" : "played");
}
const NAMES: Partial<Record<Mistake, string>> = {
  none: "clean",
  missing: "missing",
  extra: "extra",
  "other way": "other way",
  "not damped": "not damped",
};
/** Accents that were no louder are a hint and no advice. */
const isFlat = (p: Pattern, r: Rounds): boolean => doubtsOf(p, r).some((d) => d.startsWith("The weight on "));
/** The mark of a stroke that was played as the pattern has it. */
// TRLC-LINKS: REQ-SND-912
function asWritten(mark: StepMark | null): void {
  if (mark) count("each stroke as written", mark);
}
/** Was this mistake found where it was made, and was it claimed where it was not (or at another place)? */
// TRLC-LINKS: REQ-SND-912
function claim(kind: Mistake, { mistake, right, said }: { mistake: Mistake; right: boolean; said: boolean }): void {
  if (kind === mistake) count(`made: ${kind}`, right ? "found" : "not found");
  if (kind !== mistake || (said && !right)) count(`not made: ${kind}`, said ? "claimed" : "not claimed");
}
/** Is that what was wrong, at its place? */
// TRLC-LINKS: REQ-SND-912
function isRight({ pattern, mistake, step }: Plan, r: Rounds, a: PatternAdvice): boolean {
  if (mistake === "no accent") return isFlat(pattern, r) && a.cause === "clean";
  return a.cause === NAMES[mistake] && (mistake === "none" || a.step === step);
}
/** A mistake of one round is only a doubt, and no advice may come of it. */
// TRLC-LINKS: REQ-SND-912
function isDoubted({ pattern, step, only }: Plan, r: Rounds): boolean {
  const place = `the ${pattern.strokes[step]?.way} on ${placeOf(pattern, step)}.`;
  const said = doubtsOf(pattern, r).some((d) => d.startsWith(`In round ${only! + 1} `) && d.endsWith(place));
  return said && adviseOn(pattern, r).cause === "clean";
}
/** Down and up are only a hint, so they are counted by the step and not as the verdict. */
// TRLC-LINKS: REQ-SND-912
function hints({ pattern, mistake, step }: Plan, r: Rounds): void {
  pattern.strokes.forEach((due, i) => {
    if (!due || due.muted) return;
    const turned = mistake === "other way" && i === step;
    const way = wayOver(r, i);
    const said = way === null ? "not sure" : way === due.way ? "as written" : "the other way";
    count(`hint, played ${turned ? "the other way" : "as written"}`, said);
  });
}
// TRLC-LINKS: REQ-SND-912
function verdict({ plan, told }: Case): string {
  const { pattern, mistake, rounds, only } = plan;
  const r = without(matched(pattern, heardIn(told), rounds), pattern, lostIn(told, pattern));
  const a = adviseOn(pattern, r);
  if (mistake === "none") r.marks.flat().forEach(asWritten);
  hints(plan, r);
  const right = only === null ? isRight(plan, r, a) : isDoubted(plan, r);
  count(`pattern, mistake: ${mistake}${only === null ? "" : " once"}`, right ? "right" : `said ${a.cause}`);
  if (only === null) {
    for (const [kind, cause] of Object.entries(NAMES) as [Mistake, string][])
      claim(kind, { mistake, right, said: a.cause === cause });
    claim("no accent", { mistake, right, said: isFlat(pattern, r) });
  }
  return a.title;
}
/** One performance more; what the page says of it. */
// TRLC-LINKS: REQ-SND-912
export function tally(c: Case): string {
  strokes(c);
  return verdict(c);
}
/** All that was counted, a line for each row with its shares. */
// TRLC-LINKS: REQ-SND-912
export function print(): void {
  for (const [row, answers] of [...counts].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) {
    const n = [...answers.values()].reduce((a, b) => a + b, 0);
    const shares = [...answers]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([a, k]) => `${a} ${((100 * k) / n).toFixed(1)}%`);
    console.log(`${row.padEnd(44)} ${String(n).padStart(5)}  ${shares.join(", ")}`);
  }
}
