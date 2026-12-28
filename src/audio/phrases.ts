// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Test material, all generated here: plucked strings, a small drum machine, noise and sweeps for the
// input, and note patterns for instruments. Deterministic, so renders can be compared.
import type { DrumSetup } from "../lib/preset.ts";
import type { Phrase, TimedNote } from "./messages.ts";

export const SR = 48000;
export type SourceId =
  | "riff"
  | "chords"
  | "lead"
  | "low"
  | "bass"
  | "beat"
  | "noise"
  | "sweep"
  | "tone"
  | "arp"
  | "pads"
  | "line"
  | "groove"
  | "pattern"
  | "file"
  | "live"
  | "hands";

export interface SourceDef {
  id: SourceId;
  name: string;
  kind: "audio" | "notes" | "file" | "live" | "hands";
  hint: string;
  /** Several strings at once, or none: a sound that follows one string cannot follow it. */
  several?: boolean;
}
export const SOURCES: SourceDef[] = [
  { id: "riff", name: "Guitar riff", kind: "audio", hint: "Low fifths, muted and open", several: true },
  { id: "chords", name: "Guitar chords", kind: "audio", hint: "Open strummed chords", several: true },
  { id: "lead", name: "Guitar lead", kind: "audio", hint: "Single notes with bends" },
  { id: "low", name: "Guitar low notes", kind: "audio", hint: "Single notes that are drums: snare, hats, toms" },
  { id: "bass", name: "Bass line", kind: "audio", hint: "Fingered line down to low E" },
  { id: "beat", name: "Drum loop", kind: "audio", hint: "Kick, snare and hats", several: true },
  { id: "noise", name: "Pink noise", kind: "audio", hint: "Shows the frequency response", several: true },
  { id: "sweep", name: "Sine sweep", kind: "audio", hint: "20 Hz to 20 kHz in 8 s" },
  { id: "tone", name: "Sine 220 Hz", kind: "audio", hint: "Shows added harmonics" },
  { id: "arp", name: "Arpeggio", kind: "notes", hint: "Broken chords, two octaves" },
  { id: "pads", name: "Held chords", kind: "notes", hint: "Slow four-note chords" },
  { id: "line", name: "Bass notes", kind: "notes", hint: "Low single notes" },
  { id: "groove", name: "Drum pattern", kind: "notes", hint: "One bar on the General MIDI keys" },
  { id: "pattern", name: "This pattern", kind: "notes", hint: "The pattern of this preset, as the unit plays it" },
  { id: "file", name: "Audio file", kind: "file", hint: "Your own recording, looped" },
  { id: "live", name: "Live input", kind: "live", hint: "Your audio interface" },
  { id: "hands", name: "Keyboard only", kind: "hands", hint: "Play it yourself" },
];

