// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The figures that the learned ways of ways.py get for one note.
import { covered, hertz, LOOK, levelOf, PARTIALS, type Piece, partial } from "../src/lib/practice/evidence.ts";
import { partialAt } from "../src/lib/practice/spectrum.ts";

const RIVALS = [0, -1, 1];
/** Partials between those of the note, which a string an octave, a twelfth or two octaves lower would have. */
const BETWEEN = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 3 / 2, 5 / 2, 7 / 2];
const STEPS = Array.from({ length: PARTIALS }, (_, i) => i + 1);

/** `others` are the notes that should sound with it. */
// TRLC-LINKS: REQ-SND-912
export function figures(p: Piece, note: number, others: readonly number[]): number[] {
  const seen = (f: number) => levelOf(partialAt(p.now, f), p.top);
  const rivals = RIVALS.flatMap((off) =>
    STEPS.flatMap((k) => {
      const f = partial(note + off, k);
      return [seen(f), levelOf(partialAt(p.then, f), p.top), covered(f, others)];
    }),
  );
  const between = BETWEEN.flatMap((k) => [seen(hertz(note) * k), covered(hertz(note) * k, others)]);
  const all = [(note - 60) / 24, others.length / 6, p.length / LOOK];
  return [...rivals, ...between, ...all];
}
export const FIGURES = RIVALS.length * PARTIALS * 3 + BETWEEN.length * 2 + 3;
