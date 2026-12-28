// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Modules and chains by the unit's rules (docs/sound-modules.md §4): 32-sample blocks at 48 kHz,
// parameter ramps, drum keys, tempo, bypass. No Web Audio here, so the worklet, the library builder
// and the tests all run this same code.
import type { ModuleInfo, Slot } from "../lib/faustui.ts";
import {
  BLOCK,
  Instance,
  type Item,
  Pair,
  type Parts,
  type Program,
  partOf,
  type Receiver,
  type Told,
} from "./instance.ts";
import type { Strip } from "./messages.ts";
import { add, type NoteEvent, type Stereo, stereo, Voices } from "./voices.ts";

/** What the runtime needs of a module; plain data, so it can be posted to the worklet. */
export interface ModuleSpec {
  key: string;
  main: Program;
  /** `effect = ...` of an instrument: runs once, after the voices. */
  effect: Program | null;
  /** Second half of a whole-unit sound: takes the output of the first, and every note and control. */
  second: ModuleSpec | null;
  info: Pick<ModuleInfo, "cls" | "voices" | "params" | "slots" | "meters" | "drumKeys" | "voice" | "controllers">;
}

// The engine's times (open-helixlt-firmware: a ramp of 20 ms, which the engine makes 31 blocks, in
// host/crates/ohfw-app/src/engine/mod.rs and dsp/engine/graph.c; BYPASS_BLOCKS in graph.c).
const RAMP_BLOCKS = 31;
const BYPASS_BLOCKS = 15;
/** Kinds of sound that ring out when they are switched off. */
const TRAILS = ["delay", "reverb"];

// TRLC-LINKS: REQ-SND-708, REQ-SND-749
function effectOf(p: Program, sampleRate: number, { twice, item }: Setup): Instance | Pair {
  return new (twice ? Pair : Instance)(p, sampleRate, item);
}
const bits = new DataView(new ArrayBuffer(4));
/** The bits of a number, as the unit sends one in a whole word. */
// TRLC-LINKS: REQ-SND-783
function word(x: number): number {
  bits.setFloat32(0, x);
  return bits.getUint32(0);
}
/** The number that a whole word is the bits of. */
// TRLC-LINKS: REQ-SND-788
function float(word: number): number {
  bits.setUint32(0, word);
  return bits.getFloat32(0);
}
/** The note event that a program in C sent; other kinds are not for instruments. */
// TRLC-LINKS: REQ-SND-788
function noteOf(kind: number, a: number, b: number): NoteEvent | null {
  if (kind === 1) return { t: "on", note: a, vel: float(b) };
  if (kind === 2) return { t: "off", note: a };
  if (kind === 3) return { t: "bend", semitones: float(a) };
  return kind === 5 ? { t: "panic" } : null;
}
type Tellers = { [T in NoteEvent["t"]]: (e: Extract<NoteEvent, { t: T }>) => Told };
const CONTROL = 4;
/** What a program in C is told of a note event: kinds and controllers of crates/soundpack/abi/block.h. */
const TOLD: Tellers = {
  on: (e) => [1, e.note, e.vel],
  off: (e) => [2, e.note, 0],
  bend: (e) => [3, word(e.semitones), 0],
  mod: (e) => [CONTROL, 1, e.value],
  sustain: (e) => [CONTROL, 64, e.on ? 1 : 0],
  control: (e) => [CONTROL, e.n, e.value],
  panic: () => [5, 0, 0],
};
// TRLC-LINKS: REQ-SND-783
function toldOf<T extends NoteEvent["t"]>(e: Extract<NoteEvent, { t: T }>): Told {
  return TOLD[e.t as T](e);
}
interface Setup {
  values?: ArrayLike<number>;
  /** A mono effect in a stereo signal: once for each side. */
  twice?: boolean;
  /** The impulse response or the model that it plays. */
  item?: Item;
}
export class ModuleNode implements Receiver {
  readonly out = stereo();
  /** How much of the sound is heard, now and at the end of a switch, and the blocks until then. */
  private wet = 1;
  private wetGoal = 1;
  private wetLeft = 0;
  private readonly faded = stereo();
  private readonly spec: ModuleSpec;
  private readonly voices: Voices | null;
  private readonly main: Instance | Pair | null;
  private readonly fx: Instance | null;
  private readonly second: ModuleNode | null;
  private readonly parts: Parts;
  private readonly now: Float32Array;
  private readonly goal: Float32Array;
  private readonly left: Uint8Array;
  private pulses: { slot: Slot; vel: number }[] = [];
  private lit: Slot[] = [];
  private readonly legato: number;
  /** The notes that this sound sends, and whether one of them may still sound. */
  notes: ((e: NoteEvent) => void) | null = null;
  private sends = false;

