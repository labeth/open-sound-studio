// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What still finds room beside the sounds of a preset, or beside one sound that takes a DSP or the whole unit.
import { fit, type Need, NO_ITEMS } from "./fit.ts";
import { LIMITS, type Limits, type Tool } from "./limits.ts";

export interface Beside {
  /** What the unit runs only while the player uses it, by whether it works beside the sounds. */
  tools: Tool[];
  without: Tool[];
  /** The largest effect that fits behind the sounds, in whole percent of what a DSP has for sounds. */
  effect: number;
}
const NO_MEMORY = { code: 0, state: 0, data: 0 };
/** An effect of this size, with a stereo way in and out. */
// TRLC-LINKS: REQ-SND-998
function effectOf(percent: number, l: Limits): Need {
  const cycles = (percent / 100) * l.most;
  const some = { memory: NO_MEMORY, items: NO_ITEMS, single: false };
  return { key: "beside", module: "beside", cycles, size: "normal", io: [2, 2], ...some };
}
/** The tools that do not work without room. The tuner always does: it mutes the unit, and the sounds make way for it. */
// TRLC-LINKS: REQ-SND-998
export function lacking(without: Tool[]): Tool[] {
  return without.filter((t) => t !== "tuner");
}
/** The chains of the three parts; the effect goes to the end of the first one that has a sound. */
// TRLC-LINKS: REQ-SND-998
export function beside(chains: Need[][], l: Limits = LIMITS): Beside {
  const at = Math.max(
    0,
    chains.findIndex((c) => c.length > 0),
  );
  const fits = (percent: number) =>
    fit(
      chains.map((c, i) => (i === at ? [...c, effectOf(percent, l)] : c)),
      l,
    ).ok;
  let [effect, over] = [0, 101];
  while (over - effect > 1) {
    const half = Math.floor((effect + over) / 2);
    if (fits(half)) effect = half;
    else over = half;
  }
  const without = lacking(fit(chains, l).without);
  return { tools: l.tools.map((t) => t.name).filter((t) => !without.includes(t)), without, effect };
}
/** A smaller effect than this is hardly there: the share that the library keeps free for one more. */
const SMALL = 5;
/** Whether the player should know what is left before adding something: a sound has a DSP to itself, or little is left. */
// TRLC-LINKS: REQ-SND-998
export function isFull(chains: Need[][], b: Beside): boolean {
  return chains.flat().some((n) => n.size !== "normal") || b.without.length > 0 || b.effect < SMALL;
}
// TRLC-LINKS: REQ-SND-998
function listed(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
/** How full a preset is that leaves this much: while half a DSP is free, only one of the two is taken. */
// TRLC-LINKS: REQ-SND-998
export function fullTitle({ effect }: Beside): string {
  return effect < 50 ? "This preset fills most of the unit" : "This preset fills one of the two DSPs";
}
/** Whole sentences for the player. */
// TRLC-LINKS: REQ-SND-998
export function besideText({ tools, without, effect }: Beside): string {
  const room = tools.map((t) => `the ${t}`);
  if (effect) room.push(`effects that take up to ${effect}% of a DSP`);
  const no = without.map((t) => `the ${t}`);
  const lacks = no.length ? ` There is no room for ${listed(no)}.` : "";
  return `Beside it there is room for ${listed(room)}.${lacks}`;
}
