// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The last seconds of the player's input at 12 kHz, and where in them each beat of the song is. Both are told in frames
// of the audio device, so no delay of the page or of this program moves a strike against its beat.
import { filtered, RATE, TAPS } from "./spectrum.ts";

const FRAMES = 48000; // of the audio device in a second
const EVERY = FRAMES / RATE;
const KEPT = 12; // seconds
const LEAD = TAPS - 1; // samples that the filter needs around a piece

/** Input that comes piece by piece. Seconds are those of the audio device. */
export class Signal {
  private readonly kept = new Float32Array(KEPT * RATE);
  /** The end of what came at 48 kHz: the filter still needs it for the next piece. */
  private readonly rest = new Float32Array(LEAD);
  /** The frame after the last one that came; null before the first. */
  private next: number | null = null;
  private begun = 0;
  /** Pieces that are missing. */
  private gaps: { from: number; to: number }[] = [];

  /** Up to here it can be looked at. */
  // TRLC-LINKS: REQ-SND-919
  get end(): number {
    return this.next === null ? 0 : (this.next - LEAD / 2) / FRAMES;
  }
  // TRLC-LINKS: REQ-SND-919
  take(frame: number, samples: Float32Array): void {
    if (this.next === null || frame < this.next || frame - this.next > KEPT * FRAMES) this.begin(frame);
    const missing = frame - this.next!;
    if (missing) this.missed(missing);
    this.add(samples);
  }
  /** Seconds from `from` to `to`; null when some of it was lost or is not kept any more. */
  // TRLC-LINKS: REQ-SND-919
  cut(from: number, to: number): Float32Array | null {
    if (to > this.end || from < Math.max(this.begun, this.end - KEPT + 1)) return null;
    if (this.gaps.some((g) => g.from < to && g.to > from)) return null;
    const first = Math.round(from * RATE);
    return Float32Array.from(
      { length: Math.round((to - from) * RATE) },
      (_, i) => this.kept[(first + i) % this.kept.length],
    );
  }
  // TRLC-LINKS: REQ-SND-919
  private begin(frame: number): void {
    this.next = frame;
    this.begun = (frame + LEAD) / FRAMES;
    this.gaps = [];
    this.rest.fill(0);
  }
  // TRLC-LINKS: REQ-SND-919
  private missed(frames: number): void {
    const from = this.next! / FRAMES;
    const spread = LEAD / FRAMES;
    this.gaps = this.gaps.filter((g) => g.to > from - KEPT);
    this.gaps.push({ from: from - spread, to: from + frames / FRAMES + spread });
    this.add(new Float32Array(frames));
  }
  // TRLC-LINKS: REQ-SND-919
  private add(samples: Float32Array): void {
    const whole = new Float32Array(LEAD + samples.length);
    whole.set(this.rest);
    whole.set(samples, LEAD);
    // A value is in the middle of the samples that it is made of, and stands at every fourth frame.
    const middle = this.next! - LEAD / 2;
    for (let c = Math.ceil(middle / EVERY) * EVERY; c < middle + samples.length; c += EVERY)
      if (c >= 0) this.kept[(c / EVERY) % this.kept.length] = filtered(whole, c - middle);
    this.rest.set(whole.subarray(samples.length));
    this.next! += samples.length;
  }
}
