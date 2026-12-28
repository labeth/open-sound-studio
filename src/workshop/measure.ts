// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Plays a phrase through a program and keeps what every wire carries: for the pictures, the levels and the words.

import type { ModuleSpec } from "../audio/dsp.ts";
import { BLOCK } from "../audio/instance.ts";
import type { Phrase } from "../audio/messages.ts";
import { Player } from "../audio/player.ts";
import { type Stereo, stereo } from "../audio/voices.ts";
import { TapRun } from "./taprun.ts";

export interface Measured {
  /** The name of the wire; SOUND for what comes out of the whole. */
  id: string;
  /** Loudest tenth of a second, and the highest sample, in dB. */
  loud: number;
  peak: number;
  /** The wave of the whole phrase. */
  wave: Float32Array;
  /** The samples of the whole phrase, which may be longer than what is kept of it. */
  phrase: number;
}
export interface MeasureJob {
  id: number;
  spec: ModuleSpec;
  values: number[];
  /** The names of the wires, which lie in the outputs behind those of the sound. */
  taps: { main: string[]; effect: string[] };
  phrase: Phrase;
}
export const SOUND = "sound";
const MOST = 10 * 48000; // samples of a phrase that are kept
const WINDOW = 150; // blocks, a tenth of a second
const NOTHING = -120;

// TRLC-LINKS: REQ-SND-967
export function decibels(x: number): number {
  return Math.max(NOTHING, 20 * Math.log10(Math.max(1e-9, x)));
}
/** In samples. */
interface Lengths {
  kept: number;
  phrase: number;
}
/** Collects one wire, block by block. */
class Track {
  private readonly id: string;
  readonly wave: Float32Array;
  private readonly phrase: number;
  private readonly sides: Float32Array[];
  private top = 0;
  private sum = 0;
  private loudest = 0;
  // TRLC-LINKS: REQ-SND-967
  constructor(id: string, sides: Float32Array[], { kept, phrase }: Lengths) {
    this.id = id;
    this.sides = sides;
    this.wave = new Float32Array(kept);
    this.phrase = phrase;
  }
  // TRLC-LINKS: REQ-SND-967
  take(block: number): void {
    const { sides, wave } = this;
    for (let i = 0; i < BLOCK; i++) {
      const x = sides.reduce((s, c) => s + c[i], 0) / sides.length;
      wave[block * BLOCK + i] = x;
      this.sum += x * x;
      for (const c of sides) this.top = Math.max(this.top, Math.abs(c[i]));
    }
    if (block % WINDOW !== WINDOW - 1) return;
    this.loudest = Math.max(this.loudest, this.sum / (WINDOW * BLOCK));
    this.sum = 0;
  }
  // TRLC-LINKS: REQ-SND-967
  done(): Measured {
    const { id, wave, phrase, top, loudest } = this;
    return { id, wave, phrase, peak: decibels(top), loud: decibels(Math.sqrt(loudest)) };
  }
}
// TRLC-LINKS: REQ-SND-967
export function measure({ spec, values, taps, phrase }: Omit<MeasureJob, "id">): Measured[] {
  const run = new TapRun(spec, values);
  const player = new Player();
  player.load(phrase);
  const whole = phrase.t === "audio" ? phrase.left.length : phrase.length;
  const blocks = Math.floor(Math.min(MOST, whole) / BLOCK);
  const l: Lengths = { kept: blocks * BLOCK, phrase: whole };
  const [first, behind] = [spec.main.nOut, spec.effect?.nOut ?? 0];
  const sound = spec.effect ? run.out.effect.slice(0, behind) : run.out.main.slice(0, first);
  const all = [
    new Track(SOUND, sound, l),
    ...taps.main.map((id, i) => new Track(id, [run.out.main[first + i]], l)),
    ...taps.effect.map((id, i) => new Track(id, [run.out.effect[behind + i]], l)),
  ];
  const input: Stereo = stereo();
  for (let b = 0; b < blocks; b++) {
    input.l.fill(0);
    input.r.fill(0);
    player.block(input, (e) => run.event(e));
    run.process(input);
    for (const t of all) t.take(b);
  }
  return all.map((t) => t.done());
}
