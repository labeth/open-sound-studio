// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What is heard: one of two chains or the dry source, equally loud if wanted, and safe.
import { type Chain, gainsOf } from "./dsp.ts";
import { type Fault, Guard } from "./guard.ts";
import { BLOCK } from "./instance.ts";
import type { Side, Strip } from "./messages.ts";
import { type NoteEvent, type Stereo, stereo } from "./voices.ts";

const FADE = 480;
const QUIET = 1e-6;
const DRY = 2;
/** Glide of the matching gain per sample, and of the loudness measure per block. */
const GAIN_RATE = 0.0004;
const LOUD_RATE = 0.002;
/** Glide of the level and the place per sample. */
const STRIP_RATE = 0.004;

export class Mixer {
  side: Side = 0;
  dry = false;
  match = false;
  readonly chains: [Chain, Chain];
  gain = 1;
  readonly guard = new Guard();
  private readonly strip = { l: 1, r: 1 };
  private goal = { l: 1, r: 1 };
  private readonly weight = [1, 0, 0];
  private loud = [QUIET, QUIET, QUIET]; // mean square of side 0, side 1, dry
  private readonly keys = new Set<number>();
  private old: { chain: Chain; left: number } | null = null;
  /** A chain that came while something was heard: its input rises from nothing, for an echo in it would give a jump in
   * the wave back as a click. */
  private young: { chain: Chain; left: number } | null = null;
  private readonly rising = stereo();

  // TRLC-LINKS: REQ-SND-715
  constructor(chains: [Chain, Chain]) {
    this.chains = chains;
  }
  /** Which of side 0, side 1 and dry is heard. */
  // TRLC-LINKS: REQ-SND-715
  private get heard(): number {
    return this.dry ? DRY : this.side;
  }
  /** A new chain on a side; the one that is heard fades over, unless it was stopped. */
  // TRLC-LINKS: REQ-SND-701, REQ-SND-789
  replace(side: Side, c: Chain): void {
    if (this.guard.silent) this.old = null;
    else if (side === this.side) this.old = { chain: this.chains[side], left: FADE };
    this.young = this.guard.silent ? null : { chain: c, left: FADE };
    this.chains[side] = c;
    this.loud[side] = QUIET;
  }
  /** Playing begins: nothing of what was set before it still moves. */
  // TRLC-LINKS: REQ-SND-719, REQ-SND-788
  begin(): void {
    this.old = null;
    this.young = null;
    Object.assign(this.strip, this.goal);
  }
  // TRLC-LINKS: REQ-SND-749
  setStrip(strip: Strip): void {
    this.goal = gainsOf(strip);
  }
  // TRLC-LINKS: REQ-SND-709, REQ-SND-789
  event(e: NoteEvent): void {
    if (e.t === "on") this.keys.add(e.note);
    if (e.t === "off") this.keys.delete(e.note);
    if (e.t === "panic") this.keys.clear();
    this.guard.keysDown = this.keys.size > 0;
    for (const c of this.chains) c.event(e);
  }
  /** One block to `out`; the fault that stopped the sound, if that was in this block. */
  // TRLC-LINKS: REQ-SND-715, REQ-SND-716, REQ-SND-789
  block(input: Stereo, out: Stereo): Fault | null {
    if (this.guard.silent) {
      out.l.fill(0);
      out.r.fill(0);
      return null;
    }
    this.rise(input);
    for (const c of this.chains) c.process(c === this.young?.chain ? this.rising : input);
    if (this.young && this.young.left <= 0) this.young = null;
    this.old?.chain.process(input);
    this.measure(input);
    const target = this.target();
    for (let i = 0; i < BLOCK; i++) {
      this.fade();
      this.gain += (target - this.gain) * GAIN_RATE;
      out.l[i] = this.sample("l", input, i) * this.gain;
      out.r[i] = this.sample("r", input, i) * this.gain;
    }
    return this.guard.block(out);
  }
  /** The input of the chain that has just come. */
  // TRLC-LINKS: REQ-SND-701
  private rise(input: Stereo): void {
    const { young, rising } = this;
    if (!young) return;
    for (let i = 0; i < BLOCK; i++) {
      young.left--;
      const k = Math.min(1, 1 - young.left / FADE);
      rising.l[i] = input.l[i] * k;
      rising.r[i] = input.r[i] * k;
    }
  }
  // TRLC-LINKS: REQ-SND-715
  private fade(): void {
    for (let k = 0; k < 3; k++) this.weight[k] = glide(this.weight[k], k === this.heard ? 1 : 0);
    if (this.old && --this.old.left <= 0) this.old = null;
  }
  // TRLC-LINKS: REQ-SND-715
  private sample(ch: "l" | "r", input: Stereo, i: number): number {
    this.strip[ch] += (this.goal[ch] - this.strip[ch]) * STRIP_RATE;
    const x = this.part(0, ch, i) + this.part(1, ch, i);
    return x + input[ch][i] * this.strip[ch] * this.weight[DRY] + this.leaving(ch, i);
  }
  /** What a side adds. One that is not heard adds nothing, not even what is no number. */
  // TRLC-LINKS: REQ-SND-715, REQ-SND-789
  private part(side: Side, ch: "l" | "r", i: number): number {
    return this.weight[side] && this.of(this.chains[side], ch, i) * this.weight[side];
  }
  /** What a chain gives, with the part that its notes play. */
  // TRLC-LINKS: REQ-SND-715, REQ-SND-788
  private of(c: Chain, ch: "l" | "r", i: number): number {
    return c.out[ch][i] * this.strip[ch] + c.alongside(ch, i);
  }
  /** What a chain that was replaced still adds while it fades. */
  // TRLC-LINKS: REQ-SND-701
  private leaving(ch: "l" | "r", i: number): number {
    if (!this.old) return 0;
    const k = (this.old.left / FADE) * this.weight[this.side];
    return (this.of(this.old.chain, ch, i) - this.of(this.chains[this.side], ch, i)) * k;
  }
  // TRLC-LINKS: REQ-SND-715
  private measure(input: Stereo): void {
    const ms = [energy(this.chains[0].out), energy(this.chains[1].out), energy(input)];
    if (ms[DRY] < QUIET && ms[0] < QUIET) return; // the last measure holds through pauses
    this.loud = this.loud.map((v, k) => (Number.isFinite(ms[k]) ? v + (ms[k] - v) * LOUD_RATE : v));
  }
  /** What is heard is turned down to the quietest of the versions being compared. */
  // TRLC-LINKS: REQ-SND-715
  private target(): number {
    const present = [this.chains[0].nodes.length > 0, this.chains[1].nodes.length > 0, true];
    const all = this.loud.filter((v, k) => present[k] && v > 10 * QUIET);
    const mine = this.loud[this.heard];
    if (!this.match || !all.includes(mine)) return 1;
    return Math.max(0.05, Math.sqrt(Math.min(...all) / mine));
  }
}
// TRLC-LINKS: REQ-SND-715
function glide(v: number, goal: number): number {
  return goal > v ? Math.min(goal, v + 1 / FADE) : Math.max(goal, v - 1 / FADE);
}
// TRLC-LINKS: REQ-SND-715
function energy(x: Stereo): number {
  let s = 0;
  for (let i = 0; i < BLOCK; i++) s += x.l[i] ** 2 + x.r[i] ** 2;
  return s / (2 * BLOCK);
}
