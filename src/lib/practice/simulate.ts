// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A player for the sketches, always the same: good on the whole, with the weaknesses that the coach should find.
import type { Mark } from "./mark.ts";
import { timingOf } from "./mark.ts";
import type { HeardStroke } from "./rounds.ts";
import type { Note, Part } from "./song.ts";

const HIGH_E = 5;
const WEAK_FINGER = 4;
const isC = (notes: Note[]): boolean => notes.length === 5 && notes[0].pitch === 48;
/** Some value from -1 to 1 that depends on the number only. */
const sway = (i: number): number => Math.sin(i * 12.9898 + 4.1);

// TRLC-LINKS: REQ-SND-908
export function simulated(part: Part, index: number): Mark {
  const { notes } = part.dues[index];
  const mark = (off: number, more: Partial<Mark> = {}): Mark => ({
    ...{ index, verdict: "right", off, timing: timingOf(off, "normal"), wrong: [], unsure: [] },
    ...more,
  });
  const calm = Math.round(sway(index) * 35);
  if (isC(notes) && index % 3 !== 1)
    return mark(calm + 20, { verdict: "wrong", wrong: notes.filter((n) => n.string === HIGH_E).map((n) => n.pitch) });
  if (notes.length === 1 && notes[0].finger === WEAK_FINGER) return mark(95 + calm);
  if (index % 17 === 9) return mark(calm, { verdict: "unsure", unsure: [notes[0].pitch] });
  if (index % 13 === 11) return mark(-85);
  return mark(calm);
}
const TIRED = 2.5; // beats into the bar: the up there is left out, but for every fourth bar
/** With a pattern the simulated hand forgets one stroke in most bars. */
// TRLC-LINKS: REQ-SND-908
export function simulatedStroke({ dues }: Part, index: number): HeardStroke | null {
  const { at, stroke } = dues[index];
  if (!stroke || (at % 4 === TIRED && Math.floor(at / 4) % 4 !== 3)) return null;
  const { way, muted, accent } = stroke;
  return { at, way: muted ? null : way, sure: way === "down" ? 4 : -4, muted, there: 5, level: accent ? -14 : -20 };
}
