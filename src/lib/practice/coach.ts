// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Finds the cause of the errors of a run and proposes one next exercise. Rules only, in the order of what
// helps most; each needs several cases before it speaks.
import { nameOfNotes, textOf } from "./chords.ts";
import { grouped } from "./group.ts";
import { type Mark, score, TOLERANCE } from "./mark.ts";
import type { PatternAdvice } from "./rounds.ts";
import { type Due, type Note, type Part, type Song, STRINGS } from "./song.ts";

export interface Exercise {
  /** First bar, and the bar after the last. */
  from: number;
  to: number;
  /** Percent of the tempo of the song. */
  tempo: number;
}
export interface Advice {
  cause: "change" | "string" | "jump" | "finger" | "rushing" | "dragging" | "bar" | "hand" | "clean";
  /** What happened, and what to do about it. */
  title: string;
  why: string;
  what: string;
  /** The chord to show, and the string that kept silent. */
  chord?: { due: Due; string: number };
  exercise: Exercise;
}
interface Step {
  due: Due;
  mark: Mark;
  previous: Due | null;
}
export interface Performance {
  song: Song;
  part: Part;
  marks: readonly Mark[];
  /** Percent of the tempo of the song at which it was played. */
  tempo: number;
  /** The bars that were played. */
  bars: { from: number; to: number };
}
interface Run extends Omit<Performance, "marks"> {
  steps: Step[];
}
type Rule = (r: Run) => Advice | null;

const CASES = 3; // a cause needs this many
const SHARE = 0.5; // and this share of the times it could have shown
const SLOWER = 0.75;

// --- small helpers ---
const barOf = (d: Due, song: Song): number => Math.floor(d.at / song.beats);
const failed = ({ mark }: Step): boolean =>
  ["wrong", "missed"].includes(mark.verdict) || ["early", "late"].includes(mark.timing ?? "");
// TRLC-LINKS: REQ-SND-906
function median(v: number[]): number {
  return v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
}
const offs = (steps: Step[]): number[] => steps.flatMap(({ mark }) => (mark.off === null ? [] : [mark.off]));
/** Two bars around the first place where it went wrong, slower than now. */
// TRLC-LINKS: REQ-SND-906
function around(r: Run, bad: Step[], slower = SLOWER): Exercise {
  const bar = Math.max(0, barOf(bad[0].due, r.song) - 1);
  return { from: bar, to: Math.min(r.song.bars, bar + 2), tempo: Math.max(40, Math.round((r.tempo * slower) / 5) * 5) };
}
/** The group with the most errors, when it has enough of them. */
// TRLC-LINKS: REQ-SND-906
function worst<S extends Step>(steps: S[], keyOf: (s: S) => string | null, bad: (s: S) => boolean = failed) {
  const groups = grouped(
    steps.filter((s) => s.mark.verdict !== "unsure"),
    keyOf,
  );
  groups.delete(null);
  const rated = [...groups].map(([key, all]) => ({ key: key!, all, bad: all.filter(bad) }));
  const enough = rated.filter((g) => g.bad.length >= CASES && g.bad.length >= SHARE * g.all.length);
  return enough.sort((a, b) => b.bad.length - a.bad.length)[0] ?? null;
}
// TRLC-LINKS: REQ-SND-906
export function chordOf(d: Due): string | null {
  const name = d.notes.length > 2 ? nameOfNotes(d.notes.map((n) => n.pitch)) : null;
  return name && textOf(name);
}

