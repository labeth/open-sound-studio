// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// An instrument: one program for each voice, played by the allocator, and their sum.
import type { ModuleInfo } from "../lib/faustui.ts";
import { Allocator } from "./alloc.ts";
import { BLOCK, type Controls, Instance, type Program } from "./instance.ts";

export type NoteEvent =
  | { t: "on"; note: number; vel: number }
  | { t: "off"; note: number }
  | { t: "bend"; semitones: number }
  | { t: "mod"; value: number }
  | { t: "sustain"; on: boolean }
  /** Another controller by its MIDI number; 128 is the pressure of the keyboard. */
  | { t: "control"; n: number; value: number }
  | { t: "panic" };
type Kind = NoteEvent["t"];
type VoiceControl = "freq" | "key" | "gain" | "vel" | "gate" | "mod" | "sustain";

export interface VoiceSetup {
  program: Program;
  count: number;
  controls: ModuleInfo["voice"];
  sampleRate: number;
}
export class Voices implements Controls {
  private readonly all: Instance[];
  private readonly alloc: Allocator;
  private readonly controls: ModuleInfo["voice"];
  /** After a panic the next note begins without the bend; what still fades keeps its pitch until then. */
  private unbend = false;

  // TRLC-LINKS: REQ-SND-709
  constructor(s: VoiceSetup) {
    this.controls = s.controls;
    this.alloc = new Allocator(s.count);
    this.all = Array.from({ length: s.count }, () => new Instance(s.program, s.sampleRate));
  }
  // TRLC-LINKS: REQ-SND-709
  get active(): number {
    return this.alloc.voices.filter((v) => !v.asleep).length;
  }
  // TRLC-LINKS: REQ-SND-709
  set legato(on: boolean) {
    this.alloc.legato = on;
  }
  // TRLC-LINKS: REQ-SND-704
  set(i: number, v: number): void {
    for (const x of this.all) x.set(i, v);
  }
  // TRLC-LINKS: REQ-SND-714
  get(i: number): number {
    return Math.max(...this.all.map((v) => v.get(i)));
  }
  // TRLC-LINKS: REQ-SND-709
  private write(v: Controls, name: VoiceControl, x: number): void {
    for (const s of this.controls[name] ?? []) v.set(s.index, x);
  }
  // TRLC-LINKS: REQ-SND-709
  private turnWheel(name: "bend" | "factor", x: number): void {
    for (const s of this.controls[name] ?? []) this.set(s.index, Math.max(s.min, Math.min(s.max, x)));
  }

  private readonly handlers: { [K in Kind]: (e: Extract<NoteEvent, { t: K }>) => void } = {
    on: (e) => {
      if (e.vel <= 0) return this.alloc.noteOff(e.note);
      if (this.unbend) this.handlers.bend({ t: "bend", semitones: 0 });
      this.alloc.noteOn(e);
    },
    off: (e) => this.alloc.noteOff(e.note),
    // (as on the unit, only a program with a control `bend` bends)
    bend: (e) => {
      this.turnWheel("bend", e.semitones);
      this.turnWheel("factor", 2 ** (e.semitones / 12));
      this.unbend = false;
    },
    mod: (e) => this.write(this, "mod", e.value),
    sustain: (e) => {
      this.write(this, "sustain", e.on ? 1 : 0);
      this.alloc.sustain(e.on);
    },
    control: () => {}, // a control of the program follows it, not the voices
    panic: () => {
      this.alloc.allOff();
      this.unbend = true;
    },
  };
  // TRLC-LINKS: REQ-SND-709
  event<K extends Kind>(e: Extract<NoteEvent, { t: K }>): void {
    this.handlers[e.t as K](e);
  }

  /** One block of all voices, added up. Sleeping voices are skipped. */
  // TRLC-LINKS: REQ-SND-708, REQ-SND-709
  run(input: Stereo, out: Stereo): void {
    out.l.fill(0);
    out.r.fill(0);
    this.all.forEach((inst, k) => {
      if (this.alloc.step(k)) this.turn(k);
      if (!this.alloc.voices[k].asleep) this.alloc.listen(k, this.sound(inst, input, out));
    });
  }
  /** Silence at once, as after a load; the controls of the player stay. */
  // TRLC-LINKS: REQ-SND-708
  clear(): void {
    this.alloc.clear();
    this.all.forEach((inst, k) => {
      inst.clear();
      this.turn(k);
    });
  }
  // TRLC-LINKS: REQ-SND-709
  private turn(k: number): void {
    const { freq, key, gain, gate } = this.alloc.voices[k];
    this.write(this.all[k], "freq", freq);
    this.write(this.all[k], "key", key);
    this.write(this.all[k], "gain", gain);
    this.write(this.all[k], "vel", Math.floor(gain * 127 + 0.5)); // (a whole number, as MIDI counts it)
    this.write(this.all[k], "gate", gate);
    this.all[k].press(gate);
  }
  /** Adds the block of one voice; returns its peak. */
  // TRLC-LINKS: REQ-SND-708
  private sound(inst: Instance, input: Stereo, out: Stereo): number {
    inst.run(input.l, input.r);
    return Math.max(add(inst.out(0), out.l), add(inst.out(1), out.r));
  }
}

export interface Stereo {
  l: Float32Array;
  r: Float32Array;
}
// TRLC-LINKS: REQ-SND-708
export function stereo(): Stereo {
  return { l: new Float32Array(BLOCK), r: new Float32Array(BLOCK) };
}
/** Adds a block to another; returns its peak. */
// TRLC-LINKS: REQ-SND-708
export function add(from: Float32Array, to: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < BLOCK; i++) {
    to[i] += from[i];
    peak = Math.max(peak, Math.abs(from[i]));
  }
  return peak;
}
