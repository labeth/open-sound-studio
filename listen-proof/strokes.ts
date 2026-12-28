// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Writes what strokes.py learns from: strums whose way and time are known, moments without one, and damped strums.
//   node listen-proof/strokes.ts EVENTS STRUMS.json OUT COPIES [PART PARTS]
// Each string of these recordings has a channel of its own. So besides the strums as they were played there are COPIES
// of each whose strings start at other times, down and up and from fast to slow: the sound is real and the answer exact.
// Damped strums are made too, by letting each string die within some hundredths of a second: nobody has labelled real ones.
import { closeSync, openSync, readFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { FRAMES, figuresAt, HOP, LEAD, risesOf, type Struck } from "../src/lib/practice/rises.ts";
import { RATE } from "../src/lib/practice/spectrum.ts";
import { type Attack, dice, type Recording, recordings, strings } from "./trials.ts";

/** Seconds at which each string starts. */
export type Starts = Record<string, number>;
const [BEFORE, AFTER] = [0.35, 0.6]; // seconds around a strum
const NEAR = 0.012; // seconds from the first string to a moment that still is at the strum
const FAR = 0.032; // and from where on it is not
const EMPTY = 3; // to one strum of so many a moment without one is added
export const CLEAR = { strings: 4, order: 0.9, spread: 0.005 };

/** The strings around a strum: one signal for each, which begins BEFORE seconds before it. */
export interface Scene {
  x: Float32Array[];
  starts: Map<number, number>;
}
/** How well the strings follow one another, 1 for down and -1 for up, and the seconds from the first to the last. */
// TRLC-LINKS: REQ-SND-912
export function orderOf(starts: Map<number, number>): { order: number; spread: number } {
  const all = [...starts];
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const [s, t] = [mean(all.map(([k]) => k)), mean(all.map(([, v]) => v))];
  const sum = (f: (k: number, v: number) => number) => all.reduce((a, [k, v]) => a + f(k - s, v - t), 0);
  const size = Math.sqrt(sum((k) => k * k) * sum((_, v) => v * v));
  const times = all.map(([, v]) => v);
  return { order: size ? sum((k, v) => k * v) / size : 0, spread: Math.max(...times) - Math.min(...times) };
}
/** Can be told apart by its strings: enough of them, one after the other. */
// TRLC-LINKS: REQ-SND-912
export function isClear(starts: Map<number, number>): boolean {
  const { order, spread } = orderOf(starts);
  return starts.size >= CLEAR.strings && Math.abs(order) >= CLEAR.order && spread >= CLEAR.spread;
}
/** What lies outside of the signal is silence. */
// TRLC-LINKS: REQ-SND-912
function pieceOf(x: Float32Array, from: number, length: number): Float32Array {
  const out = new Float32Array(length);
  const first = Math.max(0, from);
  out.set(x.subarray(first, Math.max(first, from + length)), first - from);
  return out;
}
// TRLC-LINKS: REQ-SND-912
export function sceneOf(x: Float32Array[], e: Attack, starts: Starts): Scene {
  const from = Math.round((e.at - BEFORE) * RATE);
  const length = Math.round((BEFORE + AFTER) * RATE);
  return {
    x: x.map((s) => pieceOf(s, from, length)),
    starts: new Map(Object.entries(starts).map(([s, t]) => [Number(s), t - from / RATE])),
  };
}
/** At least two strings in common, and none of them with another note. */
// TRLC-LINKS: REQ-SND-912
function sameShape(o: Attack, struck: Map<number, number>): boolean {
  const both = o.notes.filter(([, s]) => struck.has(s));
  return both.length > 1 && both.every(([p, s]) => struck.get(s) === p);
}
/** The strings of the whole chord: also those that this stroke did not reach, from strums of the same shape nearby. */
// TRLC-LINKS: REQ-SND-912
export function chordOf(r: Recording, i: number): Struck[] {
  const e = r.events[i];
  const struck = new Map(e.notes.map(([p, s]) => [s, p]));
  const whole = new Map([...e.ringing.map(([p, s]): [number, number] => [s, p]), ...struck]);
  const near = r.events.filter((o) => o !== e && o.notes.length > 2 && Math.abs(o.at - e.at) < 2.5);
  const alike = near.sort((a, b) => Math.abs(a.at - e.at) - Math.abs(b.at - e.at)).filter((o) => sameShape(o, struck));
  for (const [p, s] of alike.flatMap((o) => o.notes)) if (!whole.has(s)) whole.set(s, p);
  return [...whole].map(([s, p]): Struck => [p, s]).sort(([a], [b]) => a - b);
}

type Roll = (n: number) => number;
/** Some value between two others. */
const between = (roll: Roll, a: number, b: number): number => a + ((b - a) * roll(10_000)) / 10_000;
/** The same strum with its strings at other times; the first one stays at its place. */
// TRLC-LINKS: REQ-SND-912
export function movedTo({ x, starts }: Scene, to: Map<number, number>): Scene {
  const moved = x.map((s, k) => {
    const by = Math.round(((to.get(k) ?? 0) - (starts.get(k) ?? 0)) * RATE);
    return pieceOf(s, -by, s.length);
  });
  return { x: moved, starts: to };
}
const SLOWEST = 0.095; // seconds for a whole strum
/** Times for a strum down or up: from 2 to 16 ms from one string to the next, never quite even. */
// TRLC-LINKS: REQ-SND-912
function timesOf({ starts }: Scene, roll: Roll): Map<number, number> {
  const used = [...starts.keys()].sort((a, b) => a - b);
  const step = Math.exp(between(roll, Math.log(0.002), Math.log(0.016)));
  const gaps = used.map((s, i) => (i ? (s - used[i - 1]) * step * between(roll, 0.6, 1.4) : 0));
  const whole = gaps.reduce((a, b) => a + b, 0);
  const less = Math.min(1, SLOWEST / whole);
  let sum = 0;
  const down = roll(2) === 1;
  return new Map(
    used.map((s, i) => {
      sum += gaps[i] * less;
      return [s, BEFORE + (down ? sum : whole * less - sum)];
    }),
  );
}
/** The strings die as soon as they are struck, and what rang before with the first of them. */
// TRLC-LINKS: REQ-SND-912
export function damped({ x, starts }: Scene, roll: Roll): Scene {
  const first = Math.min(...starts.values());
  const quick = between(roll, 0.006, 0.022); // seconds to a third
  const scrape = between(roll, 0, 0.5);
  const dead = x.map((s, k) => {
    const at = Math.round((starts.get(k) ?? first) * RATE);
    let last = 0;
    return s.map((v, i) => {
      if (i < at) return v;
      const noise = scrape * (Math.abs(v) + Math.abs(s[i - 1] ?? 0)) * between(roll, -1, 1);
      const out = (v + noise - 0.6 * scrape * last) * Math.exp((at - i) / RATE / quick);
      last = v;
      return out;
    });
  });
  return { x: dead, starts };
}
/** The same chord is struck a little earlier too, either way: each string stops what it had when it is struck again. */
// TRLC-LINKS: REQ-SND-912
function again(scene: Scene, roll: Roll): Scene {
  const gap = between(roll, 0.11, 0.33);
  const times = new Map([...timesOf(scene, roll)].map(([s, t]) => [s, Math.max(0.005, t - gap)]));
  const before = movedTo(scene, times);
  const x = scene.x.map((now, k) => {
    const from = ((scene.starts.get(k) ?? BEFORE) - 0.003) * RATE;
    return now.map((v, i) => {
      const fade = Math.max(0, Math.min(1, (i - from) / 36));
      return v * fade + before.x[k][i] * (1 - fade);
    });
  });
  return { x, starts: scene.starts };
}
/** A straight line between two samples: another pitch by some cents, with the strum in its place. */
// TRLC-LINKS: REQ-SND-912
export function tuned(x: Float32Array, cents: number): Float32Array {
  const [rate, middle] = [2 ** (cents / 1200), BEFORE * RATE];
  return x.map((_, i) => {
    const at = middle + (i - middle) * rate;
    const k = Math.floor(at);
    return (x[k] ?? 0) * (k + 1 - at) + (x[k + 1] ?? 0) * (at - k);
  });
}
/** What a pick-up under the strings does to all of them: a comb, from near the bridge to near the neck. */
// TRLC-LINKS: REQ-SND-912
function pickedUp(x: Float32Array, roll: Roll): Float32Array {
  const [by, size] = [2 + roll(6), between(roll, -0.8, 0.8)];
  return x.map((v, i) => v + size * (x[i - by] ?? 0));
}
/** All strings together as another guitar and another input would give them: strings of other strength, another tone
 *  and pitch, hum, noise, and an input that is too loud. */
// TRLC-LINKS: REQ-SND-912
function changed({ x }: Scene, roll: Roll): Float32Array {
  const gains = x.map(() => 10 ** (between(roll, -5, 5) / 20));
  const tilt = between(roll, -0.6, 0.6);
  const plain = x[0].map((_, i) => x.reduce((sum, s, k) => sum + gains[k] * (s[i] + tilt * (s[i - 1] ?? 0)), 0));
  const coloured = roll(2) ? pickedUp(plain, roll) : plain;
  const mix = roll(2) ? tuned(coloured, between(roll, -20, 20)) : coloured;
  const top = mix.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const [noise, hum] = [top * 10 ** between(roll, -4.5, -1.4), top * 10 ** between(roll, -4, -1.2)];
  const w = (2 * Math.PI * (roll(2) ? 50 : 60)) / RATE;
  const buzz = (i: number) => Math.sin(w * i) + 0.5 * Math.sin(3 * w * i) + 0.3 * Math.sin(5 * w * i);
  const full = roll(4) ? Number.POSITIVE_INFINITY : top * between(roll, 0.35, 1);
  return mix.map((v, i) => Math.max(-full, Math.min(full, v + noise * between(roll, -1, 1) + hum * buzz(i))));
}
const mixed = ({ x }: Scene): Float32Array => x[0].map((_, i) => x.reduce((sum, s) => sum + s[i], 0));

/** What strokes.py is told about each sample, in this order; NaN where it is not known. Times in ms from the moment that is asked about. */
export const ANSWERS = ["there", "way", "damped", "first", "middle", "spread", "strings", "natural", "player"] as const;
type Answers = Record<(typeof ANSWERS)[number], number>;

// TRLC-LINKS: REQ-SND-912
function answersOf({ starts }: Scene, natural: boolean): Omit<Answers, "there" | "player" | "damped"> {
  const { order, spread } = orderOf(starts);
  const times = [...starts.values()];
  const [first, last] = [Math.min(...times), Math.max(...times)];
  return {
    ...{ way: !natural || isClear(starts) ? Number(order > 0) : Number.NaN, natural: Number(natural) },
    ...{ first: 1000 * first, middle: 500 * (first + last), spread: 1000 * spread, strings: starts.size },
  };
}

// --- the files ---
// TRLC-LINKS: REQ-SND-912
function writer(out: string, part: string) {
  const [shapes, rest] = ["u8", "f32"].map((kind) => openSync(join(out, `strokes-${part}.${kind}`), "w"));
  let count = 0;
  return {
    // TRLC-LINKS: REQ-SND-912
    put(x: Float32Array, { at, chord }: { at: number; chord: Struck[] }, a: Answers): void {
      const f = figuresAt(risesOf(x, { at: at - (LEAD * HOP) / RATE, frames: FRAMES }, chord), 0);
      writeSync(
        shapes,
        Uint8Array.from([...f.rises, ...f.bands], (v) => Math.round(255 * v)),
      );
      const answers = ANSWERS.map((k) => (["first", "middle"].includes(k) ? a[k] - 1000 * at : a[k]));
      writeSync(rest, Float32Array.from([...f.about, ...f.levels, ...answers]));
      count++;
    },
    // TRLC-LINKS: REQ-SND-912
    close(): number {
      closeSync(shapes);
      closeSync(rest);
      return count;
    },
  };
}
type Writer = ReturnType<typeof writer>;
interface Job {
  file: Writer;
  chord: Struck[];
  player: number;
  roll: Roll;
  /** Other strikes, in seconds of the scene. */
  others: number[];
}
/** The strum itself, and a moment near it at which there is none. */
// TRLC-LINKS: REQ-SND-912
function learn(
  j: Job,
  { x, scene }: { x: Float32Array; scene: Scene },
  more: { natural: boolean; damped: boolean },
): void {
  const a = { ...answersOf(scene, more.natural), damped: Number(more.damped), player: j.player };
  const known = more.damped ? { ...a, way: Number.NaN } : a;
  const first = a.first / 1000;
  j.file.put(x, { at: first + between(j.roll, -NEAR, NEAR), chord: j.chord }, { ...known, there: 1 });
  if (j.roll(EMPTY)) return;
  const far = first + (j.roll(2) ? between(j.roll, FAR, 0.3) : -between(j.roll, FAR, 0.15));
  if (j.others.some((o) => Math.abs(o - far) < 2 * FAR)) return;
  j.file.put(x, { at: far, chord: j.chord }, { ...known, there: 0, way: Number.NaN, damped: Number.NaN });
}
interface Source {
  r: Recording;
  x: Float32Array[];
  i: number;
  starts: Starts;
}
// TRLC-LINKS: REQ-SND-912
function learnFrom({ r, x, i, starts }: Source, copies: number, file: Writer): void {
  const e = r.events[i];
  const scene = sceneOf(x, e, starts);
  const others = r.events.filter((o) => o !== e).map((o) => o.at - e.at + BEFORE);
  const roll = dice(`${r.name} ${i}`);
  const j = { file, chord: chordOf(r, i), player: Number(r.name.slice(0, 2)), roll, others };
  const real = { x: mixed(scene), scene };
  learn(j, real, { natural: true, damped: false });
  learn(j, real, { natural: true, damped: false });
  for (let n = 0; n < copies; n++) {
    const alone = movedTo(scene, timesOf(scene, roll));
    const moved = roll(2) ? again(alone, roll) : alone;
    const dead = n % 4 === 3;
    const made = dead ? damped(moved, roll) : moved;
    learn(j, { x: changed(made, roll), scene: made }, { natural: false, damped: dead });
  }
}
/** The times of the strings by their number. */
// TRLC-LINKS: REQ-SND-912
export function timesIn(starts: Starts): Map<number, number> {
  return new Map(Object.entries(starts).map(([s, t]) => [Number(s), t]));
}
// TRLC-LINKS: REQ-SND-912
function main([folder, strums, out, copies, part = "0", parts = "1"]: string[]): void {
  const starts = JSON.parse(readFileSync(strums, "utf8")) as Record<string, (Starts | null)[]>;
  const file = writer(out, part);
  const chosen = recordings(folder).filter((r) => r.name in starts);
  for (const r of chosen.filter((_, n) => n % Number(parts) === Number(part))) {
    const x = strings(folder, r);
    starts[r.name].forEach((s, i) => {
      if (s && Object.keys(s).length > 2) learnFrom({ r, x, i, starts: s }, Number(copies), file);
    });
  }
  console.log(`${file.close()} samples`);
}
if (process.argv[1]?.endsWith("strokes.ts")) main(process.argv.slice(2));
