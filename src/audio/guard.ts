// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The last stage before the computer's output. It holds every sample below a ceiling, and shuts when a
// sound is out of control, so that nobody's ears depend on a sound being well made.
import { BLOCK } from "./instance.ts";
import type { Stereo } from "./voices.ts";

/** No sample leaves above this; full scale is 1. */
export const CEILING = 0.95;
/** A sound whose mean over about 20 ms is this far over full scale (18 dB) does not come back by itself. */
export const FAR = 8;
const MEAN_RATE = 1 / 960;
/** The way back of the limiter per sample: about 100 ms. */
const RELEASE = 1 / 4800;
/** Half a second of being turned down by more than half, without a pause, is no accent but a fault. */
const HALF = 0.5;
export const HELD = 24000;
/**
 * A sound that holds itself below full scale can still be stuck at full level. The mean over 200 ms of the
 * loudest ready preset is 0.23; twice that (7 dB below full scale) for two seconds without a pause is no music, unless
 * somebody holds the keys: an organ chord of ten notes is as loud, and ends when they are let go.
 */
const STUCK = 0.45;
const STUCK_RATE = 1 / 9600;
export const PATIENCE = 96000;
/** Samples from the last good one to silence: 5 ms. */
export const FADE = 240;

/** Why it shut: far over full scale, too loud for too long, or values that are not finite. */
export type Fault = "loud" | "held" | "numbers";

export class Guard {
  private readonly peak = { l: 0, r: 0 };
  /** Keys are down: what lasts is meant to. */
  keysDown = false;
  private turn = 1;
  private power = 0;
  /** Samples for which the limiter has turned it down by more than half. */
  private held = 0;
  /** The slower mean of what leaves, and the samples for which it was too high. */
  private level = 0;
  private stuck = 0;
  /** Samples until silence once it is shutting. */
  private left = Number.POSITIVE_INFINITY;
  private readonly last = { l: 0, r: 0 };

  /** Shut, and silent. */
  // TRLC-LINKS: REQ-SND-789
  get silent(): boolean {
    return this.left === 0;
  }
  // TRLC-LINKS: REQ-SND-789
  shut(): void {
    this.left = Math.min(this.left, FADE);
  }
  // TRLC-LINKS: REQ-SND-789
  open(): void {
    this.left = Number.POSITIVE_INFINITY;
    this.power = 0;
    this.held = 0;
    this.level = 0;
    this.stuck = 0;
    this.turn = 1;
  }
  /** Makes a block safe, in its place; the fault that shut it, if that was in this block. */
  // TRLC-LINKS: REQ-SND-716, REQ-SND-789
  block(x: Stereo): Fault | null {
    let found: Fault | null = null;
    for (let i = 0; i < BLOCK; i++) {
      if (this.left > FADE) found = this.check(x.l[i], x.r[i]);
      if (found) this.shut();
      if (this.left <= FADE) this.fade(x, i);
      else this.limit(x, i);
    }
    return found;
  }
  // TRLC-LINKS: REQ-SND-789
  private check(l: number, r: number): Fault | null {
    const top = Math.max(Math.abs(l), Math.abs(r));
    if (!Number.isFinite(top)) return "numbers";
    if (this.held > HELD || this.stuck > PATIENCE) return "held";
    this.power += (top ** 2 - this.power) * MEAN_RATE;
    return this.power > FAR ** 2 ? "loud" : null;
  }
  /** Both sides are turned down together, so that the sound keeps its place. */
  // TRLC-LINKS: REQ-SND-716
  private limit(x: Stereo, i: number): void {
    const [l, r] = [Math.abs(x.l[i]), Math.abs(x.r[i])];
    this.peak.l = Math.max(this.peak.l, l);
    this.peak.r = Math.max(this.peak.r, r);
    this.turn = Math.min(this.turn + (1 - this.turn) * RELEASE, CEILING / Math.max(l, r, CEILING));
    this.held = this.turn < HALF ? this.held + 1 : 0;
    this.level += ((Math.max(l, r) * this.turn) ** 2 - this.level) * STUCK_RATE;
    this.stuck = this.level > STUCK ** 2 && !this.keysDown ? this.stuck + 1 : 0;
    this.last.l = x.l[i] *= this.turn;
    this.last.r = x.r[i] *= this.turn;
  }
  /** From the last good sample down to nothing: what the sound gives now is not used. */
  // TRLC-LINKS: REQ-SND-789
  private fade(x: Stereo, i: number): void {
    this.left = Math.max(0, this.left - 1);
    x.l[i] = (this.last.l * this.left) / FADE;
    x.r[i] = (this.last.r * this.left) / FADE;
  }
  // TRLC-LINKS: REQ-SND-714
  takePeak(): { l: number; r: number; over: boolean } {
    const { l, r } = this.peak;
    Object.assign(this.peak, { l: 0, r: 0 });
    return { l, r, over: Math.max(l, r) > 1 };
  }
}