// TRLC-LINKS: REQ-SND-711
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}
// TRLC-LINKS: REQ-SND-711
function hz(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

interface Pluck {
  at: number;
  note: number;
  len: number;
  vel?: number;
  /** 0 open .. 1 palm muted. */
  mute?: number;
  /** Bend up in semitones over the first part of the note. */
  bend?: number;
}

/** A looped delay line with a fractional read position. */
class Line {
  private static readonly SIZE = 4096;
  private readonly x = new Float32Array(Line.SIZE);
  private w: number;
  // TRLC-LINKS: REQ-SND-711
  constructor(start: Float32Array) {
    this.x.set(start);
    this.w = start.length;
  }
  // TRLC-LINKS: REQ-SND-711
  read(delay: number): number {
    const at = this.w - delay + Line.SIZE;
    const k = Math.floor(at);
    const f = at - k;
    return this.x[k % Line.SIZE] * (1 - f) + this.x[(k + 1) % Line.SIZE] * f;
  }
  // TRLC-LINKS: REQ-SND-711
  write(v: number): void {
    this.x[this.w++ % Line.SIZE] = v;
  }
}
/** One period of the string just after the pick, an eighth of its length from the bridge. */
// TRLC-LINKS: REQ-SND-711
function excite(period: number, tone: number, rand: () => number): Float32Array {
  const n = Math.ceil(period);
  let lp = 0;
  const raw = Float32Array.from({ length: n }, () => (lp += (rand() * 2 - 1 - lp) * tone));
  const pick = Math.max(1, Math.round(n / 8));
  return raw.map((v, i) => v - 0.9 * raw[(i + n - pick) % n]);
}
/** Semitones above the note, `t` seconds after the pick: up in 0.16 s, then vibrato. */
// TRLC-LINKS: REQ-SND-711
function bendAt(t: number, up: number): number {
  if (!up) return 0;
  return up * Math.min(1, Math.max(0, (t - 0.12) / 0.16)) + (t > 0.5 ? 0.12 * Math.sin(2 * Math.PI * 5.4 * t) : 0);
}
interface Take {
  out: Float32Array;
  rand: () => number;
  /** 0 dark .. 1 bright. */
  bright: number;
}
const RELEASE = 2400;
/** A plucked string: a loop of one period with a loss filter (Karplus and Strong, 1983). */
// TRLC-LINKS: REQ-SND-711
function pluck(p: Pluck, take: Take): void {
  const { note, len, vel = 0.8, mute = 0, bend = 0 } = p;
  const start = Math.round(p.at * SR);
  const hold = Math.round(len * SR);
  const n = Math.min(hold + RELEASE, take.out.length - start);
  const period = SR / hz(note);
  const line = new Line(excite(period, take.bright * (0.4 + 0.6 * vel), take.rand));
  const t60 = mute > 0 ? 0.5 - 0.36 * mute : 5.5 - (note - 40) * 0.055;
  const loss = 10 ** ((-3 * period) / SR / t60);
  const damp = mute > 0 ? 0.35 : 0.12;
  let z = 0;
  let body = 0;
  for (let i = 0; i < n; i++) {
    const x = line.read(period / 2 ** (bendAt(i / SR, bend) / 12) - damp);
    z = x * (1 - damp) + z * damp;
    line.write(z * loss);
    body += (x - body) * 0.35;
    const off = Math.min(1, Math.max(0, 1 - (i - hold) / RELEASE));
    take.out[start + i] += (0.55 * x + 0.6 * body) * vel * off;
  }
}

/** The notes of a take; `seed` fixes the noise of the pick. */
// TRLC-LINKS: REQ-SND-711
function strings(notes: Pluck[], take: { seconds: number; bright: number; seed: number }): Float32Array {
  const out = new Float32Array(Math.round(take.seconds * SR));
  const rand = rng(take.seed);
  for (const n of notes) pluck(n, { out, rand, bright: take.bright });
  return level(out, 0.5);
}
// TRLC-LINKS: REQ-SND-711
function level(x: Float32Array, peak: number): Float32Array {
  let m = 1e-9;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}

// TRLC-LINKS: REQ-SND-711
function riff(): Float32Array {
  const e = 60 / 112 / 2;
  const pat: [number, number, number, number][] = [
    // step, root, length in steps, mute
    [0, 40, 1, 1],
    [1, 40, 1, 1],
    [2, 43, 2, 0],
    [4, 40, 1, 1],
    [5, 45, 2, 0],
    [7, 40, 1, 1],
    [8, 40, 1, 1],
    [9, 40, 1, 1],
    [10, 43, 1, 0],
    [11, 46, 1, 0],
    [12, 45, 3.6, 0],
    [16, 40, 1, 1],
    [17, 40, 1, 1],
    [18, 43, 2, 0],
    [20, 40, 1, 1],
    [21, 45, 2, 0],
    [23, 43, 1, 0],
    [24, 40, 7.4, 0],
  ];
  const n: Pluck[] = [];
  for (const [s, root, len, mute] of pat)
    [0, 7, 12].forEach((iv, k) =>
      n.push({ at: s * e + 0.004 * k, note: root + iv, len: len * e * 0.95, mute, vel: mute ? 0.7 : 0.85 }),
    );
  return strings(n, { seconds: 32 * e, bright: 0.75, seed: 11 });
}
// TRLC-LINKS: REQ-SND-711
function chords(): Float32Array {
  const shapes = [
    [40, 47, 52, 55, 59, 64],
    [43, 47, 50, 55, 59, 67],
    [45, 52, 57, 60, 64],
    [48, 52, 55, 60, 64],
  ];
  const beat = 60 / 92;
  const n: Pluck[] = [];
  shapes.forEach((sh, b) => {
    for (const [at, down, vel, len] of [
      [0, 1, 0.8, 0.98],
      [1, 1, 0.6, 0.48],
      [1.5, 0, 0.5, 0.46],
    ]) {
      const order = down ? sh : [...sh].reverse();
      order.forEach((note, k) =>
        n.push({ at: (2 * b + at) * beat + k * 0.011, note, len: len * beat, vel: vel * (1 - 0.04 * k) }),
      );
    }
  });
  return strings(n, { seconds: 8 * beat, bright: 0.85, seed: 12 });
}
// TRLC-LINKS: REQ-SND-711
function lead(): Float32Array {
  const q = 60 / 96;
  const mel: [number, number, number, number][] = [
    [0, 64, 0.5, 0],
    [0.5, 67, 0.5, 0],
    [1, 69, 1.4, 2],
    [2.5, 67, 0.5, 0],
    [3, 64, 1, 0],
    [4, 62, 0.5, 0],
    [4.5, 64, 0.5, 0],
    [5, 67, 0.5, 0],
    [5.5, 69, 0.5, 0],
    [6, 74, 2, 2],
    [8, 76, 0.5, 0],
    [8.5, 74, 0.5, 0],
    [9, 72, 0.5, 0],
    [9.5, 69, 0.5, 0],
    [10, 67, 1.9, 0],
  ];
  return strings(
    mel.map(([at, note, len, bend]) => ({ at: at * q, note, len: len * q * 0.97, bend, vel: 0.8 })),
    { seconds: 12 * q, bright: 0.8, seed: 13 },
  );
}
/** Notes that are a snare, hats, toms and a cymbal in General MIDI. */
// TRLC-LINKS: REQ-SND-711, REQ-SND-788
function low(): Float32Array {
  const e = 60 / 100 / 2;
  const line = [49, 42, 40, 42, 42, 46, 40, 42, 42, 42, 40, 42, 48, 47, 45, 43];
  return strings(
    line.map((note, i) => ({ at: i * e, note, len: 0.9 * e, vel: 0.85 })),
    { seconds: line.length * e, bright: 0.6, seed: 17 },
  );
}
// TRLC-LINKS: REQ-SND-711
function bass(): Float32Array {
  const e = 60 / 104 / 2;
  const pat: [number, number, number][] = [
    [0, 28, 2],
    [3, 28, 1],
    [4, 31, 1.6],
    [6, 33, 1.6],
    [8, 28, 1],
    [10, 35, 1],
    [11, 33, 1],
    [12, 31, 2],
    [14, 30, 1.8],
    [16, 28, 2],
    [19, 40, 0.6],
    [20, 28, 1],
    [22, 26 + 12, 1.6],
    [24, 33, 3],
    [27, 35, 1],
    [28, 36, 1.6],
    [30, 35, 1.8],
  ];
  return strings(
    pat.map(([s, note, l]) => ({ at: s * e, note, len: l * e, vel: 0.9 })),
    { seconds: 32 * e, bright: 0.4, seed: 14 },
  );
}
// TRLC-LINKS: REQ-SND-711
function beat(): Float32Array {
  const st = 60 / 108 / 4;
  const out = new Float32Array(Math.round(32 * st * SR));
  const r = rng(15);
  const add = (at: number, len: number, f: (t: number) => number) => {
    const s = Math.round(at * SR);
    for (let i = 0; i < len * SR && s + i < out.length; i++) out[s + i] += f(i / SR);
  };
  for (const s of [0, 7, 10, 16, 22, 23, 26])
    add(s * st, 0.4, (t) => 0.95 * Math.exp(-t * 11) * Math.sin(2 * Math.PI * (48 * t - 3.4 * Math.exp(-t * 32))));
  for (const s of [4, 12, 20, 28]) {
    let z = 0;
    add(s * st, 0.3, (t) => {
      const w = r() * 2 - 1;
      z += (w - z) * 0.5;
      return 0.5 * Math.exp(-t * 17) * (w - 0.4 * z) + 0.45 * Math.exp(-t * 24) * Math.sin(2 * Math.PI * 188 * t);
    });
  }
  for (let s = 0; s < 32; s += 2) {
    let z = 0;
    const open = s % 16 === 14;
    add(s * st, open ? 0.3 : 0.07, (t) => {
      const w = r() * 2 - 1;
      z += (w - z) * 0.75;
      return (s % 4 ? 0.16 : 0.24) * Math.exp(-t * (open ? 9 : 55)) * (w - z) * 1.6;
    });
  }
  return level(out, 0.7);
}
// TRLC-LINKS: REQ-SND-711
function noise(): Float32Array {
  const r = rng(16);
  const b = [0, 0, 0];
  return level(
    Float32Array.from({ length: 6 * SR }, () => {
      const w = r() * 2 - 1;
      b[0] = 0.99765 * b[0] + w * 0.099046;
      b[1] = 0.963 * b[1] + w * 0.2965164;
      b[2] = 0.57 * b[2] + w * 1.0526913;
      return b[0] + b[1] + b[2] + w * 0.1848;
    }),
    0.5,
  );
}
// TRLC-LINKS: REQ-SND-711
function sweep(): Float32Array {
  const T = 8;
  const k = Math.log(1000);
  return Float32Array.from({ length: T * SR }, (_, i) => {
    const t = i / SR;
    const edge = Math.min(1, t / 0.02, (T - t) / 0.02);
    return 0.4 * edge * Math.sin(((2 * Math.PI * 20 * T) / k) * (Math.exp((t / T) * k) - 1));
  });
}
// TRLC-LINKS: REQ-SND-711
function tone() {
  return Float32Array.from({ length: SR * 2 }, (_, i) => 0.35 * Math.sin((2 * Math.PI * 220 * i) / SR));
}

// TRLC-LINKS: REQ-SND-711
function notes(seconds: number, list: [number, number, number, number][]): Phrase {
  const ev: TimedNote[] = [];
  for (const [at, note, len, vel] of list) {
    ev.push({ at: Math.round(at * SR), e: { t: "on", note, vel } });
    ev.push({ at: Math.round((at + len) * SR), e: { t: "off", note } });
  }
  ev.sort((a, b) => a.at - b.at || (a.e.t === "off" ? -1 : 1));
  return { t: "notes", length: Math.ceil((seconds * SR) / 32) * 32, events: ev };
}
// TRLC-LINKS: REQ-SND-711
function arp(): Phrase {
  const s = 60 / 112 / 4;
  const ch = [
    [45, 57, 60, 64, 69, 72],
    [41, 57, 60, 65, 69, 72],
    [48, 55, 60, 64, 67, 72],
    [43, 55, 59, 62, 67, 71],
  ];
  const order = [0, 2, 3, 4, 5, 4, 3, 2];
  return notes(
    64 * s,
    Array.from({ length: 64 }, (_, i) => [i * s, ch[i >> 4][order[i % 8]], s * 0.9, i % 4 ? 0.55 : 0.85]),
  );
}
// TRLC-LINKS: REQ-SND-711
function pads(): Phrase {
  const ch = [
    [45, 60, 64, 71],
    [41, 57, 64, 69],
    [48, 55, 64, 71],
    [43, 59, 62, 69],
  ];
  return notes(
    10,
    ch.flatMap((c, i) => c.map((n): [number, number, number, number] => [i * 2.5 + 0.01, n, 2.2, 0.65])),
  );
}
// TRLC-LINKS: REQ-SND-711
function line(): Phrase {
  const s = 60 / 112 / 4;
  const p: [number, number, number, number][] = [
    [0, 33, 2, 1],
    [3, 33, 1, 0.6],
    [4, 45, 1, 0.8],
    [6, 33, 2, 0.8],
    [8, 36, 2, 0.9],
    [11, 36, 1, 0.6],
    [12, 38, 2, 0.8],
    [14, 40, 2, 0.8],
    [16, 29, 3, 1],
    [20, 41, 1, 0.8],
    [22, 29, 2, 0.7],
    [24, 31, 3, 0.9],
    [28, 43, 1, 0.8],
    [30, 35, 2, 0.8],
  ];
  return notes(
    32 * s,
    p.map(([at, n, l, v]) => [at * s, n, l * s * 0.92, v]),
  );
}
// TRLC-LINKS: REQ-SND-711
function groove(): Phrase {
  const s = 60 / 100 / 4;
  const n: [number, number, number, number][] = [];
  const hit = (steps: number[], note: number, vel: (i: number) => number) =>
    steps.forEach((i) => n.push([i * s, note, 0.05, vel(i)]));
  hit([0, 7, 10, 16, 23, 26], 36, () => 1);
  hit([4, 12, 20, 28], 38, () => 0.95);
  hit([15, 31], 38, () => 0.3);
  hit([0, 2, 4, 6, 8, 10, 12, 16, 18, 20, 22, 24, 26, 28], 42, (i) => (i % 4 ? 0.45 : 0.75));
  hit([14, 30], 46, () => 0.7);
  hit([29], 45, () => 0.7);
  hit([31], 41, () => 0.8);
  hit([0], 49, () => 0.6);
  return notes(32 * s, n);
}

const FULL_SWING = 150; // percent that would delay an odd step by a whole step
const STEPS_OF_BEAT = 4;
/** The patterns of a preset in their order, at its tempo: odd steps are late by the swing, as in the unit. */
// TRLC-LINKS: REQ-SND-780
export function patternPhrase({ chain, patterns, notes: keys, swing }: DrumSetup, tempo: number): Phrase {
  const s = 60 / tempo / STEPS_OF_BEAT;
  const list: [number, number, number, number][] = [];
  let first = 0;
  const order = chain.length ? chain : [0]; // without an order the unit repeats one pattern
  for (const { steps, lanes } of order.flatMap((n) => patterns[n] ?? [])) {
    const at = (i: number) => (first + i + (i % 2) * (swing / FULL_SWING)) * s;
    lanes.forEach((lane, l) =>
      lane.forEach((v, i) => {
        if (v > 0) list.push([at(i), keys[l], s / 2, v / 127]);
      }),
    );
    first += steps;
  }
  return notes(first * s, list);
}

const made = new Map<SourceId, Phrase>();
const AUDIO: Partial<Record<SourceId, () => Float32Array>> = {
  riff,
  chords,
  lead,
  low,
  bass,
  beat,
  noise,
  sweep,
  tone,
};
const NOTES: Partial<Record<SourceId, () => Phrase>> = { arp, pads, line, groove };
/** The phrase of a generated source, made on first use; null for file, live and keyboard. */
// TRLC-LINKS: REQ-SND-711
export function phrase(id: SourceId): Phrase | null {
  let p = made.get(id);
  if (p) return p;
  if (AUDIO[id]) p = { t: "audio", left: AUDIO[id]!(), right: null };
  else p = NOTES[id]?.();
  if (!p) return null;
  made.set(id, p);
  return p;
}

/** The phrase that shows a class best. */
export const DEFAULT_SOURCE = {
  drive: "riff",
  amp: "riff",
  cab: "riff",
  dynamics: "beat",
  eq: "chords",
  modulation: "chords",
  delay: "lead",
  reverb: "lead",
  pitch: "lead",
  synth: "arp",
  keys: "pads",
  drums: "groove",
  utility: "chords",
  midi: "lead",
} as const satisfies Record<string, SourceId>;
