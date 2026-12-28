// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Runs a program whose wires are all outputs, faster than real time: it gives the pictures and levels of every
// wire at once. The voices follow the rules of the unit, as in the preview engine.
import { Allocator, type Voice } from "../audio/alloc.ts";
import type { ModuleSpec } from "../audio/dsp.ts";
import { BLOCK, Instance } from "../audio/instance.ts";
import type { NoteEvent, Stereo } from "../audio/voices.ts";

const RATE = 48000;

export class TapRun {
  /** The sound and then every wire, of the voices and of what is behind them. */
  readonly out: { main: Float32Array[]; effect: Float32Array[] };
  private readonly spec: ModuleSpec;
  private readonly voices: Instance[];
  private readonly alloc: Allocator | null;
  private readonly effect: Instance | null;

  // TRLC-LINKS: REQ-SND-967
  constructor(spec: ModuleSpec, values: ArrayLike<number>) {
    const { info, main } = spec;
    this.spec = spec;
    this.alloc = info.voices > 0 ? new Allocator(info.voices) : null;
    this.voices = Array.from({ length: Math.max(1, info.voices) }, () => new Instance(main, RATE));
    this.effect = spec.effect && new Instance(spec.effect, RATE);
    const blocks = (n: number) => Array.from({ length: n }, () => new Float32Array(BLOCK));
    this.out = { main: blocks(this.voices[0].outs.length), effect: blocks(this.effect?.outs.length ?? 0) };
    info.params.forEach((p, i) => this.set(i, values[i] ?? p.def));
  }
  // TRLC-LINKS: REQ-SND-967
  set(i: number, v: number): void {
    for (const s of this.spec.info.slots[i])
      for (const x of s.part === 1 ? [this.effect] : this.voices) x?.set(s.index, v);
  }
  // TRLC-LINKS: REQ-SND-967
  event(e: NoteEvent): void {
    if (e.t === "on") this.alloc?.noteOn(e);
    if (e.t === "off") this.alloc?.noteOff(e.note);
    if (e.t === "panic") this.alloc?.allOff();
  }
  // TRLC-LINKS: REQ-SND-967
  process(input: Stereo): void {
    for (const o of this.out.main) o.fill(0);
    this.voices.forEach((v, k) => this.voice(v, k, input));
    if (!this.effect) return;
    this.effect.run(this.out.main[0], this.out.main[this.spec.main.nOut - 1]);
    this.effect.outs.forEach((o, i) => this.out.effect[i].set(o));
  }
  // TRLC-LINKS: REQ-SND-967
  private voice(v: Instance, k: number, input: Stereo): void {
    const { alloc } = this;
    if (alloc?.step(k)) this.turn(v, alloc.voices[k]);
    if (alloc?.voices[k].asleep) return;
    v.run(input.l, input.r);
    v.outs.forEach((o, i) => void addTo(this.out.main[i], o));
    alloc?.listen(
      k,
      v.outs[0].reduce((a, x) => Math.max(a, Math.abs(x)), 0),
    );
  }
  // TRLC-LINKS: REQ-SND-967
  private turn(v: Instance, { freq, key, gain, gate }: Voice): void {
    const now = { freq, key, gain, gate, vel: Math.floor(gain * 127 + 0.5) };
    for (const name of ["freq", "key", "gain", "gate", "vel"] as const)
      for (const s of this.spec.info.voice[name] ?? []) v.set(s.index, now[name]);
    v.press(gate);
  }
}
// TRLC-LINKS: REQ-SND-967
function addTo(to: Float32Array, from: Float32Array): void {
  for (let i = 0; i < to.length; i++) to[i] += from[i];
}
