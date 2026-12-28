// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// When a piece comes back, and what to do today: something to warm up, what is due, and something new.

/** What is kept of a piece that was played to its end. Days are counted from 1970. */
export interface Kept {
  day: number;
  /** Which of the pauses in AGAIN comes next. */
  step: number;
  /** Points of the last time, and the most so far. */
  points: number;
  best: number;
}
/** Days until a piece comes back, longer each time that it goes well. */
export const AGAIN = [1, 3, 7, 16, 35];
const WELL = 70; // points

// TRLC-LINKS: REQ-SND-653
export function dueOn(k: Kept): number {
  return k.day + AGAIN[k.step];
}
/** The pause grows when the piece came back and went well, and is short again when it did not go well. */
// TRLC-LINKS: REQ-SND-653
function stepAfter(k: Kept, points: number, day: number): number {
  if (points < WELL) return 0;
  return day < dueOn(k) ? k.step : Math.min(k.step + 1, AGAIN.length - 1);
}
// TRLC-LINKS: REQ-SND-653
export function keptAfter(k: Kept | undefined, points: number, day: number): Kept {
  if (!k) return { day, step: 0, points, best: points };
  return { day, step: stepAfter(k, points, day), points, best: Math.max(k.best, points) };
}

/** A piece that can be chosen. */
export interface Piece {
  key: string;
  /** Good to begin with: an exercise. */
  warms: boolean;
  level: number;
  kept?: Kept;
}
export interface Task {
  key: string;
  why: string;
  minutes: number;
}
const MOST_DUE = 2;
// TRLC-LINKS: REQ-SND-653
export function sinceText(days: number): string {
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}
const lastDay = (p: Piece): number => p.kept?.day ?? 0;
/** Not more than about twelve minutes; what was played today already is not asked for again. */
// TRLC-LINKS: REQ-SND-653
export function planOf(pieces: readonly Piece[], day: number): Task[] {
  const open = pieces.filter((p) => p.kept?.day !== day);
  const warm = open.filter((p) => p.warms).sort((a, b) => lastDay(a) - lastDay(b))[0];
  const rest = open.filter((p) => p !== warm);
  const due = rest.filter((p) => p.kept && dueOn(p.kept) <= day).sort((a, b) => dueOn(a.kept!) - dueOn(b.kept!));
  const fresh = rest.filter((p) => !p.kept && !p.warms).sort((a, b) => a.level - b.level)[0];
  return [
    ...(warm ? [{ key: warm.key, why: "To warm up", minutes: 3 }] : []),
    ...due.slice(0, MOST_DUE).map((p) => ({
      ...{ key: p.key, minutes: 4 },
      why: `Last played ${sinceText(day - p.kept!.day)}, ${p.kept!.points} points`,
    })),
    ...(fresh ? [{ key: fresh.key, why: "New for you", minutes: 4 }] : []),
  ];
}
