// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Strumming patterns: which way the hand goes on each step of a bar, how it is counted, and any song with chords
// played with one.
import type { Due, Part } from "./song.ts";

export type Way = "down" | "up";
/** What the hand does at one moment. */
export interface Stroke {
  way: Way;
  /** The strings are damped: a click without a note. */
  muted: boolean;
  accent: boolean;
}
export interface PatternFile {
  id: string;
  name: string;
  /** Where it is common, and what is new in it. */
  about: string;
  level: number;
  /** Beats in a bar, and steps in a beat. */
  beats: number;
  steps: number;
  /** One letter for each step: D and U; d and u with the strings damped; - for none. */
  strokes: string;
  /** > under each step that is louder. */
  accents: string;
  /** Beats in a minute at which it is learned and played. */
  slow: number;
  tempo: number;
}
export interface Pattern extends Omit<PatternFile, "strokes" | "accents"> {
  /** One for each step of the bar. */
  strokes: (Stroke | null)[];
}
const KNOWN: Record<string, Pick<Stroke, "way" | "muted"> | null> = {
  D: { way: "down", muted: false },
  U: { way: "up", muted: false },
  d: { way: "down", muted: true },
  u: { way: "up", muted: true },
  "-": null,
};

// TRLC-LINKS: REQ-SND-915
export function readPattern(f: PatternFile): Pattern {
  const letters = [...f.strokes];
  if (letters.length !== f.beats * f.steps) throw new Error(`"${f.name}" does not have a letter for each step.`);
  const strokes = letters.map((c, i) => {
    const s = KNOWN[c];
    if (s === undefined) throw new Error(`"${f.name}" has a letter that is no stroke: ${c}.`);
    return s && { ...s, accent: f.accents[i] === ">" };
  });
  return { ...f, strokes };
}

const COUNTS: Record<number, string[]> = { 1: [""], 2: ["", "and"], 3: ["", "trip", "let"], 4: ["", "e", "and", "a"] };
/** What is said on a step: "1", "and". */
// TRLC-LINKS: REQ-SND-915
export function countOf({ steps }: Pick<Pattern, "steps">, step: number): string {
  return COUNTS[steps][step % steps] || String(Math.floor(step / steps) + 1);
}
/** A step in words: "3", or "the and of 3". */
// TRLC-LINKS: REQ-SND-915
export function placeOf(p: Pick<Pattern, "steps">, step: number): string {
  const beat = Math.floor(step / p.steps) + 1;
  return step % p.steps ? `the "${countOf(p, step)}" of ${beat}` : String(beat);
}

const CHORD = 3; // notes
/** The part with its chords strummed in the pattern. The beat of a bar and the pattern must have the same length. */
// TRLC-LINKS: REQ-SND-916
export function strummed(part: Part, p: Pattern, bars: number): Part {
  const shapes = part.dues.filter((d) => d.notes.length >= CHORD);
  const at = Array.from({ length: bars * p.strokes.length }, (_, i) => i / p.steps);
  const dues = at.flatMap((beat, i): Due[] => {
    const stroke = p.strokes[i % p.strokes.length];
    const shape = shapes.findLast((d) => d.at <= beat);
    return stroke && shape ? [{ at: beat, length: 1 / p.steps, notes: shape.notes, stroke }] : [];
  });
  const ends = bars * p.beats;
  return { ...part, dues: dues.map((d, i) => ({ ...d, length: (dues[i + 1]?.at ?? ends) - d.at })) };
}
/** Can the part be played so? It needs chords, and as many beats in a bar as the pattern. */
// TRLC-LINKS: REQ-SND-916
export function fits(part: Part, beats: number, p: Pattern): boolean {
  return p.beats === beats && part.instrument === "guitar" && part.dues.some((d) => d.notes.length >= CHORD);
}
