// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A player whose every stroke is known: real strums of the recordings, each string moved to its own time, put one after
// the other in a strumming pattern, with the mistakes that are asked for. The sound is real; the hand is not.
import { grouped } from "../src/lib/practice/group.ts";
import type { Pattern, Stroke, Way } from "../src/lib/practice/pattern.ts";
import type { Struck } from "../src/lib/practice/rises.ts";
import { RATE } from "../src/lib/practice/spectrum.ts";
import { chordOf, damped, movedTo, type Scene, type Starts, sceneOf } from "./strokes.ts";
import { dice, type Recording } from "./trials.ts";

const BEFORE = 0.35; // seconds of a scene before its strum
export type Mistake = "none" | "missing" | "extra" | "other way" | "not damped" | "no accent";
export interface Plan {
  pattern: Pattern;
  bpm: number;
  /** Seconds from the first string of a strum to the last. */
  spread: number;
  rounds: number;
  mistake: Mistake;
  /** The step where it happens. */
  step: number;
  /** The only round in which it happens; null for all of them. */
  only: number | null;
}
/** A strum to play with, and the chord that it is. */
export interface Take {
  scene: Scene;
  chord: Struck[];
  name: string;
}
const ALONE = 0.45; // seconds until the next strike
const LET_GO = 0.08; // seconds in which the chord is let go, before the next strike of the recording or its end
/** The strum alone: without what the player of the recording did next. */
// TRLC-LINKS: REQ-SND-912
function alone({ x, starts }: Scene, next: number): Scene {
  const end = Math.min(x[0].length, Math.round((BEFORE + next - 0.04) * RATE));
  const fade = (i: number) => Math.min(1, Math.max(0, (end - i) / (LET_GO * RATE)));
  return { x: x.map((s) => s.map((v, i) => v * fade(i) ** 2)), starts };
}
const VARIED = 3; // strums that a hand needs to vary
/** The strums of one player with the same chord, whichever way they went, where there are enough of them. */
// TRLC-LINKS: REQ-SND-912
export function handsOf(takes: Take[]): Take[][] {
  const groups = grouped(takes, (t) => t.chord.map((note) => note.join("@")).join(" "));
  return [...groups.values()].filter((g) => g.length >= VARIED);
}
/** Strums of at least four strings with nothing after them for a while. */
// TRLC-LINKS: REQ-SND-912
export function takesOf(r: Recording, x: Float32Array[], starts: (Starts | null)[]): Take[] {
  return r.events.flatMap((e, i): Take[] => {
    const s = starts[i];
    if (!s || Object.keys(s).length < 4 || e.next - e.at < ALONE) return [];
    const ringing = new Set(e.ringing.map(([, string]) => string));
    if (e.notes.some(([, string]) => ringing.has(string)) || ringing.size) return [];
    return [{ scene: alone(sceneOf(x, e, s), e.next - e.at), chord: chordOf(r, i), name: `${r.name} ${i}` }];
  });
}
export interface PlayedStroke {
  /** Seconds from the start of the first round; the middle of the strum. */
  at: number;
  step: number;
  way: Way;
  muted: boolean;
}
export interface Performance {
  x: Float32Array;
  strokes: PlayedStroke[];
}
type Roll = (n: number) => number;
const UNEVEN = 0.012; // seconds off the beat at the most
const ACCENT = 10 ** (6 / 20);

const WRONG: Record<Mistake, (due: Stroke) => Stroke | null> = {
  none: (due) => due,
  extra: (due) => due,
  "no accent": (due) => due,
  missing: () => null,
  "other way": (due) => ({ ...due, way: due.way === "up" ? "down" : "up" }),
  "not damped": (due) => ({ ...due, muted: false }),
};
/** Is this the stroke that goes wrong? */
// TRLC-LINKS: REQ-SND-912
function goesWrong({ pattern, step, only }: Plan, i: number): boolean {
  const size = pattern.strokes.length;
  return i % size === step && (only ?? Math.floor(i / size)) === Math.floor(i / size);
}
/** What the hand really does at a step. */
// TRLC-LINKS: REQ-SND-912
function strokeAt(plan: Plan, i: number): Stroke | null {
  const due = plan.pattern.strokes[i % plan.pattern.strokes.length];
  if (plan.mistake === "no accent") return due && { ...due, accent: false };
  if (!goesWrong(plan, i)) return due;
  if (plan.mistake === "extra") return { way: i % 2 ? "up" : "down", muted: false, accent: false };
  return due && WRONG[plan.mistake](due);
}
/** The strings of a stroke at their times: an up stroke often leaves out the lowest one. */
// TRLC-LINKS: REQ-SND-912
function struck(t: Take, { spread, way }: { spread: number; way: Way }, roll: Roll): Scene {
  const all = [...t.scene.starts.keys()].sort((a, b) => a - b);
  const used = way === "up" && all.length > 4 && roll(2) ? all.slice(1) : all;
  const [low, high] = [used[0], used.at(-1)!];
  const times = new Map(used.map((s) => [s, BEFORE + (spread * (way === "down" ? s - low : high - s)) / (high - low)]));
  const scene = {
    x: t.scene.x.map((s, k) => (used.includes(k) ? s : new Float32Array(s.length))),
    starts: t.scene.starts,
  };
  return movedTo(scene, times);
}
/** Adds a stroke whose middle is at `at`; a string that is struck again stops what it had. */
// TRLC-LINKS: REQ-SND-912
function add(strings: Float32Array[], scene: Scene, { at, gain }: { at: number; gain: number }): void {
  const times = [...scene.starts.values()];
  const offset = Math.round((at - (Math.min(...times) + Math.max(...times)) / 2) * RATE);
  for (const [s, start] of scene.starts) {
    const first = Math.round((start - 0.003) * RATE);
    const to = strings[s];
    for (let i = Math.max(0, first + offset); i < to.length; i++) {
      const fresh = scene.x[s][i - offset] ?? 0;
      const fade = Math.max(0, 1 - (i - first - offset) / 36);
      to[i] = to[i] * fade + gain * fresh * (1 - fade);
    }
  }
}
/** `lead` seconds of silence, the rounds, and a second more. The strums of the hand take turns, so that a step gets
 *  another one in each round. */
// TRLC-LINKS: REQ-SND-912
export function perform(hand: Take[], plan: Plan, lead: number): Performance {
  const { pattern, bpm, spread, rounds } = plan;
  const roll = dice(`${hand[0].name} ${pattern.id} ${bpm} ${spread} ${plan.mistake}`);
  const step = 60 / bpm / pattern.steps;
  const steps = rounds * pattern.strokes.length;
  const strings = hand[0].scene.x.map(() => new Float32Array(Math.round((lead + steps * step + 1) * RATE)));
  const strokes: PlayedStroke[] = [];
  for (let i = 0; i < steps; i++) {
    const s = strokeAt(plan, i);
    if (!s) continue;
    const at = i * step + (UNEVEN * (roll(2001) - 1000)) / 1000;
    const t = hand[(i + Math.floor(i / pattern.strokes.length)) % hand.length];
    const scene = struck(t, { spread, way: s.way }, roll);
    add(strings, s.muted ? damped(scene, roll) : scene, { at: lead + at, gain: s.accent ? ACCENT : 1 });
    strokes.push({ at, step: i % pattern.strokes.length, way: s.way, muted: s.muted });
  }
  const mix = strings[0].map((_, i) => strings.reduce((sum, s) => sum + s[i], 0) + 1e-4 * (roll(2001) / 1000 - 1));
  const top = mix.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  return { x: mix.map((v) => (0.5 * v) / top), strokes };
}
