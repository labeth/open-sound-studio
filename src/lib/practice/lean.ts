// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The warm-up: the player strums a chord slowly, first some times down and then as often up, and the program learns this
// guitar and this hand. The player was asked for each way, so it is known: no recording has that.
import type { Strum } from "./strum.ts";

export interface Learned {
  /** What this guitar adds to every strum (wayOf in strummark.ts); null when its ways cannot be told apart. */
  lean: number | null;
}
const LARGEST = 3; // a single strum counts no more than this
const APART = 2; // between the mean of the downs and that of the ups
const STRAY = 1; // strum may lie on the side of the others; when more do, the two overlap
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** The first half goes down, the second one up. */
// TRLC-LINKS: REQ-SND-921
export function learnedFrom(strums: readonly Pick<Strum, "way">[]): Learned {
  const ways = strums.map(({ way }) => Math.max(-LARGEST, Math.min(LARGEST, way)));
  const half = ways.length >> 1;
  const [downs, ups] = [ways.slice(0, half), ways.slice(half)];
  const [down, up] = [mean(downs), mean(ups)];
  const middle = (down + up) / 2;
  const stray = downs.filter((w) => w <= middle).length + ups.filter((w) => w >= middle).length;
  return { lean: down - up >= APART && stray <= STRAY ? middle : null };
}
