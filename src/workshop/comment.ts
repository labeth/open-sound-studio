// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The comment above a definition: what its author says of it, and what the picture calls it. A comment that
// begins with words in quotes and a colon, as in  // "First valve": warms the tone.  gives the part that name.
import type { Definition } from "./tree.ts";

/** The lines of comment that stand directly above a place. */
// TRLC-LINKS: REQ-SND-968
export function commentAbove(text: string, at: number): string {
  const lines = text.slice(0, at).trimEnd().split("\n");
  const first = lines.findLastIndex((l) => !/^\s*\/\//.test(l)) + 1;
  const said = lines.slice(first).map((l) => l.replace(/^\s*\/\/\s*/, ""));
  return said.filter((l) => !/^-|-{3}/.test(l)).join(" ");
}
/** The name, and for a number that was a knob in another sound its range: `"Drive", 0 to 10: how much it bends`. */
const HEADED = /^"([^"]+)"(?:, (-?[\d.]+) to (-?[\d.]+)([^:]*))?: *(.*)$/s;
const WHOLE = " in whole steps";
/** What stands above a number that was a knob: what it is called, and where it can go. */
export interface Headed {
  name: string;
  lo: number;
  hi: number;
  unit: string;
  whole: boolean;
  /** What is heard at its ends, when it is said. */
  low: string;
  high: string;
  /** Otherwise what it is for, and the words for its steps. */
  about?: string;
  steps?: string[];
}
const STEPS = " Its steps: ";
/** What is said of a slider of which nobody has said what it is for. */
export const UNSAID = { knob: "a knob of the sound that this is from", slider: "a slider of a part in it" };
/** What a slider is for and what its steps are called, as one sentence each. */
// TRLC-LINKS: REQ-SND-983, REQ-SND-963
export function aboutSaid({ about, steps }: Pick<Headed, "about" | "steps">, unsaid: string): string {
  return `${about || unsaid}.${steps ? `${STEPS}${steps.join(", ")}.` : ""}`;
}
// TRLC-LINKS: REQ-SND-983, REQ-SND-963
function aboutRead(says: string): Pick<Headed, "about" | "steps"> {
  const [first, steps] = says.split(STEPS).map((x) => x.replace(/\.$/, ""));
  const about = Object.values(UNSAID).includes(first) ? undefined : first.charAt(0).toUpperCase() + first.slice(1);
  return { about, steps: steps?.split(", ") };
}
const ENDS = /^(.+) at the low end, (.+) at the high end\.$/;
// TRLC-LINKS: REQ-SND-983
export function rangeSaid(text: string, d: Definition): Headed | null {
  const [, name, lo, hi, more = "", says = ""] = HEADED.exec(commentAbove(text, d.from)) ?? [];
  if (lo === undefined) return null;
  const whole = more.endsWith(WHOLE);
  const [, low = "", high = ""] = ENDS.exec(says) ?? [];
  const told = low ? {} : aboutRead(says);
  return { name, lo: Number(lo), hi: Number(hi), unit: more.replace(WHOLE, "").trim(), whole, low, high, ...told };
}
/** What the author says of a definition, without the name that stands before it. */
// TRLC-LINKS: REQ-SND-968
export function saidOf(text: string, d: Definition): string {
  const all = commentAbove(text, d.from);
  const said = HEADED.exec(all)?.[5] ?? all;
  return said.charAt(0).toUpperCase() + said.slice(1);
}
/** `echo_mix` as a person reads it. */
// TRLC-LINKS: REQ-SND-966
export function readable(name: string): string {
  const said = name.replace(/#.*/, "").replace(/_/g, " ").trim();
  return said.charAt(0).toUpperCase() + said.slice(1);
}
/** What a definition is called: as its author says, or as it is named in the code. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-968
export function titleOf(name: string, { text, definitions }: { text: string; definitions: Definition[] }): string {
  const d = definitions.find((x) => x.name === name);
  return (d && HEADED.exec(commentAbove(text, d.from))?.[1]) ?? readable(name);
}
