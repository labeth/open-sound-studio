// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// How well strums are heard: found or not, their time, their way, damped or not; as they were played, with their
// strings moved to other times, and as another guitar, input or room would give them.
//   node listen-proof/strumruns.ts EVENTS STRUMS.json WEIGHTS.json OUT.json [PLAYER [PART PARTS [played | clear]]]
// strumsums.ts makes the tables of it.
import { readFileSync, writeFileSync } from "node:fs";
import type { Weights } from "../src/lib/practice/net.ts";
import type { Struck } from "../src/lib/practice/rises.ts";
import { RATE } from "../src/lib/practice/spectrum.ts";
import { type Ear, earOf, type Strum } from "../src/lib/practice/strum.ts";
import {
  chordOf,
  damped,
  isClear,
  movedTo,
  orderOf,
  type Scene,
  type Starts,
  sceneOf,
  timesIn,
  tuned,
} from "./strokes.ts";
import { dice, type Recording, recordings, strings } from "./trials.ts";

type Roll = (n: number) => number;
export type Change = (x: Float32Array, roll: Roll) => Float32Array;
const wave = (f: number, i: number) => Math.sin((2 * Math.PI * f * i) / RATE);
const topOf = (x: Float32Array) => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
const noise = (roll: Roll) => roll(20_001) / 10_000 - 1;
/** What other guitars, inputs and rooms do to the same strum. */
export const CHANGES: Record<string, Change> = {
  "as recorded": (x) => x,
  "15 cents flat": (x) => tuned(x, -15),
  "15 cents sharp": (x) => tuned(x, 15),
  // 46 dB softer, over the noise of the input.
  quiet: (x, roll) => x.map((v) => 0.005 * v + 3e-5 * noise(roll)),
  "too loud": (x) => {
    const gain = 2.5 / topOf(x);
    return x.map((v) => Math.max(-1, Math.min(1, gain * v)));
  },
  "noise 30 dB below": (x, roll) => {
    const top = topOf(x);
    return x.map((v) => v + 0.03 * top * noise(roll));
  },
  "hum 26 dB below": (x) => {
    const top = topOf(x);
    return x.map((v, i) => v + 0.05 * top * (wave(50, i) + 0.5 * wave(150, i) + 0.3 * wave(250, i)));
  },
  // A magnetic pick-up near the neck and one near the bridge: a comb, and little above 3 kHz.
  "neck pick-up": (x) => x.map((v, i) => 0.6 * (v + 0.8 * (x[i - 6] ?? 0))),
  "bridge pick-up": (x) => x.map((v, i) => v - 0.8 * (x[i - 3] ?? 0)),
};

interface Truth {
  first: number;
  middle: number;
  spread: number;
  /** Null when the strings have no clear order. */
  down: boolean | null;
  /** From -1, the strings one after the other upwards, to 1 downwards. */
  order: number;
}
// TRLC-LINKS: REQ-SND-912
export function truthOf({ starts }: Scene): Truth {
  const { order, spread } = orderOf(starts);
  const times = [...starts.values()];
  const [first, last] = [Math.min(...times), Math.max(...times)];
  return { first, middle: (first + last) / 2, spread, order, down: isClear(starts) ? order > 0 : null };
}
/** One strum, with what is known of it and what was heard. */
export interface Tried {
  /** The groups that it is counted in. */
  in: string[];
  /** The recording and the number of its strike. */
  id: string;
  /** 1 down, -1 up, 0 without a clear order. */
  went: -1 | 0 | 1;
  damped: boolean;
  /** Milliseconds from the first string to the last. */
  spread: number;
  order: number;
  /** How sure the ear is of down (above 0) and of damped, and how many milliseconds it is off; null when it heard none. */
  heard: { way: number; damped: number; off: number } | null;
}
const tried: Tried[] = [];
interface Judged {
  strum: Strum | undefined;
  truth: Truth;
  id: string;
  dead: boolean;
}
// TRLC-LINKS: REQ-SND-912
function keep(names: string[], { strum, truth, id, dead }: Judged): void {
  const went = truth.down === null ? 0 : truth.down ? 1 : -1;
  const heard = strum && { way: strum.way, damped: strum.damped, off: 1000 * (strum.at - truth.middle) };
  tried.push({
    in: names,
    id,
    went,
    damped: dead,
    spread: 1000 * truth.spread,
    order: truth.order,
    heard: heard ?? null,
  });
}
const SPREADS = [0.003, 0.006, 0.01, 0.015, 0.025, 0.04, 0.06];
/** An even strum of that spread. */
// TRLC-LINKS: REQ-SND-912
export function evenly({ starts }: Scene, spread: number, down: boolean): Map<number, number> {
  const used = [...starts.keys()].sort((a, b) => a - b);
  const [low, high] = [used[0], used.at(-1)!];
  return new Map(used.map((s) => [s, 0.35 + (spread * (down ? s - low : high - s)) / (high - low)]));
}
interface Case {
  scene: Scene;
  chord: Struck[];
  /** Seconds in which no other strike is. */
  span: { from: number; to: number };
  id: string;
  roll: Roll;
}
/** A strum as it is played to the listener. */
interface Way {
  scene: Scene;
  change?: Change;
  dead?: boolean;
}
// TRLC-LINKS: REQ-SND-912
function heard(
  ear: Ear,
  { chord, span, id, roll }: Case,
  { scene, change = CHANGES["as recorded"], dead = false }: Way,
): Judged {
  const x = change(
    scene.x[0].map((_, i) => scene.x.reduce((sum, s) => sum + s[i], 0)),
    roll,
  );
  const truth = truthOf(scene);
  const near = ear(x, span, chord).sort((a, b) => Math.abs(a.at - truth.middle) - Math.abs(b.at - truth.middle));
  return { strum: near[0], truth, id, dead };
}
const RANGES = [0, 15, 30, 60, 1000]; // ms
const FEWER = 4; // one strum of so many also with other sounds and other spreads

