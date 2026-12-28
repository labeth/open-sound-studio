// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One running copy of a program that Faust compiled to WebAssembly.
import type { Slot } from "../lib/faustui.ts";

/** Samples per block, as in the unit's engine. */
export const BLOCK = 32;

/** A compiled program: plain data, so it can be posted to the worklet. */
export interface Program {
  code: WebAssembly.Module | Uint8Array;
  /** Bytes of the program's own state. */
  size: number;
  nIn: number;
  nOut: number;
  /** Where it keeps the values of its meters. */
  meters?: Meter[];
  probes?: Probes;
}
export interface Meter {
  label: string;
  index: number;
}
/** Meters that are read at every sample, so that each gives a whole signal: the wires of a program. */
export interface Probes {
  index: number[];
  /** Those that sound only while the key is down: what makes a tone without an end has no end of its own. */
  keyed: boolean[];
  /** Only the meters are the outputs, with this gain; without it they are outputs behind the others. */
  alone?: number;
}
type Taps = Probes & { outs: Float32Array[] };
// TRLC-LINKS: REQ-SND-967
function tapsOf({ probes }: Program): Taps | null {
  return probes ? { ...probes, outs: probes.index.map(() => new Float32Array(BLOCK)) } : null;
}
/** What the program gives out: its sound with the wires behind it, or the wires alone. */
// TRLC-LINKS: REQ-SND-967
function heardOf(sound: Float32Array[], taps: Taps | null): Float32Array[] {
  if (!taps) return sound;
  return taps.alone === undefined ? [...sound, ...taps.outs] : taps.outs;
}
/** The most that a wire may give to the ear, and the glide of a key that goes down or up, per sample. */
const SAFE = 0.7;
const KEY_RATE = 1 / 256;
/** What writes and reads controls: one program, or all voices of one. */
export interface Controls {
  set(index: number, v: number): void;
  get(index: number): number;
}
/** The two parts of a module: the program itself (or its voices), and `effect`. */
export interface Parts {
  main: Controls;
  effect: Controls | null;
}
// TRLC-LINKS: REQ-SND-704
export function partOf(p: Parts, s: Slot): Controls | null {
  return s.part === 1 ? p.effect : p.main;
}

interface Exports {
  memory: WebAssembly.Memory;
  init(dsp: number, sampleRate: number): void;
  instanceClear(dsp: number): void;
  compute(dsp: number, n: number, ins: number, outs: number): void;
  setParamValue(dsp: number, i: number, v: number): void;
  getParamValue(dsp: number, i: number): number;
  /** Only a program that was written in C has these two. */
  event?(kind: number, a: number, x: number): void;
  item_room?(kind: number, words: number): number;
  emitted?(): number;
}
/** Of the events that a program sends in a block: how many it can be, and the words of one. */
const [MOST_SENT, SENT_WORDS] = [16, 3];
/** A file of the player's as a program takes it: its kind in the unit's interface for modules (1 an impulse
 * response, 2 a neural model), and its numbers. */
export interface Item {
  kind: 1 | 2;
  data: Float32Array;
}
const TOO_LONG = {
  1: "This impulse response is too long for the preview.",
  2: "This model is too large for the preview.",
} as const;
/** What takes the events that a program sends: a kind and two words. */
export interface Receiver {
  sent(kind: number, a: number, b: number): void;
}
/** Of the program's own events: a kind, a whole number, and a number (docs/sound-modules.md section 4). */
export type Told = readonly [kind: number, a: number, x: number];

