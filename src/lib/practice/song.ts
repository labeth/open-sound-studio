// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A song to practise: our own file, small enough to write by hand (docs/practice-mode.md, section 2).
import { nameOfNotes, textOf } from "./chords.ts";
import type { Stroke } from "./pattern.ts";

/** Frets from the lowest string to the highest, "x" for a string that is not played; "x-10-12-12-x-x" above fret 9. */
type Frets = string;
type GuitarEvent = [at: number, length: number, frets: Frets];
/** The hand and its fingers from the lowest key to the highest ("L51"), and the keys ("C3+G3"). */
type KeysEvent = [at: number, length: number, fingers: string, keys: string];
interface PartHead {
  id: string;
  name: string;
  /** 1 easy to 5 hard. */
  level: number;
}
export interface SongFile {
  format: 1;
  title: string;
  origin: string;
  arrangement: string;
  license: string;
  key: string;
  /** Beats in a minute, and in a bar. */
  tempo: number;
  beats: number;
  /** The beat from which a chord counts; without them the names come from the notes. */
  chords?: [at: number, name: string][];
  /** Name, first bar, and the bar after the last. */
  sections: [name: string, from: number, to: number][];
  /** The finger on each string, for shapes that a player may not know. */
  fingers: Record<Frets, string>;
  parts: (
    | (PartHead & { instrument: "guitar"; events: GuitarEvent[] })
    | (PartHead & { instrument: "keys"; events: KeysEvent[] })
  )[];
}

export interface Note {
  pitch: number;
  /** Guitar: 0 for the lowest string, and the fret. */
  string?: number;
  fret?: number;
  /** Keyboard. */
  hand?: "L" | "R";
  finger?: number;
}
/** What is due at one moment. */
export interface Due {
  /** In beats from the start. */
  at: number;
  length: number;
  notes: Note[];
  /** With a strumming pattern: what the hand does. */
  stroke?: Stroke;
}
export interface Part {
  id: string;
  name: string;
  level: number;
  instrument: "guitar" | "keys";
  dues: Due[];
}
export interface Song {
  title: string;
  origin: string;
  key: string;
  tempo: number;
  beats: number;
  bars: number;
  chords: { at: number; name: string }[];
  sections: { name: string; from: number; to: number }[];
  fingers: Record<Frets, string>;
  parts: Part[];
}

/** The strings in words, the lowest first. */
export const STRINGS = ["low E", "A", "D", "G", "B", "high E"];
export const TUNING = [40, 45, 50, 55, 59, 64];
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SIGNS: Record<string, number> = { "": 0, "#": 1, b: -1 };

/** The fret on each string, null where it is not played. */
// TRLC-LINKS: REQ-SND-900
export function fretsOf(shape: Frets): (number | null)[] {
  const strings = shape.includes("-") ? shape.split("-") : [...shape];
  if (strings.length !== TUNING.length || strings.some((s) => !/^(x|\d+)$/.test(s)))
    throw new Error(`"${shape}" does not give a fret or an x for each of the six strings.`);
  return strings.map((s) => (s === "x" ? null : Number(s)));
}
// TRLC-LINKS: REQ-SND-900
function fretted(shape: Frets): Note[] {
  return fretsOf(shape).flatMap((fret, string) =>
    fret === null ? [] : [{ pitch: TUNING[string] + fret, string, fret }],
  );
}
// TRLC-LINKS: REQ-SND-900
export function pitchOf(key: string): number {
  const [, step, sign, octave] = /^([A-G])(#|b|)(\d)$/.exec(key) ?? [];
  if (!step) throw new Error(`"${key}" is not the name of a key, such as C4 or F#3.`);
  return 12 * (Number(octave) + 1) + STEPS[step] + SIGNS[sign];
}
// TRLC-LINKS: REQ-SND-900
function pressed(fingers: string, keys: string): Note[] {
  const [hand, ...f] = fingers;
  if (hand !== "L" && hand !== "R") throw new Error(`"${fingers}" does not begin with L or R for the hand.`);
  return keys.split("+").map((k, i) => ({ pitch: pitchOf(k), hand, finger: Number(f[i]) || undefined }));
}
/** What begins at the same moment is due together; the longest note says how long. */
// TRLC-LINKS: REQ-SND-900
function gathered(dues: Due[]): Due[] {
  const byBeat = new Map<number, Due>();
  for (const d of dues) {
    const same = byBeat.get(d.at);
    if (same) Object.assign(same, { notes: [...same.notes, ...d.notes], length: Math.max(same.length, d.length) });
    else byBeat.set(d.at, { ...d });
  }
  return [...byBeat.values()].sort((a, b) => a.at - b.at);
}
// TRLC-LINKS: REQ-SND-900
function partOf(p: SongFile["parts"][number]): Part {
  const dues =
    p.instrument === "guitar"
      ? p.events.map(([at, length, frets]) => ({ at, length, notes: fretted(frets) }))
      : p.events.map(([at, length, fingers, keys]) => ({ at, length, notes: pressed(fingers, keys) }));
  if (!dues.length) throw new Error(`The part "${p.name}" has no notes.`);
  if (dues.some((d) => !(d.at >= 0 && d.length > 0)))
    throw new Error(`A note of "${p.name}" has no place or no length.`);
  return { id: p.id, name: p.name, level: p.level, instrument: p.instrument, dues: gathered(dues) };
}
/** The chord of each bar by its notes, for a song that brings no names. */
// TRLC-LINKS: REQ-SND-913
export function namedChords(dues: Due[], beats: number, bars: number): { at: number; name: string }[] {
  const found = Array.from({ length: bars }, (_, bar) => {
    const inside = dues.filter((d) => d.at < (bar + 1) * beats && d.at + d.length > bar * beats);
    const name = nameOfNotes(inside.flatMap((d) => d.notes.map((n) => n.pitch)));
    return name && { at: bar * beats, name: textOf(name) };
  }).filter((c) => c !== null);
  return found.filter((c, i) => c.name !== found[i - 1]?.name);
}
// TRLC-LINKS: REQ-SND-900
export function readSong(f: SongFile): Song {
  if (f.format !== 1) throw new Error("This song was written for another version of the studio.");
  if (!(f.tempo > 0 && f.beats > 0)) throw new Error("The song has no tempo or no number of beats in a bar.");
  const parts = f.parts.map(partOf);
  const bars = Math.ceil(Math.max(...parts.flatMap((p) => p.dues.map((d) => d.at + d.length))) / f.beats);
  const { title, origin, key, tempo, beats, fingers } = f;
  const fullest = parts.flatMap((p) => p.dues);
  return {
    ...{ title, origin, key, tempo, beats, bars, fingers, parts },
    chords: f.chords?.map(([at, name]) => ({ at, name })) ?? namedChords(fullest, beats, bars),
    sections: f.sections.map(([name, from, to]) => ({ name, from, to })),
  };
}

/** How much of the arrangement is played. */
export type Fullness = "beats" | "strums" | "full";
const FIRST = 1e-6;
/** An easier version: only the first beat of each bar, or only whole beats, with the longer notes they leave. */
// TRLC-LINKS: REQ-SND-903
export function easier(dues: Due[], how: Fullness, beats: number): Due[] {
  const every = { beats, strums: 1, full: 0 }[how];
  if (!every) return dues;
  const kept = dues.filter((d) => d.at % every < FIRST);
  return kept.map((d, i) => ({ ...d, length: Math.min(every, (kept[i + 1]?.at ?? d.at + d.length) - d.at) }));
}
