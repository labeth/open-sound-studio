// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Do sounds fit into the unit together? The host's rule: each part is a chain, its first blocks run
// on DSP 1 and the rest on DSP 2; every split is tried. A large sound has a DSP to itself, and a
// whole-unit sound has both.
import { type DataKind, KIND_IR, KIND_MODEL } from "./dataitem.ts";
import type { SoundSize } from "./faustui.ts";
import { LIMITS, type Limits, type Tool } from "./limits.ts";
import type { Measured } from "./ohx.ts";
import type { RemoteSound } from "./records.ts";

/** What a sound needs for the amp model and the impulse responses that it plays. */
export interface Items {
  cycles: number;
  /** Of internal memory. */
  words: number;
  models: number;
  responses: number;
  /** One of them is only on the unit, so that its cost is not known here. */
  unknown: boolean;
}
export const NO_ITEMS: Items = { cycles: 0, words: 0, models: 0, responses: 0, unknown: false };
// TRLC-LINKS: REQ-SND-733
function total(l: number[]): number {
  return l.reduce((a, b) => a + b, 0);
}
/** What a sound needs for the items that are chosen in it; undefined for one that is not here. Every
 * snapshot of a preset plays the same ones. */
// TRLC-LINKS: REQ-SND-768
export function itemsNeed(chosen: ({ kind: number; cycles?: number; words?: number } | undefined)[]): Items {
  const has = (kind: DataKind) => Number(chosen.some((d) => d?.kind === kind));
  return {
    cycles: total(chosen.map((d) => d?.cycles ?? 0)),
    words: total(chosen.map((d) => d?.words ?? 0)),
    models: has(KIND_MODEL),
    responses: has(KIND_IR),
    unknown: chosen.some((d) => !d?.cycles),
  };
}
export interface Need {
  key: string;
  /** Per block; 0 when nobody has measured it. */
  cycles: number;
  /** Nobody has the sound: the unit leaves it out. */
  absent?: boolean;
  /** Its program and its data are once on a DSP, however often it is in a preset; its state is not. */
  module: string;
  memory: Pick<Measured, "code" | "state" | "data">;
  size: SoundSize;
  /** Its inputs and outputs. */
  io: readonly [number, number];
  items: Items;
  /** It gets the mean of a stereo signal and runs once. */
  single: boolean;
}
/** Inputs and outputs, as the unit gives them; stereo for a sound that nobody knows. */
// TRLC-LINKS: REQ-SND-733
export function ioOf(s: RemoteSound | undefined): Need["io"] {
  return s ? [s.nIn, s.nOut] : [2, 2];
}
/** What the unit says of the memory of a sound: all but its data. */
// TRLC-LINKS: REQ-SND-733
export function memoryOf(s: RemoteSound | undefined): Need["memory"] {
  return { code: s?.codeWords48 ?? 0, state: s?.stateInt ?? 0, data: 0 };
}
/** What a DSP can have too much of. */
export type Resource = "time" | "code" | "memory" | "models" | "responses";
export interface Fit {
  /** Use of each DSP, 1 is full. The tuner, the looper and the metronome are switched off. */
  used: [number, number];
  /** Sounds without a measured size: they may still make it too much. */
  unknown: number;
  ok: boolean;
  /** False when only the guess for the sounds without a measured size makes it too much. */
  sure: boolean;
  /** What there is too much of, when they do not fit. */
  over: Resource | null;
  /** Keys of the sounds of which one, taken out, makes the rest fit; smallest first. */
  remove: string[];
  /** Sounds that play an amp model or an impulse response; one that runs twice counts twice. */
  plays: Pick<Items, "models" | "responses">;
  /** Tools for which the sounds leave no room. */
  without: Tool[];
}
/** What the unit counts for a sound that nobody has measured: a third of a block (host, engine/plan.rs). */
const UNMEASURED = 100_000;
/** Cycles of a sound with the items that it plays. */
// TRLC-LINKS: REQ-SND-768
export function withItems(n: Pick<Need, "cycles" | "items">): number {
  return (n.cycles || UNMEASURED) + n.items.cycles;
}
/** Size of a sound as a share of what a DSP has for sounds, as the unit shows it. */
// TRLC-LINKS: REQ-SND-066, REQ-SND-733
export function share(cycles: number, l: Limits = LIMITS): number {
  return cycles / l.most;
}
/** How full a DSP is. What is too much is never rounded down to 100 %. */
// TRLC-LINKS: REQ-SND-733
export function fullness(used: number): string {
  return `${used > 1 ? Math.ceil(100 * used) : Math.round(100 * used)}%`;
}
// TRLC-LINKS: REQ-SND-733
export function percent(cycles: number): string {
  const p = 100 * share(cycles);
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

const ONE_INPUT: (string | undefined)[] = ["drive", "amp"];
/** Drives and amplifiers have one input, as the real ones, and so has a sound that takes a model: they
 * get the mean of a stereo signal. The player may let one without a model run for each side. */
// TRLC-LINKS: REQ-SND-771, REQ-SND-773
export function takesMean(cls: string | undefined, takes: { model: boolean; stereo: boolean }): boolean {
  return takes.model || (ONE_INPUT.includes(cls) && !takes.stereo);
}
type Pass = Pick<Need, "key" | "io" | "single">;
/** A sound and the signal that reaches it. */
interface Passed<T> {
  n: T;
  /** The stereo sound in front of one with a single input. */
  from: string | null;
  /** It runs once for the left and once for the right. */
  twice: boolean;
}
/** What becomes of a stereo signal along a chain. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-771
export function passed<T extends Pass>(chain: T[]): Passed<T>[] {
  let stereo: string | null = null;
  return chain.map((n) => {
    const [ins, outs] = n.io;
    const from = ins === 1 ? stereo : null;
    const twice = from !== null && outs === 1 && !n.single;
    if (outs === 2) stereo = n.key;
    else if (outs === 1 && !twice) stereo = null;
    return { n, from, twice };
  });
}
/** The chain with what each sound costs in it, twice for one that runs twice. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
function costed(chain: Need[], l: Limits): Need[] {
  return passed(chain).map(({ n, from, twice }) => {
    const once = withItems(n) + l.each;
    if (!twice) return { ...n, cycles: once + (from ? l.mixed : 0) };
    return {
      ...n,
      cycles: 2 * once,
      memory: { ...n.memory, state: 2 * n.memory.state },
      items: { ...n.items, responses: 2 * n.items.responses },
    };
  });
}
/** Cycles that a second run takes beyond mixing the input. */
// TRLC-LINKS: REQ-SND-773
export function secondRun(n: Pick<Need, "cycles" | "items">, l: Limits = LIMITS): number {
  return withItems(n) + l.each - l.mixed;
}
/** The sounds that get left and right mixed, each with the stereo sound in front of it. Behind it, that
 * one would keep its width. */
// TRLC-LINKS: REQ-SND-771
export function mixes(chain: Pass[]): [string, string][] {
  return passed(chain).flatMap(({ n, from, twice }) => (from && !twice ? [[n.key, from]] : []));
}
/** The use of one resource of a DSP. */
interface Use {
  of: Resource;
  share: number;
}
/** What a DSP has for sounds: cycles, those that a signal's way takes, and the rest of the limits. */
interface Dsp {
  room: number;
  way: number;
  l: Limits;
}
/** What these sounds use of a DSP: its time, or what they have too much of. A large sound beside
 * another is more than any DSP has. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
function use(all: Need[], { room, way, l }: Dsp): Use {
  const sum = (of: (n: Need) => number) => total(all.map(of));
  const once = [...new Map(all.map((n) => [n.module, n.memory])).values()];
  const memory = sum((n) => n.memory.state + n.items.words) + total(once.map((m) => m.data));
  const crowded = all.length > 1 && all.some((n) => n.size !== "normal");
  const time: Use = { of: "time", share: (way + sum((n) => n.cycles)) / room + (crowded ? 1 : 0) };
  const rest: Use[] = [
    { of: "code", share: total(once.map((m) => m.code)) / l.code },
    { of: "memory", share: memory / l.internal },
    { of: "models", share: sum((n) => n.items.models) / l.models },
    { of: "responses", share: sum((n) => n.items.responses) / l.responses },
  ];
  return rest.filter((u) => u.share > 1).reduce(greater, time);
}
// TRLC-LINKS: REQ-SND-733
function greater(a: Use, b: Use): Use {
  return b.share > a.share ? b : a;
}
type Uses = readonly [Use, Use];
// TRLC-LINKS: REQ-SND-733
function worst([one, two]: Uses): number {
  return Math.max(one.share, two.share);
}
interface Cut {
  dsp1: Need[];
  dsp2: Need[];
  /** Chains of the keys and the drums that begin on DSP 1. */
  moved: number;
}
/** All ways to cut the chains, the guitar's first. */
// TRLC-LINKS: REQ-SND-733
function cuts(chains: Need[][]): Cut[] {
  return chains.reduce<Cut[]>(
    (ways, c, part) =>
      ways.flatMap((w) =>
        Array.from({ length: c.length + 1 }, (_, k) => ({
          dsp1: [...w.dsp1, ...c.slice(0, k)],
          dsp2: [...w.dsp2, ...c.slice(k)],
          moved: w.moved + (part && k ? 1 : 0),
        })),
      ),
    [{ dsp1: [], dsp2: [], moved: 0 }],
  );
}
/** A whole-unit sound runs a half on each DSP; `cycles` is the larger half. Its signal goes over to DSP 2,
 * where the half may have one input. */