// --- the rules ---
const late = ({ mark }: Step): boolean => mark.timing === "late";
/** Are the other notes on time as a rule? Else being late has nothing to do with this place. */
// TRLC-LINKS: REQ-SND-925
function onlyThere(r: Run, there: Step[]): boolean {
  const places = new Set(there.map((s) => s.mark.index));
  const others = r.steps.filter((s) => s.mark.timing && !places.has(s.mark.index));
  return others.filter(late).length <= SHARE * others.length;
}
/** The right chord, but late, after one change and not elsewhere. */
const slowChange: Rule = (r) => {
  const change = ({ due, previous }: Step) => {
    const [a, b] = [previous && chordOf(previous), chordOf(due)];
    return a && b && a !== b ? `${a} to ${b}` : null;
  };
  const found = worst(r.steps, change, (s) => late(s) && s.mark.verdict === "right");
  if (!found || !onlyThere(r, found.all)) return null;
  return {
    cause: "change",
    title: `The change from ${found.key} comes late`,
    why: `${found.bad.length} of ${found.all.length} times, by about ${median(offs(found.bad))} ms. The chords themselves are right.`,
    what: `Play only this change, slowly. Lift all fingers together and look at the next shape before you move.`,
    exercise: around(r, found.bad),
  };
};
interface Struck extends Step {
  note: Note;
  chord: string | null;
}
/** One string of one chord keeps silent. */
const silentString: Rule = (r) => {
  // (of a chord that was not struck nothing is said about its strings)
  const struck = r.steps.filter((s) => s.mark.verdict !== "missed");
  const cases: Struck[] = struck.flatMap((s) =>
    s.due.notes.length > 2 ? s.due.notes.map((n) => ({ ...s, note: n, chord: chordOf(s.due) })) : [],
  );
  const missing = (s: Struck) => s.mark.wrong.includes(s.note.pitch);
  const found = worst(cases, stringName, missing);
  if (!found) return null;
  return {
    cause: "string",
    title: `The ${found.key} does not ring`,
    why: `${found.bad.length} of ${found.all.length} times.`,
    what: "Put the fingers down one by one and pick the strings singly. Often the finger beside it touches the string.",
    chord: { due: found.bad[0].due, string: found.bad[0].note.string! },
    exercise: around(r, found.bad),
  };
};
// TRLC-LINKS: REQ-SND-906
function stringName(s: Struck): string | null {
  return s.note.string === undefined || !s.chord ? null : `${STRINGS[s.note.string]} string in ${s.chord}`;
}
const JUMP = 5; // semitones or frets that one hand moves at once
/** Where the hand is: its lowest fret or key; nowhere for open strings, which need no finger. */
// TRLC-LINKS: REQ-SND-906
function handAt(d: Due): number | null {
  const places = d.notes.map((n) => n.fret ?? n.pitch).filter((place) => place > 0);
  return places.length ? Math.min(...places) : null;
}
// TRLC-LINKS: REQ-SND-906
function moved({ due, previous }: Step): number {
  const [from, to] = [previous && handAt(previous), handAt(due)];
  return from === null || to === null || due.notes.length > 2 ? 0 : Math.abs(to - from);
}
/** Late where the hand has to move far. */
const lateJump: Rule = (r) => {
  const found = worst(r.steps, (s) => (moved(s) >= JUMP ? "jump" : null), late);
  if (!found || !onlyThere(r, found.all)) return null;
  return {
    cause: "jump",
    title: "You are late where the hand moves",
    why: `${found.bad.length} of ${found.all.length} jumps came about ${median(offs(found.bad))} ms late; the notes between them did not.`,
    what: "Leave the note before the jump a little early and look at the place where the hand has to land.",
    exercise: around(r, found.bad),
  };
};
/** One finger of one hand on the keyboard. */
const weakFinger: Rule = (r) => {
  const one = (d: Due) => (d.notes.length === 1 && d.notes[0].finger ? d.notes[0] : null);
  const found = worst(r.steps, ({ due }) => {
    const n = one(due);
    return n && `${n.hand === "L" ? "left" : "right"} hand, finger ${n.finger}`;
  });
  if (!found) return null;
  return {
    cause: "finger",
    title: `One finger is behind: ${found.key}`,
    why: `${found.bad.length} of its ${found.all.length} notes were wrong or off the beat.`,
    what: "Play the bars below slowly and evenly, with the same strength on every finger.",
    exercise: around(r, found.bad),
  };
};
const AHEAD = {
  cause: "rushing",
  title: "You are ahead of the beat",
  what: "Play with the drums a little louder and wait for each beat.",
} as const;
const BEHIND = {
  cause: "dragging",
  title: "You are behind the beat",
  what: "Take it slower until the notes fall on the beat by themselves.",
} as const;
const FEW = 8; // notes that say nothing about a run
/** How far off most of the notes are, all to the same side; 0 when they are not. */
// TRLC-LINKS: REQ-SND-906
function steadyOff(all: number[]): number {
  const by = median(all);
  const limit = TOLERANCE.normal * 0.6;
  const same = all.filter((o) => o * Math.sign(by) > limit / 2);
  const steady = Math.abs(by) >= limit && same.length >= 0.7 * all.length;
  return steady && all.length >= FEW ? by : 0;
}
/** The whole run is ahead of the beat, or behind it. */
const drift: Rule = (r) => {
  const by = steadyOff(offs(r.steps));
  if (!by) return null;
  return {
    ...(by < 0 ? AHEAD : BEHIND),
    why: `Most notes came about ${Math.abs(by)} ms ${by < 0 ? "early" : "late"}, all through the song.`,
    exercise: { from: 0, to: Math.min(4, r.song.bars), tempo: Math.max(40, Math.round((r.tempo * 0.9) / 5) * 5) },
  };
};
/** No cause that repeats: the bar with the most errors. */
const weakBar: Rule = (r) => {
  const bad = r.steps.filter(failed);
  if (!bad.length) return null;
  const [bar, inside] = [...grouped(bad, (s) => barOf(s.due, r.song))].sort((a, b) => b[1].length - a[1].length)[0];
  const rest = r.steps.length - inside.length;
  const mostly = bad.length - inside.length < SHARE * rest;
  return {
    cause: "bar",
    title: `Bar ${bar + 1} needs another look`,
    why: `${inside.length === 1 ? "One note" : `${inside.length} notes`} there did not go right${mostly ? "; most of the rest was right" : ", more than in any other bar"}.`,
    what: "Play it slowly with the bar before it, until it goes well three times.",
    exercise: around(r, inside),
  };
};
const RULES = [slowChange, silentString, lateJump, weakFinger, drift, weakBar];