  // TRLC-LINKS: REQ-SND-708
  constructor(spec: ModuleSpec, sampleRate: number, setup: Setup = {}) {
    const { voices, params, voice } = spec.info;
    const { values } = setup;
    this.spec = spec;
    this.voices = voices > 0 ? new Voices({ program: spec.main, count: voices, controls: voice, sampleRate }) : null;
    this.main = this.voices ? null : effectOf(spec.main, sampleRate, setup);
    this.fx = spec.effect && new Instance(spec.effect, sampleRate);
    this.second = spec.second && new ModuleNode(spec.second, sampleRate, { values });
    this.parts = { main: (this.voices ?? this.main)!, effect: this.fx };
    this.legato = params.findIndex((p) => p.label === "legato");
    this.now = Float32Array.from(params, (p, i) => values?.[i] ?? p.def);
    this.goal = this.now.slice();
    this.left = new Uint8Array(params.length);
    params.forEach((_, i) => this.write(i));
  }

  // TRLC-LINKS: REQ-SND-704
  private write(i: number): void {
    for (const s of this.spec.info.slots[i]) partOf(this.parts, s)?.set(s.index, this.now[i]);
    if (i === this.legato && this.voices) this.voices.legato = this.now[i] !== 0;
  }
  // TRLC-LINKS: REQ-SND-708
  setParam(i: number, v: number): void {
    this.second?.setParam(i, v);
    const p = this.spec.info.params[i];
    if (!p) return;
    this.goal[i] = v;
    this.left[i] = p.smooth ? RAMP_BLOCKS : 1;
    if (!p.smooth) this.ramp(i);
  }
  // TRLC-LINKS: REQ-SND-708
  private ramp(i: number): void {
    this.now[i] = this.left[i] === 1 ? this.goal[i] : this.now[i] + (this.goal[i] - this.now[i]) / this.left[i];
    this.left[i]--;
    this.write(i);
  }

  // TRLC-LINKS: REQ-SND-709, REQ-SND-710
  event(e: NoteEvent): void {
    this.second?.event(e);
    if (e.t === "on") this.strike(e.note, e.vel);
    if (!this.main?.hearsNotes) this.follow(toldOf(e));
    this.voices?.event(e);
    this.main?.tell(toldOf(e));
  }
  /** Controls with `[midi:ctrl N]` go where the controller is, over their whole range. */
  // TRLC-LINKS: REQ-SND-940
  private follow([kind, n, value]: Told): void {
    if (kind !== CONTROL) return;
    for (const c of this.spec.info.controllers ?? [])
      if (c.n === n) partOf(this.parts, c)?.set(c.index, c.min + (c.max - c.min) * value);
  }
  // TRLC-LINKS: REQ-SND-710
  private strike(note: number, vel: number): void {
    if (this.main?.hearsNotes) return;
    for (const k of this.spec.info.drumKeys) if (k.note === note && vel > 0) this.pulses.push({ slot: k, vel });
  }
  /** A drum key is the velocity for one block, then zero. */
  // TRLC-LINKS: REQ-SND-710
  private drums(): void {
    for (const s of this.lit) partOf(this.parts, s)?.set(s.index, 0);
    for (const p of this.pulses) partOf(this.parts, p.slot)?.set(p.slot.index, p.vel);
    this.lit = this.pulses.map((p) => p.slot);
    this.pulses = [];
  }

