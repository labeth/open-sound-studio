// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What a change costs on the unit, before it is taken. Measured with "Check the size": each part alone in a
// sound of one filter, and the tones in the beginning for the keys, there divided by its six keys.
import { LIMITS } from "../lib/limits.ts";
import type { Measured } from "../lib/ohx.ts";
import { estimate, type Room } from "../lib/partsizes.ts";
import { sizeOf } from "../state/partsizes.ts";
import type { PIECES } from "./pieces.ts";

/** Percent of what one of the two DSPs has for sounds. */
export const COSTS: Record<keyof typeof PIECES, number> = {
  closeDoor: 0.11,
  lessBite: 0.11,
  sparkle: 0.37,
  thin: 0.11,
  warmth: 2.3,
  fuzz: 0.02,
  body: 0.36,
  bass: 2.5,
  double: 0.18,
  echo: 0.77,
  slap: 0.98,
  farEcho: 1.1,
  room: 8.3,
  hall: 8.2,
  tremble: 1.7,
  wah: 9.2,
  sweep: 5.6,
  shimmer: 2.3,
  swell: 0.17,
  evenOut: 5.6,
  below: 5.1,
  fifth: 5.1,
  toneBelow: 2.4,
  toneBeside: 0.16,
  toneFifth: 0.15,
  quieter: 0.01,
  louder: 0.01,
};
/** The same of the parts of the two beginnings, by their names there. */
export const START_COSTS: Partial<Record<string, number>> = {
  cut_the_rumble: 0.046,
  make_it_rough: 2.4,
  soften_the_edge: 0.26,
  loudness: 0.0067,
  make_the_tone: 0.18,
  warm_it_up: 0.26,
  follow_the_key: 0.35,
};
export interface Cost {
  percent: number;
  /** It is worked out anew for each key that sounds. */
  each: boolean;
}
const LITTLE = 0.5; // percent: nobody has to think of it
const shown = (percent: number) => (percent < 5 ? Number(percent.toFixed(1)) : Math.round(percent));
/** In a sentence; `voices`: how many keys can sound at once. */
// TRLC-LINKS: REQ-SND-960
export function costText(cost: Cost | undefined, voices: number): string {
  if (!cost) return "Costs the unit nothing more.";
  const keys = cost.each ? Math.max(1, voices) : 1;
  const all = cost.percent * keys;
  if (all < LITTLE) return "Costs the unit almost nothing.";
  const sum = `${shown(all)}% of one of the unit's two processors`;
  // (in a voice some of it costs less than alone: 9 in place of 14 for "Press it softly")
  if (keys > 1) return `Takes up to ${sum}: ${shown(cost.percent)}% for each of ${keys} keys at once.`;
  return `Takes about ${sum}.`;
}
/** What a part of the shelf costs; for one that nobody has measured no figure is guessed. */
// TRLC-LINKS: REQ-SND-960, REQ-SND-993
export function shelfCost(id: string): string {
  return sizeCost(sizeOf(id));
}
// TRLC-LINKS: REQ-SND-960, REQ-SND-993
export function sizeCost(size: Measured | null): string {
  if (!size) return "What it costs the unit is not measured yet: “Check the size” tells it for your whole sound.";
  const { room } = estimate({ sound: undefined, parts: [{ size, voices: 1 }] });
  return `${costText({ percent: (100 * size.cycles) / LIMITS.most, each: false }, 1)}${TOO_BIG[room]}`;
}
const TOO_BIG: Record<Room, string> = {
  fits: "",
  large: " That is a large sound: it needs one of the two processors for itself.",
  "too much": " That is too much for the unit.",
};