// TRLC-LINKS: REQ-SND-912
function measure(ear: Ear, c: Case, player: string): void {
  const real = heard(ear, c, { scene: c.scene });
  const ms = 1000 * real.truth.spread;
  const k = RANGES.findIndex((to, n) => n > 0 && ms < to);
  const names = [`player ${player}`, `all as played`];
  if (real.truth.down !== null) names.push(`clear, spread ${RANGES[k - 1]} to ${RANGES[k]} ms`);
  keep(names, real);
}
/** The same strum with other sounds, with other spreads, and damped. */
// TRLC-LINKS: REQ-SND-912
function measureChanged(ear: Ear, c: Case): void {
  for (const [name, change] of Object.entries(CHANGES)) keep([name], heard(ear, c, { scene: c.scene, change }));
  const moved = (spread: number, down: boolean) => movedTo(c.scene, evenly(c.scene, spread, down));
  for (const spread of c.scene.starts.size > 3 ? SPREADS : [])
    for (const down of [true, false])
      keep([`moved to ${1000 * spread} ms`], heard(ear, c, { scene: moved(spread, down) }));
  keep(["damped (made)"], heard(ear, c, { scene: damped(moved(0.02, true), c.roll), dead: true }));
}
/** Where the strum may be: halfway to the strikes beside it, at most a quarter of a second away. */
// TRLC-LINKS: REQ-SND-912
function spanOf(r: Recording, i: number): Case["span"] {
  const { at, next } = r.events[i];
  const before = r.events[i - 1] ? r.events[i - 1].at - at : -1;
  return { from: 0.35 + Math.max(-0.25, before / 2), to: 0.35 + Math.min(0.25, (next - at) / 2) };
}
/** Is this strum asked about? Some of the others too, for how often a strum is found at all. */
// TRLC-LINKS: REQ-SND-912
function wanted(s: Starts | null, i: number, only: string): s is Starts {
  if (!s || Object.keys(s).length < 3) return false;
  return only !== "clear" || i % FEWER === 0 || isClear(timesIn(s));
}
// TRLC-LINKS: REQ-SND-912
function main([folder, strums, weights, out, player = "", part = "0", parts = "1", only = ""]: string[]): void {
  const starts = JSON.parse(readFileSync(strums, "utf8")) as Record<string, (Starts | null)[]>;
  const ear = earOf(JSON.parse(readFileSync(weights, "utf8")) as Weights);
  const chosen = recordings(folder).filter((r) => r.name in starts && r.name.startsWith(player));
  for (const r of chosen.filter((_, n) => n % Number(parts) === Number(part))) {
    const x = strings(folder, r);
    starts[r.name].forEach((s, i) => {
      if (!wanted(s, i, only)) return;
      const scene = sceneOf(x, r.events[i], s);
      const c = { scene, chord: chordOf(r, i), span: spanOf(r, i), id: `${r.name} ${i}`, roll: dice(`${r.name} ${i}`) };
      measure(ear, c, r.name.slice(0, 2));
      if (!only && i % FEWER === 0) measureChanged(ear, c);
    });
  }
  writeFileSync(out, JSON.stringify(tried));
}
if (process.argv[1]?.endsWith("strumruns.ts")) main(process.argv.slice(2));