  // TRLC-LINKS: REQ-SND-788
  sent(kind: number, a: number, b: number): void {
    const e = noteOf(kind, a, b);
    if (!e) return;
    this.sends = true;
    this.notes?.(e);
  }
  // TRLC-LINKS: REQ-SND-788
  private silenceNotes(): void {
    if (this.sends) this.notes?.({ t: "panic" });
    this.sends = false;
  }

  // TRLC-LINKS: REQ-SND-714
  meter(i: number): number {
    const s = this.spec.info.meters[i];
    return (s && partOf(this.parts, s)?.get(s.index)) ?? 0;
  }
  // TRLC-LINKS: REQ-SND-709
  get activeVoices(): number {
    return this.voices?.active ?? 0;
  }

  /** Whether the sound is switched on. One that was silent starts again without its old tail. */
  // TRLC-LINKS: REQ-SND-708
  get on(): boolean {
    return this.wetGoal === 1;
  }
  // TRLC-LINKS: REQ-SND-708
  set on(on: boolean) {
    if (on === this.on) return;
    if (on && this.wet === 0 && !this.trails) this.clear();
    if (!on) this.silenceNotes();
    this.wetGoal = on ? 1 : 0;
    this.wetLeft = BYPASS_BLOCKS;
  }
  // TRLC-LINKS: REQ-SND-708
  private get trails(): boolean {
    return TRAILS.includes(this.spec.info.cls);
  }
  // TRLC-LINKS: REQ-SND-708
  clear(): void {
    for (const p of [this.voices, this.main, this.fx, this.second]) p?.clear();
  }

  /** One block. `input` must not be this node's own output. */
  // TRLC-LINKS: REQ-SND-708
  process(input: Stereo): void {
    this.drums();
    for (let i = 0; i < this.left.length; i++) if (this.left[i]) this.ramp(i);
    const from = this.wet;
    this.fade();
    if (from === 1 && this.wet === 1) this.sound(input);
    else if (this.trails) this.ringOut(input, from);
    else this.crossfade(input, from);
  }
  // TRLC-LINKS: REQ-SND-708
  private fade(): void {
    if (!this.wetLeft) return;
    this.wet += (this.wetGoal - this.wet) / this.wetLeft;
    if (!--this.wetLeft) this.wet = this.wetGoal;
  }
  /** The second half makes the output of the whole. */
  // TRLC-LINKS: REQ-SND-708
  private sound(input: Stereo): void {
    if (this.main) {
      this.through(this.main, input);
      if (this.on) this.main.events(this);
    } else this.voices?.run(input, this.out);
    if (this.fx) this.throughEffect(this.fx);
    if (!this.second) return;
    this.second.process(this.out);
    this.out.l.set(this.second.out.l);
    this.out.r.set(this.second.out.r);
  }
  /** An effect with one input gets the sum of a stereo voice; a program with one input halves what it is given. */
  // TRLC-LINKS: REQ-SND-708
  private throughEffect(fx: Instance): void {
    const { l, r } = this.out;
    if (this.spec.main.nOut === 2 && fx.ins.length === 1) for (let i = 0; i < BLOCK; i++) l[i] = r[i] = l[i] + r[i];
    this.through(fx, this.out);
  }
  // TRLC-LINKS: REQ-SND-708
  private through(m: Instance | Pair, input: Stereo): void {
    m.run(input.l, input.r);
    this.out.l.set(m.out(0));
    this.out.r.set(m.out(1));
  }
  /** The input of the sound fades; what rings in it is kept. */
  // TRLC-LINKS: REQ-SND-708
  private ringOut(input: Stereo, from: number): void {
    mix(this.faded, input, { old: [0, 0], added: [from, this.wet] });
    this.sound(this.faded);
    mix(this.out, input, { old: [1, 1], added: [1 - from, 1 - this.wet] });
  }
  /** Between the sound and its input, or silence for an instrument. A silent sound does not run. */
  // TRLC-LINKS: REQ-SND-708
  private crossfade(input: Stereo, from: number): void {
    if (from || this.wet) this.sound(input);
    else for (const side of [this.out.l, this.out.r]) side.fill(0);
    mix(this.out, input, { old: [from, this.wet], added: this.adds ? [0, 0] : [1 - from, 1 - this.wet] });
  }
  /** Instruments add to what is already in the chain. */
  // TRLC-LINKS: REQ-SND-708
  get adds(): boolean {
    return this.spec.main.nIn === 0;
  }
  // TRLC-LINKS: REQ-SND-704
  tempo(bpm: number): void {
    this.setParam(
      this.spec.info.params.findIndex((p) => p.tempo),
      bpm,
    );
  }
}