const GOOD = 90; // points
const FASTER = 10; // percent of the song's tempo
/** One proposal after a run, always. */
// TRLC-LINKS: REQ-SND-906
export function coach({ song, part, marks, tempo, bars }: Performance): Advice {
  const steps = marks.map((mark) => ({
    ...{ mark, due: part.dues[mark.index] },
    previous: part.dues[mark.index - 1] ?? null,
  }));
  const run = { song, part, steps, tempo, bars };
  const found = RULES.map((rule) => rule(run)).find((a) => a !== null);
  return found ?? clean(run);
}
// TRLC-LINKS: REQ-SND-906, REQ-SND-925
function clean({ song, steps, tempo, bars }: Run): Advice {
  const points = score(steps.map((s) => s.mark)).points;
  const next = Math.min(100, tempo + FASTER);
  const whole = { from: 0, to: song.bars, tempo: next };
  if (points === null)
    return {
      cause: "clean",
      title: "Too little could be told from this run",
      why: "Most of the signal was too weak or too noisy to mark. That is not your fault.",
      what: "Check the input and the tuning, then play again.",
      exercise: { ...whole, tempo },
    };
  const all = bars.from === 0 && bars.to === song.bars;
  if (tempo >= 100 && !all)
    return {
      cause: "clean",
      title: "These bars are right, at full tempo",
      why: "Nothing went wrong that could be told.",
      what: "Now play the whole song.",
      exercise: whole,
    };
  return {
    cause: "clean",
    title: tempo < 100 ? `Good. Now at ${next}%` : "That is the song, at full tempo",
    why: "Nothing went wrong that could be told.",
    what:
      tempo < 100
        ? "Play the whole song a little faster."
        : "Come back to it in a few days, or take the fuller version.",
    exercise: whole,
  };
}

const HAND: Partial<Record<PatternAdvice["cause"], string>> = {
  missing: "Let the hand go on like a pendulum: it passes there anyway, now it touches the strings.",
  "not damped": "Lay the fretting hand flat on the strings, without pressing, just before that stroke.",
  damped: "Press the shape again before that stroke, so that the strings ring.",
  extra: "The hand still moves there, but a little away from the strings.",
  silent: "Go on when something goes wrong, and come in again on the next 1.",
  "too few": "Play four bars or more with the pattern.",
};
/** What the pattern needs, slower; null when nothing is wrong with it. */
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
export function handAdvice(a: PatternAdvice, bars: { from: number; to: number }, tempo: number): Advice | null {
  const what = HAND[a.cause];
  if (!what) return null;
  const slower = Math.max(40, Math.round((tempo * 0.9) / 5) * 5);
  const exercise = { ...bars, tempo: a.cause === "too few" ? tempo : slower };
  return { cause: "hand", title: a.title, why: a.why, what, exercise };
}
const REPEATED = 4; // bars
/** As many bars as a pattern needs to come round often enough, from the same place where the song has them. */
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
export function repeated({ from, to }: { from: number; to: number }, all: number): { from: number; to: number } {
  const start = Math.max(0, Math.min(from, all - REPEATED));
  return { from: start, to: Math.max(to, Math.min(all, start + REPEATED)) };
}
/** A run without a fault, of a pattern of which every stroke came. */
// TRLC-LINKS: REQ-SND-906, REQ-SND-917
export function praised(a: Advice, hand: PatternAdvice): Advice {
  const plain = a.cause === "clean" && hand.cause === "clean";
  return plain ? { ...a, title: hand.title, why: hand.why } : a;
}
/** The tempo of the next round of an exercise: up after two good rounds, down after two bad ones. */
// TRLC-LINKS: REQ-SND-907
export function nextTempo(points: readonly number[], tempo: number): number {
  const last = points.slice(-2);
  if (last.length < 2) return tempo;
  if (last.every((p) => p >= GOOD)) return Math.min(100, tempo + 5);
  return last.every((p) => p < 60) ? Math.max(40, tempo - 10) : tempo;
}
