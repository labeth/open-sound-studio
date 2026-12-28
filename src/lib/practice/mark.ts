// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The marks of a run, and the score that they make.
import type { Verdict } from "./check.ts";
import type { StepMark } from "./rounds.ts";
import type { Due } from "./song.ts";

export type Timing = "early" | "on time" | "late";
export interface Mark {
  /** Number of the note or chord in the part. */
  index: number;
  verdict: Verdict | "missed";
  /** Milliseconds after the beat (before it: negative); null when nothing was heard. */
  off: number | null;
  timing: Timing | null;
  /** The notes of it that were not there, and those that could not be told. */
  wrong: number[];
  unsure: number[];
  /** Some of the sound did not arrive here, so nothing can be said of it. */
  lost?: true;
  /** With a pattern: what the hand did. It does not count in the score: one stroke alone is often in doubt. */
  stroke?: StepMark;
}
export type Strictness = "relaxed" | "normal" | "strict";
/** Milliseconds from the beat that still count as on time. */
export const TOLERANCE: Record<Strictness, number> = { relaxed: 100, normal: 60, strict: 35 };

// TRLC-LINKS: REQ-SND-904
export function timingOf(off: number, strictness: Strictness): Timing {
  const free = TOLERANCE[strictness];
  if (Math.abs(off) <= free) return "on time";
  return off < 0 ? "early" : "late";
}

export interface Score {
  /** 0 to 100; null when too little could be told. */
  points: number | null;
  right: number;
  early: number;
  late: number;
  wrong: number;
  missed: number;
  unsure: number;
}
const ENOUGH = 1 / 3; // of the marks have to be sure for points: fewer say nothing about the run
const OFF_BEAT = 0.5; // of a point for the right notes at the wrong time
/** One point for each note or chord, half of it off the beat. What could not be told does not count at all. */
// TRLC-LINKS: REQ-SND-904, REQ-SND-924
export function score(marks: readonly Mark[]): Score {
  const count = (f: (m: Mark) => boolean) => marks.filter(f).length;
  const right = count((m) => m.verdict === "right" && m.timing === "on time");
  const early = count((m) => m.verdict === "right" && m.timing === "early");
  const late = count((m) => m.verdict === "right" && m.timing === "late");
  const unsure = count((m) => m.verdict === "unsure");
  const sure = marks.length - unsure;
  return {
    points:
      sure && sure >= ENOUGH * marks.length ? Math.round((100 * (right + OFF_BEAT * (early + late))) / sure) : null,
    ...{ right, early, late, unsure },
    wrong: count((m) => m.verdict === "wrong"),
    missed: count((m) => m.verdict === "missed"),
  };
}

/** A key that was pressed. */
export interface Pressed {
  /** Seconds from the start of the song. */
  at: number;
  pitch: number;
}
export interface KeysResult {
  marks: Mark[];
  /** Keys that nobody asked for. */
  extra: Pressed[];
}
interface Pair {
  due: number;
  note: number;
  key: number;
  off: number;
}
const REACH = 0.3; // seconds on each side of a beat within which a key belongs to it

/** What was due and what was pressed; `beat` in seconds. */
export interface KeysRun {
  dues: readonly Due[];
  keys: readonly Pressed[];
  beat: number;
}
/** Every key that could be a due note, the nearest in time first; each key and each note is used once. */
// TRLC-LINKS: REQ-SND-905
function pairs({ dues, keys, beat }: KeysRun, same: boolean): Pair[] {
  const all = dues.flatMap((d, due) =>
    d.notes.flatMap((n, note) =>
      keys.flatMap((k, key) => {
        const off = k.at - d.at * beat;
        return Math.abs(off) <= REACH && (k.pitch === n.pitch) === same ? [{ due, note, key, off }] : [];
      }),
    ),
  );
  return all.sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
}
// TRLC-LINKS: REQ-SND-905
function taken(all: Pair[], usedNotes: Set<string>, usedKeys: Set<number>): Pair[] {
  return all.filter((p) => {
    const note = `${p.due} ${p.note}`;
    if (usedNotes.has(note) || usedKeys.has(p.key)) return false;
    usedNotes.add(note);
    usedKeys.add(p.key);
    return true;
  });
}
/** Marks what came from a MIDI keyboard. There is never a doubt. */
// TRLC-LINKS: REQ-SND-905
export function markKeys(run: KeysRun, strictness: Strictness): KeysResult {
  const { dues, keys } = run;
  const usedNotes = new Set<string>();
  const usedKeys = new Set<number>();
  const hits = taken(pairs(run, true), usedNotes, usedKeys);
  const slips = taken(pairs(run, false), usedNotes, usedKeys);
  const marks = dues.map((d, index): Mark => {
    const mine = hits.filter((h) => h.due === index);
    const wrong = d.notes.filter((_, note) => !mine.some((h) => h.note === note)).map((n) => n.pitch);
    const near = [...mine, ...slips.filter((s) => s.due === index)];
    if (!near.length) return { index, verdict: "missed", off: null, timing: null, wrong, unsure: [] };
    const off = Math.round(1000 * near.reduce((a, b) => (Math.abs(b.off) > Math.abs(a.off) ? b : a)).off);
    return {
      index,
      verdict: wrong.length ? "wrong" : "right",
      off,
      timing: timingOf(off, strictness),
      wrong,
      unsure: [],
    };
  });
  return { marks, extra: keys.filter((_, i) => !usedKeys.has(i)) };
}
