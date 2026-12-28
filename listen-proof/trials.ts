// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Questions to the checker with known answers, from recordings of guitars: the chord that was played, and
// the likeliest mistakes. A mistake is made by asking for another note than the one that was played, or by
// taking the sound of one string away; so every sound is a real one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RATE, slower } from "../src/lib/practice/spectrum.ts";

/** The note and the string. */
type Struck = [number, number];
export interface Attack {
  at: number;
  next: number;
  /** Seconds from the first string to the last. */
  last: number;
  notes: Struck[];
  ringing: Struck[];
}
export interface Recording {
  name: string;
  kind: string;
  use: "learn" | "proof" | "final";
  channels: number;
  events: Attack[];
}
export interface Trial {
  kind: string;
  /** What the song asks for. */
  asked: number[];
  /** The notes of it that were not struck. */
  wrong: number[];
  /** A string whose sound is taken away. */
  without: number | null;
}
const OPEN = [40, 45, 50, 55, 59, 64];

// TRLC-LINKS: REQ-SND-912
export function recordings(folder: string): Recording[] {
  const names = readdirSync(folder).filter((n) => n.endsWith(".json"));
  return names.sort().map((n) => JSON.parse(readFileSync(join(folder, n), "utf8")) as Recording);
}
/** The strings of a recording at 12 kHz. */
// TRLC-LINKS: REQ-SND-912
export function strings(folder: string, r: Recording): Float32Array[] {
  const raw = readFileSync(join(folder, `${r.name}.s16`));
  const all = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const n = all.length / r.channels;
  return Array.from({ length: r.channels }, (_, c) =>
    slower(Float32Array.from({ length: n }, (_, i) => all[i * r.channels + c] / 32768)),
  );
}
/** All strings together, or all but one; each mix is made once. */
// TRLC-LINKS: REQ-SND-912
export function mixer(parts: Float32Array[]): (without?: number | null) => Float32Array {
  const made = new Map<number | null, Float32Array>();
  return (without = null) => {
    const kept = parts.filter((_, s) => s !== without);
    const mix = made.get(without) ?? kept[0].map((_, i) => kept.reduce((sum, x) => sum + x[i], 0));
    made.set(without, mix);
    return mix;
  };
}

/** Always the same numbers for the same name. */
// TRLC-LINKS: REQ-SND-912
export function dice(name: string): (n: number) => number {
  let s = [...name].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5);
  return (n) => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) % n;
  };
}
const pitches = (notes: Struck[]): number[] => [...new Set(notes.map(([p]) => p))];
/** The interval above the lowest note, within an octave. */
const above = (p: number, all: number[]): number => (p - Math.min(...all) + 120) % 12;

interface Scene {
  e: Attack;
  played: number[];
  /** Everything that sounds: a mistake must not ask for it. */
  sounding: Set<number>;
  following: Attack | undefined;
  separate: boolean;
  roll: (n: number) => number;
}
type Maker = (s: Scene) => Trial | null;
/** From the note that was played to the one that is asked for. */
type Move = [number, number];
// TRLC-LINKS: REQ-SND-912
function instead(s: Scene, kind: string, [from, to]: Move): Trial | null {
  if (s.sounding.has(to) || to < 40 || to > 88) return null;
  return { kind, asked: s.played.map((p) => (p === from ? to : p)), wrong: [to], without: null };
}
const oneOf = (s: Scene): number => s.played[s.roll(s.played.length)];
const eitherWay = (s: Scene): number => (s.roll(2) ? 1 : -1);

const CHORD: Maker[] = [
  (s) => instead(s, "one finger a fret off", by(oneOf(s), eitherWay(s))),
  (s) => {
    const third = s.played.find((p) => [3, 4].includes(above(p, s.played)));
    if (third === undefined) return null;
    return instead(s, "major for minor", by(third, above(third, s.played) === 3 ? 1 : -1));
  },
  (s) => {
    if (!s.separate) return null;
    const [pitch, string] = s.e.notes[s.roll(s.e.notes.length)];
    if (s.e.notes.filter(([p]) => p === pitch).length > 1) return null;
    return { kind: "one string muted", asked: s.played, wrong: [pitch], without: string };
  },
  (s) => {
    const free = OPEN.map((open) => open + s.roll(5)).filter((p) => !s.sounding.has(p));
    if (s.separate || !free.length) return null;
    const missed = free[s.roll(free.length)];
    return { kind: "one string left out", asked: [...s.played, missed], wrong: [missed], without: null };
  },
  (s) => {
    const asked = s.following ? pitches(s.following.notes) : [];
    const wrong = asked.filter((p) => !s.sounding.has(p));
    return asked.length > 2 && wrong.length > 1 ? { kind: "the other chord", asked, wrong, without: null } : null;
  },
];
// TRLC-LINKS: REQ-SND-912
function by(from: number, steps: number): Move {
  return [from, from + steps];
}
const SINGLE: Maker[] = [
  (s) => instead(s, "a semitone off", by(s.played[0], eitherWay(s))),
  (s) => instead(s, "an octave off", by(s.played[0], 12 * eitherWay(s))),
  (s) => {
    const open = OPEN.indexOf(s.played[0]);
    if (open < 0) return null;
    return instead(s, "the open string beside it", [s.played[0], OPEN[open ? open - 1 : 1] + 1 + s.roll(4)]);
  },
];
/** The questions about one attack, the right one first. */
// TRLC-LINKS: REQ-SND-912
export function trials(r: Recording, i: number, roll: (n: number) => number): Trial[] {
  const e = r.events[i];
  const played = pitches(e.notes);
  const sounding = new Set([...played, ...pitches(e.ringing)]);
  const scene = { e, played, sounding, following: r.events[i + 1], separate: r.channels > 1, roll };
  const right: Trial = { kind: "right", asked: played, wrong: [], without: null };
  const makers = played.length > 1 ? CHORD : SINGLE;
  return [right, ...makers.map((m) => m(scene)).filter((t) => t !== null)];
}
/** The recording holds enough of the signal before and after. */
// TRLC-LINKS: REQ-SND-912
export function complete(x: Float32Array, e: Attack): boolean {
  return e.at > 0.15 && e.at + 0.35 < x.length / RATE && e.next - e.at > 0.12;
}