type Fade = [from: number, to: number];
/** Adds a block to another, each with a gain that moves over the block. */
// TRLC-LINKS: REQ-SND-708
function mix(to: Stereo, from: Stereo, { old, added }: Record<"old" | "added", Fade>): void {
  const at = (f: Fade, i: number) => f[0] + ((f[1] - f[0]) * i) / BLOCK;
  for (const side of ["l", "r"] as const)
    for (let i = 0; i < BLOCK; i++) to[side][i] = to[side][i] * at(old, i) + from[side][i] * at(added, i);
}
const NOTHING = stereo();
/** The gain of each side: the one away from the place gets less, and the middle leaves both. */
// TRLC-LINKS: REQ-SND-749
export function gainsOf({ level, pan, mute }: Strip): Record<"l" | "r", number> {
  const g = mute ? 0 : 10 ** (level / 20);
  return { l: g * Math.min(1, 1 - pan), r: g * Math.min(1, 1 + pan) };
}
/** The chain of another part, which plays the notes that a sound sends, at its own level and place. */
export interface Played {
  chain: Chain;
  gain: Record<"l" | "r", number>;
}
/** Modules in series. */
export class Chain {
  readonly nodes: ModuleNode[];
  readonly out = stereo();
  readonly played: Played | null;
  // TRLC-LINKS: REQ-SND-708, REQ-SND-788
  constructor(nodes: ModuleNode[], played: Played | null = null) {
    this.nodes = nodes;
    this.played = played;
    if (played) for (const n of nodes) n.notes = (e) => played.chain.event(e);
  }
  /** A sample of the other part. */
  // TRLC-LINKS: REQ-SND-788
  alongside(ch: "l" | "r", i: number): number {
    return this.played ? this.played.chain.out[ch][i] * this.played.gain[ch] : 0;
  }
  // TRLC-LINKS: REQ-SND-708
  process(input: Stereo): void {
    this.out.l.set(input.l);
    this.out.r.set(input.r);
    for (const n of this.nodes) {
      n.process(this.out);
      if (n.adds) {
        add(n.out.l, this.out.l);
        add(n.out.r, this.out.r);
      } else {
        this.out.l.set(n.out.l);
        this.out.r.set(n.out.r);
      }
    }
    this.played?.chain.process(NOTHING);
  }
  /** The other part hears only the notes of this one, but it stops with it. */
  // TRLC-LINKS: REQ-SND-709, REQ-SND-788
  event(e: NoteEvent): void {
    for (const n of this.nodes) n.event(e);
    if (e.t === "panic") this.played?.chain.event(e);
  }
  // TRLC-LINKS: REQ-SND-704
  tempo(bpm: number): void {
    for (const n of this.nodes) n.tempo(bpm);
    this.played?.chain.tempo(bpm);
  }
}
