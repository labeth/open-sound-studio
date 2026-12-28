// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The name of a chord from its notes: for songs that bring no names, and for what the player tries out.

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
/** Intervals above the root, the plainest first: of two names that fit equally the earlier one wins. */
export const CHORDS: [name: string, steps: number[]][] = [
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["5", [0, 7]],
  ["7", [0, 4, 7, 10]],
  ["m7", [0, 3, 7, 10]],
  ["maj7", [0, 4, 7, 11]],
  ["sus4", [0, 5, 7]],
  ["sus2", [0, 2, 7]],
  ["6", [0, 4, 7, 9]],
  ["m6", [0, 3, 7, 9]],
  ["dim", [0, 3, 6]],
  ["m7♭5", [0, 3, 6, 10]],
  ["dim7", [0, 3, 6, 9]],
  ["aug", [0, 4, 8]],
  ["7sus4", [0, 5, 7, 10]],
  ["add9", [0, 2, 4, 7]],
  ["9", [0, 2, 4, 7, 10]],
];
export interface ChordName {
  /** Pitch class of the root, 0 for C. */
  root: number;
  kind: string;
  /** Pitch class of the lowest note. */
  bass: number;
}
// TRLC-LINKS: REQ-SND-913
export function textOf({ root, kind, bass }: ChordName): string {
  return `${NAMES[root]}${kind}${bass === root ? "" : `/${NAMES[bass]}`}`;
}
// TRLC-LINKS: REQ-SND-913
export function noteName(note: number): string {
  return NAMES[note % 12];
}

const MISSING = 0.9; // against a sounding note that the name does not explain
const FIFTH = 0.25; // a missing fifth is common and says little
const BASS = 0.35;
const ORDER = 0.01;
// TRLC-LINKS: REQ-SND-913
function fit(weights: readonly number[], { root, bass }: ChordName, steps: number[]): number {
  const inside = new Set(steps.map((s) => (root + s) % 12));
  const extra = weights.reduce((sum, w, pc) => (inside.has(pc) ? sum : sum + w), 0);
  const lacking = steps.reduce((sum, s) => {
    const gone = 1 - Math.min(1, weights[(root + s) % 12]);
    return sum + gone * (s === 7 && steps.length > 2 ? FIFTH : MISSING);
  }, 0);
  return -extra - lacking + (bass === root ? BASS : 0);
}
/** `weights`: how surely each of the twelve pitch classes sounds, 0 to 1. Null without two notes. */
// TRLC-LINKS: REQ-SND-913
export function nameOf(weights: readonly number[], bass: number): ChordName | null {
  if (weights.filter((w) => w > 0.5).length < 2) return null;
  const all = CHORDS.flatMap(([kind, steps], order) =>
    NAMES.map((_, root) => {
      const name = { root, kind, bass };
      return { name, fit: fit(weights, name, steps) - ORDER * order };
    }),
  );
  const best = all.reduce((a, b) => (b.fit > a.fit ? b : a));
  return best.fit < -1 ? null : best.name;
}
// TRLC-LINKS: REQ-SND-913
export function nameOfNotes(notes: readonly number[]): ChordName | null {
  const weights = new Array<number>(12).fill(0);
  for (const n of notes) weights[n % 12] = 1;
  return notes.length ? nameOf(weights, Math.min(...notes) % 12) : null;
}
