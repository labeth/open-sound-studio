// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Which chord is this? Without a song: how strongly each of the twelve notes sounds in any octave, against what
// each chord would give with its overtones.
import { CHORDS, type ChordName } from "./chords.ts";
import { hertz, type Piece } from "./evidence.ts";
import { BIN } from "./spectrum.ts";

const LOWEST = hertz(39);
const HIGHEST = hertz(88);
const RANGE = 1 / 50; // of the largest partial: what is smaller does not count
const OVERTONES = [0, 12, 19, 24, 28, 31]; // semitones above a note
const FADE = 0.6; // from one overtone to the next
const PLAIN = 0.006; // that a simpler name is ahead of the next one
const ROOT_BELOW = 0.1; // that a name has ahead when its root is the lowest note
const ALIKE = 0.75; // below this it is no chord that has a name
const TOLD = 0.35; // of a semitone: how far a partial may be from its note

interface Peak {
  /** In semitones, as MIDI counts them. */
  note: number;
  size: number;
}
// TRLC-LINKS: REQ-SND-914
function peaks({ now, top }: Piece): Peak[] {
  const found: Peak[] = [];
  for (let i = Math.ceil(LOWEST / BIN); i < HIGHEST / BIN; i++) {
    if (now[i] < top * RANGE || now[i] < now[i - 1] || now[i] <= now[i + 1]) continue;
    // The top of a parabola through three bins lies between them.
    const [a, b, c] = [now[i - 1], now[i], now[i + 1]];
    const at = i + (a - c) / (2 * (a - 2 * b + c));
    found.push({ note: 69 + 12 * Math.log2((at * BIN) / 440), size: Math.sqrt(b / top) });
  }
  return found.filter((p) => Math.abs(p.note - Math.round(p.note)) < TOLD);
}
/** How strongly each of the twelve notes sounds, C first. */
// TRLC-LINKS: REQ-SND-914
function twelve(all: Peak[]): number[] {
  const sums = new Array<number>(12).fill(0);
  for (const p of all) sums[Math.round(p.note) % 12] += p.size;
  return sums;
}
// TRLC-LINKS: REQ-SND-914
function expected(root: number, steps: readonly number[]): number[] {
  return twelve(steps.flatMap((s) => OVERTONES.map((o, i) => ({ note: root + s + o, size: FADE ** i }))));
}
// TRLC-LINKS: REQ-SND-914
function likeness(a: readonly number[], b: readonly number[]): number {
  const dot = (x: readonly number[], y: readonly number[]) => x.reduce((sum, v, i) => sum + v * y[i], 0);
  return dot(a, b) / (Math.sqrt(dot(a, a) * dot(b, b)) || 1);
}
/** The name of the chord that sounds; null when it is one note, or nothing that has a name. */
// TRLC-LINKS: REQ-SND-914
export function chordHeard(p: Piece): ChordName | null {
  const all = peaks(p);
  if (!all.length) return null;
  const heard = twelve(all);
  const bass = Math.round(all.find((x) => x.size > 0.5)?.note ?? all[0].note) % 12;
  const names = CHORDS.flatMap(([kind, steps], order) =>
    Array.from({ length: 12 }, (_, root) => {
      const like = likeness(heard, expected(root, steps)) - PLAIN * order + (root === bass ? ROOT_BELOW : 0);
      return { name: { root, kind, bass }, like };
    }),
  );
  const alone = Math.max(...Array.from({ length: 12 }, (_, root) => likeness(heard, expected(root, [0]))));
  const best = names.reduce((a, b) => (b.like > a.like ? b : a));
  return best.like < Math.max(ALIKE, alone) ? null : best.name;
}
