// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Whether the open sound gets too big for the unit, and which of its parts costs most. The parts that the studio knows
// are found in the text; one that somebody wrote has no size, and that is counted, too.
import { LIMITS } from "../lib/limits.ts";
import type { Measured } from "../lib/ohx.ts";
import { estimate, type Wanted } from "../lib/partsizes.ts";
import { titleOf } from "./comment.ts";
import { COSTS, START_COSTS } from "./costs.ts";
import { above } from "./edit.ts";
import { PIECES } from "./pieces.ts";
import { allDefinitions } from "./probe.ts";
import type { Item } from "./shelf.ts";
import { type Definition, definitionsOf, type Program, type Tree, within } from "./tree.ts";

export interface Sized {
  name: string;
  title: string;
  size: Measured | null;
  /** How often it runs: once for each key in the voice of an instrument, and once for each side. */
  voices: number;
}
/** The size of a part of the shelf by its number there. */
export type SizeOf = (id: string) => Measured | null;
/** What the studio knows of parts. */
export interface Known {
  items: Item[];
  sizeOf: SizeOf;
}
const FROM = /^ *\/\/ From “(.+)” by /m;
const bySlug = new Map(Object.entries(PIECES).map(([k, p]) => [p.slug, k as keyof typeof PIECES]));
const cyclesOnly = (percent: number): Measured => ({
  ...{ cycles: (percent * LIMITS.most) / 100, code: 0, state: 0, data: 0 },
});
/** The part of the shelf that a definition was borrowed as; its comment names the sound that it is from. */
// TRLC-LINKS: REQ-SND-989
function borrowedSize(from: string, title: string, { items, sizeOf }: Known): Measured | null {
  const kinds = items.flatMap((x) => x.kinds).filter((k) => k.from === from && k.title === title);
  const sizes = kinds.flatMap((k) => sizeOf(k.id) ?? []);
  return sizes.sort((a, b) => b.cycles - a.cycles)[0] ?? null;
}
/** Undefined for a definition that is no part that the studio knows. */
// TRLC-LINKS: REQ-SND-989
function sizeIn(d: Definition, text: string, k: Known): Measured | null | undefined {
  const from = FROM.exec(text.slice(above(text, d), d.from))?.[1];
  if (from) return borrowedSize(from, titleOf(d.name, { text, definitions: [d] }), k);
  const start = START_COSTS[d.name];
  if (start !== undefined) return cyclesOnly(start);
  const piece = bySlug.get(d.name.replace(/_\d+$/, ""));
  return piece && cyclesOnly(COSTS[piece]);
}
/** How many times a part runs side by side: `par(i, 2, x)`. */
const lanes = (x: Tree) => (x.t === "repeat" && x.kind === "par" && x.n.t === "number" ? Number(x.n.text) : 1);
/** The parts that the sound goes through, each where it is used; also those that stand in another one. */
// TRLC-LINKS: REQ-SND-989
export function partsOf(program: Program, voices: number, known: Known): Sized[] {
  const all = allDefinitions(program);
  const found: Sized[] = [];
  const open = new Set<Definition>();
  const visit = (x: Tree, times: number): void => {
    for (const y of within(x)) visit(y, times * lanes(x));
    const d = x.t === "name" ? all.find((o) => o.name === x.text) : undefined;
    if (!d || open.has(d)) return;
    const size = sizeIn(d, program.text, known);
    const title = titleOf(d.name, { text: program.text, definitions: all });
    if (size !== undefined) found.push({ name: d.name, title, size, voices: times });
    open.add(d);
    visit(d.body, times);
    open.delete(d);
  };
  for (const [name, times] of [
    ["process", Math.max(1, voices)],
    ["effect", 1],
  ] as const)
    for (const d of definitionsOf(program.body).filter((o) => o.name === name)) visit(d.body, times);
  return found;
}
/** What a sound can have too much of: work in each block, or memory for its program and for what it keeps. */
type Of = "work" | "memory";
const SHARES: [Of, (p: Sized) => number][] = [
  ["work", ({ size, voices }) => ((size?.cycles ?? 0) * voices) / LIMITS.sound.large],
  ["memory", ({ size }) => (size?.code ?? 0) / LIMITS.code],
  ["memory", ({ size, voices }) => ((size?.state ?? 0) * voices + (size?.data ?? 0)) / LIMITS.internal],
];
/** What is said of a sound that gets too big. */
export interface TooBig {
  of: Of;
  /** Of what there is for one sound. */
  percent: number;
  most: { title: string; percent: number };
  /** Whatever the sum may be wrong by. */
  sure: boolean;
}
/** Null while there is room, as far as the sizes are known. */
// TRLC-LINKS: REQ-SND-989
export function tooBig(parts: Sized[]): TooBig | null {
  const { room, sure } = estimate({ sound: undefined, parts });
  if (room !== "too much") return null;
  const sum = (share: (p: Sized) => number) => parts.reduce((n, p) => n + share(p), 0);
  const [[of, share]] = SHARES.toSorted(([, a], [, b]) => sum(b) - sum(a));
  const [most] = parts.toSorted((a, b) => share(b) - share(a));
  const percent = (x: number) => Math.round(100 * x);
  return { of, percent: percent(sum(share)), most: { title: most.title, percent: percent(share(most)) }, sure };
}
/** Whether a sound that has room has none any more with this part. */
// TRLC-LINKS: REQ-SND-989
export function tipsOver(parts: Sized[], one: Wanted["parts"][number]): boolean {
  const room = (more: Wanted["parts"]) => estimate({ sound: undefined, parts: [...parts, ...more] }).room;
  return room([]) !== "too much" && room([one]) === "too much";
}
