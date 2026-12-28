// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Many wires between the same two parts are drawn as one thick one, until the player spreads them.
import { MANY, type Wire } from "./figure.ts";

export interface Cable {
  key: string;
  wires: Wire[];
}
// TRLC-LINKS: REQ-SND-966
function keyOf({ source, x, late }: Wire): string {
  return `${source ? `${source.from}-${source.to}` : "in"} ${Math.round(x)} ${late}`;
}
/** The wires that lie side by side out of one part, and all others. */
// TRLC-LINKS: REQ-SND-966
export function cablesIn(wires: Wire[]): { cables: Cable[]; single: Wire[] } {
  const by = new Map<string, Wire[]>();
  for (const w of wires) by.set(keyOf(w), [...(by.get(keyOf(w)) ?? []), w]);
  const cables = [...by].filter(([, l]) => l.length >= MANY);
  const bound = new Set(cables.flatMap(([, l]) => l));
  return { cables: cables.map(([key, l]) => ({ key, wires: l })), single: wires.filter((w) => !bound.has(w)) };
}
/** The wire in the middle, which stands for all. */
// TRLC-LINKS: REQ-SND-966
export function middleOf({ wires }: Cable): Wire {
  return wires[Math.floor(wires.length / 2)];
}
