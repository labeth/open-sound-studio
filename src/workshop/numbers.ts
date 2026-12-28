// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The numbers of a part that can be turned: those that are written in it, and the knobs that it uses.

import { type Headed, rangeSaid } from "./comment.ts";
import type { Num } from "./edit.ts";
import { labelOf } from "./figure.ts";
import { bare, type Definition, everyPart, type Place, type Tree, within } from "./tree.ts";
import { type Take, takesIn } from "./words.ts";

export type Turned =
  /** A number in the text, in the definition `outer`. */
  | { t: "number"; x: Num; take: Take | null; of: string; outer: Definition; inSum?: boolean }
  /** A knob of the unit, by the name on it. */
  | { t: "knob"; label: string; take: Take | null; use?: Use };
type Control = Extract<Tree, { t: "control" }>;
/** Where a part names a knob, and the definition that the knob is in. */
export interface Use {
  at: Place;
  d: Definition;
  control: Control;
}
interface Search {
  text: string;
  all: Definition[];
  outer: Definition;
  /** What is turned lies in a loop, where it is met again and again. */
  looped?: boolean;
}
/** The control that a definition is, whatever is done with its value: `tone = hslider(…) : ba.db2linear`. */
// TRLC-LINKS: REQ-SND-955
export function knobIn(x: Tree): Control | null {
  const y = bare(x);
  if (y.t === "control") return y;
  if (y.t === "join" && y.op === ":") return knobIn(y.a);
  return y.t === "infix" ? knobIn(y.a) : null;
}
// TRLC-LINKS: REQ-SND-955
function knobNamed(at: Extract<Tree, { text: string }>, { all }: Search): Use | null {
  const d = all.find((z) => z.name === at.text && !z.params.length);
  const control = d && knobIn(d.body);
  return control ? { at, d, control } : null;
}
// TRLC-LINKS: REQ-SND-955
function turnedBy(x: Tree, { take, of }: { take: Take | null; of: string }, s: Search): Turned[] {
  const y = bare(x);
  if (y.t === "number") return [{ t: "number", x: y, take, of, outer: s.outer }];
  const knob = y.t === "name" ? knobNamed(y, s) : null;
  if (knob) return [{ t: "knob", label: labelOf(knob.control.label), take, use: knob }];
  // (the knob of a time stands in a sum that makes a count of samples of it)
  const counts = y.t === "call" && s.text.slice(y.f.from, y.f.to) === "int";
  return turnedIn(y, s).map((n) => (counts ? { ...n, take } : n));
}
// TRLC-LINKS: REQ-SND-955
function ofCall(x: Extract<Tree, { t: "call" }>, s: Search): Turned[] {
  const code = s.text.slice(x.f.from, x.f.to);
  const takes = takesIn(code, s.looped);
  // a time becomes a count of samples here: its factor is not for the player
  if (code === "int") return x.args.flatMap((a) => turnedIn(a, s)).filter((n) => n.t === "knob");
  // (of a function that we know, a number without words says nothing to the player)
  const args = x.args.filter((a, i) => takes[i] || !takes.length || bare(a).t !== "number");
  return args.flatMap((a) => turnedBy(a, { take: takes[x.args.indexOf(a)] ?? null, of: code }, s));
}
/** Of two ways side by side, one that only sets a strength carries the sound itself, and the other what is added. */
// TRLC-LINKS: REQ-SND-955
function ofWay(x: Tree, s: Search): Turned[] {
  const all = turnedBy(x, { take: null, of: "" }, s).filter((n) => bare(x).t !== "number" || n.t !== "number");
  const itself = bare(x).t === "call";
  return all.map((n) => {
    if (n.t !== "number" || n.of !== "*" || !n.take) return n;
    const name = itself ? "Strength of the sound itself" : "Strength of what is added";
    return { ...n, take: { ...n.take, name } };
  });
}
/** Two parts that do not simply follow one another. */
// TRLC-LINKS: REQ-SND-955
function ofJoin({ op, a, b }: Extract<Tree, { t: "join" }>, s: Search): Turned[] {
  if (op === "~") return [...turnedIn(a, s), ...turnedIn(b, { ...s, looped: true })];
  const of = op === "," ? ofWay : ofPart;
  return [...of(a, s), ...of(b, s)];
}
/** (a number alone is no slider) */
const ofPart = (z: Tree, s: Search): Turned[] => (z.t === "number" ? [] : turnedIn(z, s));
/** What can be turned in a part, in the order of the text; what it only names is another part. */
// TRLC-LINKS: REQ-SND-955
export function turnedIn(x: Tree, s: Search): Turned[] {
  const y = bare(x);
  if (y.t === "control") return [{ t: "knob", label: labelOf(y.label), take: null }];
  if (y.t === "call") return ofCall(y, s);
  if (y.t === "join" && y.op !== ":") return ofJoin(y, s);
  if (y.t !== "infix") return within(y).flatMap((z) => ofPart(z, s));
  const [take = null] = takesIn(y.op, s.looped);
  const inSum = (z: Tree) => (n: Turned) => (n.t === "number" && bare(z).t === "number" ? { ...n, inSum: true } : n);
  return [y.a, y.b].flatMap((z) => turnedBy(z, { take, of: y.op }, s).map(inSum(z)));
}
const FAR = 20; // so many times the lowest value: equal steps are then equal factors
/** The range of a number that was a knob; the number itself always lies in it. */
// TRLC-LINKS: REQ-SND-983
function onceTake({ whole, lo: from, hi: to, ...said }: Headed, v: number): Take {
  const [lo, hi] = [Math.min(from, v), Math.max(to, v)];
  const log = lo > 0 && hi / lo >= FAR ? true : undefined;
  return { ...said, knob: said.name, lo, hi, log, whole: whole || undefined };
}
const namesIn = (d: Definition) => everyPart(d.body).flatMap((y) => (y.t === "name" ? [y.text] : []));
const numbersIn = (d: Definition) => everyPart(d.body).flatMap((y) => (y.t === "number" ? [y] : []));
// TRLC-LINKS: REQ-SND-983
function onceKnob(d: Definition, s: Search): Turned[] {
  const knob = d.params.length ? null : knobIn(d.body);
  return knob ? [{ t: "knob", label: labelOf(knob.label), take: null }] : onceNumber(d, s);
}
// TRLC-LINKS: REQ-SND-983
function onceNumber(d: Definition, { text, all }: Search): Turned[] {
  const said = rangeSaid(text, d);
  if (!said) return [];
  // (the slider of a part in it stands in a line of its own one step further out)
  const others = all.filter((z) => z !== d);
  const names = namesIn(d);
  const further = others.find((z) => names.includes(z.name) && rangeSaid(text, z));
  if (further) return onceNumber(further, { text, all: others, outer: further });
  return numbersIn(d)
    .slice(0, 1)
    .map((x) => ({ t: "number", x, take: onceTake(said, Number.parseFloat(x.text)), of: d.name, outer: d }));
}
/** The numbers that were the knobs of a part in the sound that it was taken from. */
// TRLC-LINKS: REQ-SND-983
function onceKnobs(x: Tree, s: Search): Turned[] {
  const y = bare(x);
  return y.t === "with" ? [...onceKnobs(y.a, s), ...y.defs.flatMap((d) => onceKnob(d, s))] : [];
}
/** What the player is offered. A number of a sum, such as the 100 in `depth / 100`, says nothing to the ear: it
 * is offered only when there is nothing else to turn. */
// TRLC-LINKS: REQ-SND-955
export function offeredIn(x: Tree, s: Search): Turned[] {
  const once = onceKnobs(x, s);
  if (once.length) return once;
  const all = turnedIn(x, s);
  const plain = all.filter((n) => n.t === "knob" || !n.inSum);
  return plain.length ? plain : all.slice(0, 1);
}
