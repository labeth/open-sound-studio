// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A strumming pattern over several rounds of the same bar: what was heard on each step, and one thing to say about it.
// One stroke that cannot be told says little; the same step in six rounds says a lot.
import type { Mark } from "./mark.ts";
import { type Pattern, placeOf, type Stroke, type Way } from "./pattern.ts";

/** A stroke as it was heard, without knowing the pattern. */
export interface HeardStroke {
  /** Its middle, in beats from the start of the first round. */
  at: number;
  /** Null when it cannot be told by this stroke alone. */
  way: Way | null;
  /** How surely it went down (above 0) or up (below 0); the same step in several rounds adds up. */
  sure: number;
  muted: boolean | null;
  /** How surely there was a stroke at all, above 0. */
  there: number;
  /** Decibels. */
  level: number;
}
export type StepMark = "right" | "other way" | "not damped" | "damped" | "missing" | "unsure";
export interface Extra {
  round: number;
  /** The nearest step. */
  step: number;
}
export interface Rounds {
  /** One mark for each stroke of the pattern in each round; null where the pattern has none. */
  marks: (StepMark | null)[][];
  /** The stroke that was taken for each step. */
  taken: (HeardStroke | null)[][];
  extras: Extra[];
  /** Second strokes at the place of one that was due. */
  twice: Extra[];
  /** Strokes of which the sound did not arrive here. */
  lost: number;
  /** Doubts about single strings (strings.ts), in words. */
  strings: string[];
}

// TRLC-LINKS: REQ-SND-917
function dampedMark(muted: boolean | null): StepMark {
  if (muted === null) return "unsure";
  return muted ? "right" : "not damped";
}
// TRLC-LINKS: REQ-SND-917
export function judged(due: Stroke, heard: HeardStroke | null): StepMark {
  if (!heard) return "missing";
  // The way of a damped stroke cannot be heard: it counts when the click is there.
  if (due.muted) return dampedMark(heard.muted);
  if (heard.muted) return "damped";
  if (heard.way === null) return "unsure";
  return heard.way === due.way ? "right" : "other way";
}
const LIKELY = 2; // how surely there was a stroke at all
const POSSIBLE = 1; // and when it is not even sure that there was none
const SOFT = 2; // decibels more, at the place of a stroke: a soft one perhaps
const FAINT = 9; // decibels below the other strokes: the hand that comes to rest on the strings, and no stroke
const FAINT_CHUCK = 20; // a damped stroke is over sooner
const ORDINARY = 3; // decibels above faint: a sound as loud as a stroke, whatever the network makes of it
type Enough = (h: HeardStroke, due: Stroke | null) => boolean;
interface Played {
  free: Set<HeardStroke>;
  rounds: number;
}
/** The stroke that is taken for each step: the nearest one, at most half a step away. */
// TRLC-LINKS: REQ-SND-917
function takenOf(p: Pattern, { free, rounds }: Played, enough: Enough): Rounds["taken"] {
  const size = p.strokes.length;
  return Array.from({ length: rounds }, (_, round) =>
    p.strokes.map((due, step) => {
      const at = (round * size + step) / p.steps;
      const near = [...free].filter((h) => Math.abs(h.at - at) * p.steps <= 0.5 && enough(h, due));
      const best = near.sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
      if (!due || !best) return null;
      free.delete(best);
      return best;
    }),
  );
}
/** Decibels above what is loud enough for a stroke of this hand, whose usual loudness is that of the strokes in their
 *  places. */
// TRLC-LINKS: REQ-SND-917
function loudnessFor(p: Pattern, heard: readonly HeardStroke[], rounds: number) {
  const all = takenOf(p, { free: new Set(heard), rounds }, () => true).flatMap((row) =>
    row.flatMap((h, step) => (h && !p.strokes[step]?.muted ? [h.level] : [])),
  );
  const usual = all.sort((a, b) => a - b)[all.length >> 1] ?? Number.NEGATIVE_INFINITY;
  return (h: HeardStroke, due: Stroke | null) => h.level - usual + (due?.muted ? FAINT_CHUCK : FAINT);
}
/** Only a sound that rings, and where the pattern has none: a damped one is a hand that lets go or comes to rest as a
 *  rule, and a second one at the place of a stroke is that slow strum heard twice. */