/** Half goes away from zero, as in C; JavaScript rounds it up. */
// TRLC-LINKS: REQ-SND-708
function round(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}
/** Half goes to the even number. */
// TRLC-LINKS: REQ-SND-708
function rint(x: number): number {
  const down = Math.floor(x);
  if (x - down !== 0.5) return round(x);
  return down % 2 === 0 ? down : down + 1;
}
// TRLC-LINKS: REQ-SND-708
function isNegative(x: number): boolean {
  return x < 0 || Object.is(x, -0);
}
/** What a compiled program calls has the results of the C library, as the unit has them. */
export const MATH: Record<string, (...a: number[]) => number> = {
  abs: Math.abs,
  acos: Math.acos,
  asin: Math.asin,
  atan: Math.atan,
  atan2: Math.atan2,
  ceil: Math.ceil,
  cos: Math.cos,
  exp: Math.exp,
  exp2: (x) => 2 ** x,
  exp10: (x) => 10 ** x,
  floor: Math.floor,
  fmod: (x, y) => x % y,
  log: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  max_: Math.max,
  min_: Math.min,
  remainder: (x, y) => x - rint(x / y) * y,
  pow: Math.pow,
  round,
  rint,
  sin: Math.sin,
  sqrt: Math.sqrt,
  tan: Math.tan,
  acosh: Math.acosh,
  asinh: Math.asinh,
  atanh: Math.atanh,
  cosh: Math.cosh,
  sinh: Math.sinh,
  tanh: Math.tanh,
  isnan: (x) => (Number.isNaN(x) ? 1 : 0),
  isinf: (x) => (Math.abs(x) === Infinity ? 1 : 0),
  copysign: (x, y) => (isNegative(x) === isNegative(y) ? x : -x),
};
/** The functions a Faust program imports, in single and double precision names. */
// TRLC-LINKS: REQ-SND-708
function mathImports(): WebAssembly.Imports {
  const env: Record<string, WebAssembly.ImportValue> = { memoryBase: 0, tableBase: 0 };
  for (const [k, f] of Object.entries(MATH)) env[`_${k}`] = env[`_${k}f`] = f;
  return { env };
}

export class Instance implements Controls {
  readonly ins: Float32Array[];
  readonly outs: Float32Array[];
  private readonly x: Exports;
  private readonly at: number;
  private readonly pointers: Uint32Array;
  private readonly probes: Taps | null;
  /** The key of a voice: where it is, and where its glide has come to. */
  private key = 1;
  private down = 1;
  /** The number of events that the program sent in the last block, then the events. */
  private readonly sent: Uint32Array | null;