// TRLC-LINKS: REQ-SND-066, REQ-SND-067, REQ-SND-733
function whole(chains: Need[][], l: Limits): Uses {
  const [first, ...others] = chains.flat();
  if (others.length) return [CROWDED, CROWDED];
  const half = [{ ...first, cycles: first.cycles + first.items.cycles + l.each }]; // the unit has no guess for one of this size
  return [use(half, { room: l.room[0], way: l.moved, l }), use(half, { room: l.room[1], way: l.mixed, l })];
}
const CROWDED: Use = { of: "time", share: 2 };
/** The split with the lowest worst use. */
// TRLC-LINKS: REQ-SND-066, REQ-SND-733
function best(chains: Need[][], l: Limits): Uses {
  if (chains.flat().some((n) => n.size === "unit")) return whole(chains, l);
  const all = cuts(chains.map((c) => costed(c, l))).map(
    (c): Uses => [
      use(c.dsp1, { room: l.room[0], way: c.moved * l.moved, l }),
      use(c.dsp2, { room: l.room[1], way: 0, l }),
    ],
  );
  return all.reduce((a, b) => (worst(b) < worst(a) ? b : a));
}
/** One sound that is enough to take out; none when it takes more than one. */
// TRLC-LINKS: REQ-SND-742
function toRemove(chains: Need[][], l: Limits): string[] {
  const all = chains.flat().sort((a, b) => withItems(a) - withItems(b));
  const rest = (n: Need) => chains.map((c) => c.filter((x) => x !== n));
  return all.filter((n) => worst(best(rest(n), l)) <= 1).map((n) => n.key);
}
/** So little that it changes no sum. */
const NOTHING = 1e-12;
/** The chain as it is at the least: what nobody has measured takes no time. */
// TRLC-LINKS: REQ-SND-978
function withoutGuess(chain: Need[]): Need[] {
  return chain.map((n) => (n.cycles ? n : { ...n, cycles: NOTHING }));
}
// TRLC-LINKS: REQ-SND-066, REQ-SND-733, REQ-SND-742, REQ-SND-768, REQ-SND-978
export function fit(all: Need[][], l: Limits = LIMITS): Fit {
  const chains = all.map((c) => c.filter((n) => !n.absent));
  const uses = best(chains, l);
  const most = greater(...uses);
  const ok = most.share <= 1;
  const used: Fit["used"] = [uses[0].share, uses[1].share];
  const played = chains.flatMap((c) => costed(c, l)).map((n) => n.items);
  return {
    plays: { models: total(played.map((i) => i.models)), responses: total(played.map((i) => i.responses)) },
    used,
    ok,
    sure: ok || worst(best(chains.map(withoutGuess), l)) > 1,
    over: ok ? null : most.of,
    unknown: all.flat().filter((n) => n.absent || !n.cycles || n.items.unknown).length,
    remove: ok ? [] : toRemove(chains, l),
    without: l.tools.filter((t) => used[t.dsp] + t.cycles / l.room[t.dsp] > 1).map((t) => t.name),
  };
}
/** The first stereo effect that makes sounds run twice, and the last of those: behind it, they run once.
 * An instrument stays in front. */