// TRLC-LINKS: REQ-SND-917
function extrasIn(p: Pattern, left: HeardStroke[], rounds: number): Extra[] {
  const size = p.strokes.length;
  return left.flatMap((h) => {
    const step = Math.round(h.at * p.steps);
    const inside = step >= 0 && step < rounds * size;
    return inside && !h.muted && !p.strokes[step % size] ? [{ round: Math.floor(step / size), step: step % size }] : [];
  });
}
const SECOND = 0.25; // of a step: what is nearer to the stroke is that same slow strum heard twice
/** A second sound at the place of a stroke that came. It may be the hand that lets go, so it is only a doubt. */
// TRLC-LINKS: REQ-SND-917
function twiceIn(p: Pattern, taken: Rounds["taken"], left: HeardStroke[]): Extra[] {
  const size = p.strokes.length;
  return left.flatMap((h) => {
    const at = Math.round(h.at * p.steps);
    const [round, step] = [Math.floor(at / size), at % size];
    const stroke = taken[round]?.[step];
    return stroke && Math.abs(h.at - stroke.at) * p.steps > SECOND ? [{ round, step }] : [];
  });
}
// TRLC-LINKS: REQ-SND-923
function couldBe(h: HeardStroke, loud: number): boolean {
  return loud > ORDINARY || (h.there > POSSIBLE && loud > -SOFT);
}
/** The strokes of each step, and what is left over. Where something was heard, but not surely a stroke, the player is
 *  not told that his stroke is missing. */
// TRLC-LINKS: REQ-SND-917
export function matched(p: Pattern, heard: readonly HeardStroke[], rounds: number): Rounds {
  const loudness = loudnessFor(p, heard, rounds);
  const free = new Set(heard);
  const taken = takenOf(p, { free, rounds }, (h, due) => h.there > LIKELY && loudness(h, due) > 0);
  const maybe = takenOf(p, { free: new Set(free), rounds }, (h, due) => couldBe(h, loudness(h, due)));
  const marks = taken.map((row, round) =>
    row.map((h, step) => {
      const due = p.strokes[step];
      if (!due) return null;
      return !h && maybe[round][step] ? "unsure" : judged(due, h);
    }),
  );
  const left = [...free].filter((h) => h.there > LIKELY && loudness(h, null) > 0);
  const more = { extras: extrasIn(p, left, rounds), twice: twiceIn(p, taken, left) };
  return { marks, taken, ...more, lost: 0, strings: [] };
}
/** The rounds when nothing was due before the step `first` of the first one: a song that begins with a pickup. */
// TRLC-LINKS: REQ-SND-922
export function dueFrom(r: Rounds, first: number): Rounds {
  const asked = (round: number, step: number) => round > 0 || step >= first;
  const marks = r.marks.map((row, round) => row.map((m, step) => (asked(round, step) ? m : null)));
  const [extras, twice] = [r.extras, r.twice].map((all) => all.filter((e) => asked(e.round, e.step)));
  return { ...r, marks, extras, twice };
}
/** The rounds when the sound of some beats did not arrive here: a stroke that was due there is not missing. */
// TRLC-LINKS: REQ-SND-917, REQ-SND-919
export function without(r: Rounds, p: Pattern, beats: readonly number[]): Rounds {
  const size = p.strokes.length;
  const gone = new Set(beats.map((at) => Math.round(at * p.steps)));
  const marks = r.marks.map((row, round) =>
    row.map((m, step) => (m === "missing" && gone.has(round * size + step) ? "unsure" : m)),
  );
  return { ...r, marks, lost: gone.size };
}