  // TRLC-LINKS: REQ-SND-708
  constructor(p: Program, sampleRate: number, item?: Item) {
    const mod = p.code instanceof WebAssembly.Module ? p.code : new WebAssembly.Module(p.code as BufferSource);
    this.x = new WebAssembly.Instance(mod, mathImports()).exports as unknown as Exports;
    this.at = (p.size + 15) & ~15;
    const n = p.nIn + p.nOut;
    const missing = this.at + 4 * n * (1 + BLOCK) - this.x.memory.buffer.byteLength;
    if (missing > 0) this.x.memory.grow(Math.ceil(missing / 65536));
    // Behind the state: a pointer per channel, then the channels.
    const mem = this.x.memory.buffer;
    const pointers = new Uint32Array(mem, this.at, n);
    const channels = Array.from({ length: n }, (_, c) => {
      pointers[c] = this.at + 4 * n + 4 * BLOCK * c;
      return new Float32Array(mem, pointers[c], BLOCK);
    });
    this.ins = channels.slice(0, p.nIn);
    this.pointers = pointers;
    this.probes = tapsOf(p);
    this.outs = heardOf(channels.slice(p.nIn), this.probes);
    if (item) this.take(item);
    this.x.init(0, sampleRate);
    const events = this.x.emitted?.();
    this.sent = events ? new Uint32Array(this.x.memory.buffer, events, 1 + MOST_SENT * SENT_WORDS) : null;
  }
  /** Gives each event of the last block. */
  // TRLC-LINKS: REQ-SND-788
  events(to: Receiver): void {
    if (!this.sent) return;
    for (let i = 0; i < this.sent[0]; i++) {
      const at = 1 + i * SENT_WORDS;
      to.sent(this.sent[at], this.sent[at + 1], this.sent[at + 2]);
    }
  }
  /** Gives the program the chosen file, which it knows under the number 1. */
  // TRLC-LINKS: REQ-SND-783, REQ-SND-787
  private take({ kind, data }: Item): void {
    const at = this.x.item_room?.(kind, data.length);
    if (!at) throw new Error(TOO_LONG[kind]);
    new Float32Array(this.x.memory.buffer, at, data.length).set(data);
  }
  // TRLC-LINKS: REQ-SND-709, REQ-SND-783
  tell(e: Told): void {
    this.x.event?.(...e);
  }
  /** A program in C is told of its notes; one of Faust has a control for each drum. */
  // TRLC-LINKS: REQ-SND-710, REQ-SND-783
  get hearsNotes(): boolean {
    return !!this.x.event;
  }
  /** Clears what sounds; the controls stay. */
  // TRLC-LINKS: REQ-SND-708
  clear(): void {
    this.x.instanceClear(0);
  }
  // TRLC-LINKS: REQ-SND-708
  run(l: Float32Array, r: Float32Array): void {
    this.feed(l, r);
    if (this.probes) this.step(this.probes);
    else this.x.compute(0, BLOCK, this.at, this.at + 4 * this.ins.length);
  }
  /** Whether the key of this voice is down. */
  // TRLC-LINKS: REQ-SND-967
  press(gate: number): void {
    this.key = gate;
  }
  /** Sample by sample: a meter keeps only the last value of what it was fed. */
  // TRLC-LINKS: REQ-SND-967
  private step(p: Taps): void {
    const { x, at, ins, pointers } = this;
    for (let i = 0; i < BLOCK; i++) {
      x.compute(0, 1, at, at + 4 * ins.length);
      for (let c = 0; c < pointers.length; c++) pointers[c] += 4;
      this.down += Math.max(-KEY_RATE, Math.min(KEY_RATE, this.key - this.down));
      for (let k = 0; k < p.index.length; k++) p.outs[k][i] = this.tapped(p, k);
    }
    for (let c = 0; c < pointers.length; c++) pointers[c] -= 4 * BLOCK;
  }
  // TRLC-LINKS: REQ-SND-967
  private tapped({ index, keyed, alone }: Taps, k: number): number {
    const v = this.x.getParamValue(0, index[k]) * (keyed[k] ? this.down : 1);
    return alone === undefined ? v : Math.max(-SAFE, Math.min(SAFE, alone * v)) || 0;
  }
  /** A mono program hears the sum of both sides. */
  // TRLC-LINKS: REQ-SND-708
  private feed(l: Float32Array, r: Float32Array): void {
    const [a, b] = this.ins;
    if (b) {
      a.set(l);
      b.set(r);
    } else if (a) for (let i = 0; i < BLOCK; i++) a[i] = 0.5 * (l[i] + r[i]);
  }
  /** The output for a side; a mono program sounds on both. */
  // TRLC-LINKS: REQ-SND-708
  out(side: 0 | 1): Float32Array {
    return this.outs[side] ?? this.outs[0];
  }
  // TRLC-LINKS: REQ-SND-704
  set(i: number, v: number): void {
    this.x.setParamValue(0, i, v);
  }
  // TRLC-LINKS: REQ-SND-714
  get(i: number): number {
    return this.x.getParamValue(0, i);
  }
}
/** A mono program that runs for the left and for the right, with the same controls. */
export class Pair {
  private readonly sides: readonly [Instance, Instance];
  // TRLC-LINKS: REQ-SND-708, REQ-SND-749
  constructor(p: Program, sampleRate: number, item?: Item) {
    this.sides = [new Instance(p, sampleRate, item), new Instance(p, sampleRate, item)];
  }
  // TRLC-LINKS: REQ-SND-709, REQ-SND-783
  tell(e: Told): void {
    for (const s of this.sides) s.tell(e);
  }
  // TRLC-LINKS: REQ-SND-710, REQ-SND-783
  get hearsNotes(): boolean {
    return this.sides[0].hearsNotes;
  }
  // TRLC-LINKS: REQ-SND-708
  clear(): void {
    for (const s of this.sides) s.clear();
  }
  // TRLC-LINKS: REQ-SND-708, REQ-SND-749
  run(l: Float32Array, r: Float32Array): void {
    this.sides[0].run(l, l);
    this.sides[1].run(r, r);
  }
  /** Both sides send the same. */
  // TRLC-LINKS: REQ-SND-788
  events(to: Receiver): void {
    this.sides[0].events(to);
  }
  // TRLC-LINKS: REQ-SND-708
  out(side: 0 | 1): Float32Array {
    return this.sides[side].out(0);
  }
  // TRLC-LINKS: REQ-SND-704
  set(i: number, v: number): void {
    for (const s of this.sides) s.set(i, v);
  }
  // TRLC-LINKS: REQ-SND-714
  get(i: number): number {
    return this.sides[0].get(i);
  }
}