// TRLC-LINKS: REQ-SND-774
function doubling(chain: Need[]): [Need, Need] | null {
  const twice = passed(chain).filter((x) => x.twice);
  const first = chain.find((n) => n.key === twice[0]?.from);
  const last = twice.findLast((x) => x.from === first?.key);
  return first?.io[0] && last ? [first, last.n] : null;
}
/** Load of the DSPs as the unit reports it: thousandths of a block, the engine included. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-741
export function permille(used: Fit["used"], l: Limits = LIMITS): [number, number] {
  const of = (dsp: 0 | 1) => Math.floor((1000 * (l.engine[dsp] + used[dsp] * l.room[dsp])) / l.block);
  return [of(0), of(1)];
}
/** The chain with one sound behind another. */
// TRLC-LINKS: REQ-SND-774
function moved(chain: Need[], [wide, last]: [Need, Need]): Need[] {
  const rest = chain.filter((n) => n !== wide);
  return rest.toSpliced(rest.indexOf(last) + 1, 0, wide);
}
/** The one move of a stereo effect that makes sounds fit which do not: its key, and that of the sound
 * that it goes behind. */
// TRLC-LINKS: REQ-SND-774
export function moveToFit(chains: Need[][], l: Limits = LIMITS): [string, string] | null {
  const ways = chains.flatMap((c, part) => {
    const move = doubling(c);
    return move ? [{ part, move }] : [];
  });
  const helps = ways.find(({ part, move }) => fit(chains.with(part, moved(chains[part], move)), l).ok);
  return helps ? [helps.move[0].key, helps.move[1].key] : null;
}