export const SURE = 3; // rounds that say something about a step
const MOST = 0.75; // of these rounds
/** Is it a habit? At least three rounds, and three of four. */
// TRLC-LINKS: REQ-SND-917
export function habit(times: number, rounds: number): boolean {
  return times >= SURE && times >= MOST * rounds;
}
const LOUDER = 2; // decibels that an accent has over the other strokes
/** What is told after some rounds; `step` is where to look. */
export interface PatternAdvice {
  cause: StepMark | "extra" | "silent" | "clean" | "too few";
  step: number | null;
  title: string;
  why: string;
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

const SUM = 4; // how sure the rounds together have to be of a way: less, and fast strums are named wrongly
const ONE = 6; // and how much one of them counts at most
// TRLC-LINKS: REQ-SND-917
function ringing(r: Rounds, step: number): HeardStroke[] {
  return r.taken.flatMap((row) => row[step] ?? []).filter((h) => !h.muted);
}
/** Which way the strokes of a step went, by all rounds together: each may be in doubt and the whole still clear. To ask
 *  that three rounds lean the same way was tried and costs more than it gives (docs/practice-mode.md, 4b). */
// TRLC-LINKS: REQ-SND-917
export function wayOver(r: Rounds, step: number): Way | null {
  const heard = ringing(r, step);
  if (heard.length < SURE) return null;
  const sum = heard.reduce((all, { sure }) => all + Math.max(-ONE, Math.min(ONE, sure)), 0);
  if (Math.abs(sum) < SUM) return null;
  return sum > 0 ? "down" : "up";
}
const EACH = 2; // rounds that have to name a way before it counts beside the other one
/** Did the strokes of a step go down in some rounds and up in others? */
// TRLC-LINKS: REQ-SND-973
export function wentBothWays(r: Rounds, step: number): boolean {
  const ways = ringing(r, step).map((h) => h.way);
  return (["down", "up"] as const).every((way) => ways.filter((w) => w === way).length >= EACH);
}
type Place = (way: Way, place: string) => string;
type Fault = "missing" | "not damped" | "damped" | "extra";
/** What is said of a fault that is a habit, and of one that came in fewer rounds. */
const FAULTS: Record<Fault, { most: Place; once: Place }> = {
  missing: {
    most: (way, place) => `The ${way} on ${place} is missing`,
    once: (way, place) => `I did not hear the ${way} on ${place}`,
  },
  "not damped": {
    most: (_, place) => `The stroke on ${place} should be damped`,
    once: (_, place) => `the stroke on ${place} rang`,
  },
  damped: {
    most: (_, place) => `The stroke on ${place} should ring`,
    once: (_, place) => `the stroke on ${place} sounded damped`,
  },
  extra: {
    most: (_, place) => `There is a stroke too many at ${place}`,
    once: (_, place) => `I heard one stroke more at ${place}`,
  },
};
export interface Found {
  cause: Fault;
  step: number;
  /** The rounds in which it came. */
  rounds: number[];
}
// TRLC-LINKS: REQ-SND-917
function faultsOf(p: Pattern, r: Rounds): Found[] {
  const silent = silentIn(r);
  const at = (step: number, cause: Fault) =>
    r.marks.flatMap((row, i) => (row[step] === cause && !silent.includes(i) ? [i] : []));
  const marked = (["missing", "not damped", "damped"] as const).flatMap((cause) =>
    p.strokes.map((_, step) => ({ cause, step, rounds: at(step, cause) })),
  );
  const extra = p.strokes.map((_, step) => {
    const rounds = new Set(r.extras.filter((e) => e.step === step).map((e) => e.round));
    return { cause: "extra" as const, step, rounds: [...rounds].sort((a, b) => a - b) };
  });
  return [...marked, ...extra].filter((f) => f.rounds.length).sort((a, b) => b.rounds.length - a.rounds.length);
}
/** "round 2", "rounds 1 and 3", "5 of 16 rounds". */
// TRLC-LINKS: REQ-SND-917
function when(found: number[], all: number): string {
  if (found.length > 2) return `${found.length} of ${all} rounds`;
  return `round${found.length > 1 ? "s" : ""} ${found.map((i) => i + 1).join(" and ")}`;
}
const placeIn = (p: Pattern, step: number) => [p.strokes[step]?.way ?? "down", placeOf(p, step)] as const;
/** The rounds in which nothing at all was heard: they were not played, and that is told at once. */
// TRLC-LINKS: REQ-SND-917
export function silentIn(r: Rounds): number[] {
  const strokes = (row: (StepMark | null)[]) => row.filter((m) => m !== null);
  const quiet = (round: number) => !r.extras.some((e) => e.round === round);
  return r.marks.flatMap((row, i) => (strokes(row).every((m) => m === "missing") && quiet(i) ? [i] : []));
}
/** The faults that came in three of four rounds: only these are told unasked, and count. */
// TRLC-LINKS: REQ-SND-917
export function habitsOf(p: Pattern, r: Rounds): Found[] {
  return faultsOf(p, r).filter((f) => habit(f.rounds.length, r.marks.length));
}
/** What came in fewer rounds, and where it is not even sure: one of seven who played it right gets such a remark, so it
 *  is only told to a player who asks. */
// TRLC-LINKS: REQ-SND-917
export function doubtsOf(p: Pattern, r: Rounds): string[] {
  const all = r.marks.length;
  const once = faultsOf(p, r)
    .filter((f) => !habit(f.rounds.length, all))
    .map(({ cause, step, rounds }) => `In ${when(rounds, all)} ${FAULTS[cause].once(...placeIn(p, step))}.`);
  const unclear = p.strokes.flatMap((_, step) => {
    const rounds = r.marks.flatMap((row, i) => (row[step] === "unsure" && !r.taken[i][step] ? [i] : []));
    const [way, place] = placeIn(p, step);
    return rounds.length ? [`In ${when(rounds, all)} I was not sure about the ${way} on ${place}.`] : [];
  });
  return [...once, ...unclear, ...r.strings, ...doubled(p, r), ...flat(p, r)];
}
/** Steps at which a second stroke came again and again. Four of 96 who played as written are told so. */
// TRLC-LINKS: REQ-SND-917
function doubled(p: Pattern, r: Rounds): string[] {
  return p.strokes.flatMap((_, step) => {
    const rounds = [...new Set(r.twice.filter((e) => e.step === step).map((e) => e.round))];
    if (!habit(rounds.length, r.marks.length)) return [];
    return [`In ${when(rounds, r.marks.length)} I may have heard two strokes on ${placeOf(p, step)}.`];
  });
}
/** Accents that are no louder. One of fourteen who played them is told so, since strums differ by themselves. */
// TRLC-LINKS: REQ-SND-917
function flat(p: Pattern, r: Rounds): string[] {
  const by = r.marks.length < SURE ? null : accentOf(p, r);
  if (by === null || by >= LOUDER) return [];
  const step = p.strokes.findIndex((s) => s?.accent && !s.muted);
  return [`The weight on ${placeOf(p, step)}: it sounded no louder than the other strokes.`];
}
/** The mark of one stroke as the player is told it: a fault that is no habit is not sure, and costs nothing. */
// TRLC-LINKS: REQ-SND-917
export function settled(mark: Mark, step: number, habits: readonly Found[]): Mark {
  const { stroke } = mark;
  if (stroke !== "missing" && stroke !== "damped" && stroke !== "not damped") return mark;
  if (habits.some((h) => h.step === step && h.cause === stroke)) return mark;
  return { ...mark, verdict: stroke === "missing" ? "unsure" : mark.verdict, stroke: "unsure" };
}
/** A way that differs from the pattern, as far as the sound tells: too unsure to be told without being asked for. */
// TRLC-LINKS: REQ-SND-917, REQ-SND-973
export function wayHint(p: Pattern, r: Rounds, step: number): string {
  const due = p.strokes[step];
  if (!due || due.muted) return "";
  const way = wayOver(r, step);
  const place = placeOf(p, step);
  if (wentBothWays(r, step))
    return `The stroke on ${place} sounded sometimes down and sometimes up; the pattern has it ${due.way}.`;
  if (!way) return `The stroke on ${place}: down or up could not be told.`;
  if (way === due.way) return `The stroke on ${place} sounded like ${ofWay(way)} stroke, as in the pattern.`;
  return `The stroke on ${place} may have sounded like ${ofWay(way)} stroke; the pattern has it ${due.way}.`;
}
const ofWay = (way: Way): string => (way === "up" ? "an up" : "a down");
/** Decibels by which the accents are louder than the other strokes that ring; null without either. */
// TRLC-LINKS: REQ-SND-917
export function accentOf(p: Pattern, r: Rounds): number | null {
  const levels = (accent: boolean) => {
    const steps = p.strokes.flatMap((due, step) => (due && !due.muted && due.accent === accent ? [step] : []));
    return r.taken.flatMap((row) => steps.flatMap((step) => row[step]?.level ?? []));
  };
  const [loud, plain] = [levels(true), levels(false)];
  return loud.length >= SURE && plain.length >= SURE ? mean(loud) - mean(plain) : null;
}
const LOST: PatternAdvice = {
  ...{ cause: "clean", step: null, title: "The strokes that arrived are right" },
  why: "Some of the sound was lost on the way. Close other programs, then play it again.",
};
/** Every stroke was right as far as it was heard: the words say how far that is. */
// TRLC-LINKS: REQ-SND-917
function clean(p: Pattern, r: Rounds): PatternAdvice {
  if (r.lost) return LOST;
  const rounds = `${r.marks.length} rounds in a row.`;
  if (!doubtsOf(p, r).length) return { cause: "clean", step: null, title: "All strokes are there", why: rounds };
  const why = `${rounds} What I am not sure about is under the pattern.`;
  return { cause: "clean", step: null, title: "I heard nothing that keeps coming back wrong", why };
}
const FEW: PatternAdvice = {
  ...{ cause: "too few", step: null, title: "I judge strokes only when a part is repeated" },
  why: "One stroke that I do not hear says little. Three rounds or more show what keeps coming back.",
};
// TRLC-LINKS: REQ-SND-917
function habitual(p: Pattern, r: Rounds): PatternAdvice {
  const [worst] = habitsOf(p, r);
  if (!worst) return clean(p, r);
  const { cause, step, rounds } = worst;
  const why = `In ${rounds.length} of ${r.marks.length} rounds.`;
  return { cause, step, title: FAULTS[cause].most(...placeIn(p, step)), why };
}
/** One thing about the pattern: that it was not played, or the habit that comes in the most rounds. */
// TRLC-LINKS: REQ-SND-917
export function adviseOn(p: Pattern, r: Rounds): PatternAdvice {
  const silent = silentIn(r);
  const all = r.marks.length;
  if (silent.length)
    return {
      cause: "silent",
      step: null,
      title: `I heard nothing in ${when(silent, all)}`,
      why: "Not one stroke came.",
    };
  return all < SURE ? FEW : habitual(p, r);
}
