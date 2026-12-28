// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The recording of one run, made only when the player asked for it: the input as it came, and the strokes that were
// asked for with their times in it. It is kept in the memory of the page until the player saves it or throws it away.
import type { Heard } from "../../audio/messages.ts";
import type { Due } from "./song.ts";

export const TAPE_RATE = 48000; // frames of the audio device in a second
export const LONGEST = 300; // seconds; it takes 29 MB then
const FULL = 32767;

/** Seconds from the start of the recording. */
export interface Span {
  from: number;
  to: number;
}
export interface Asked {
  /** Seconds from the start of the recording to the player's stroke in time with the click. */
  time: number;
  due: Due;
}
export interface Recording {
  /** One channel, 16 bits. */
  samples: Int16Array;
  asked: Asked[];
  /** Seconds that did not arrive here; the recording is silent there. */
  missing: Span[];
}
const whole = (v: number): number => Math.round(FULL * Math.max(-1, Math.min(1, v)));

export class Tape {
  private readonly pieces: Int16Array[] = [];
  private readonly asked: Asked[] = [];
  private readonly missing: Span[] = [];
  /** The first frame; null before anything came. */
  private start: number | null = null;
  private length = 0;

  // TRLC-LINKS: REQ-SND-974
  take({ frame, samples }: Extract<Heard, { m: "heard" }>): void {
    this.start ??= frame;
    const gap = frame - this.start - this.length;
    if (gap < 0 || this.length + gap + samples.length > LONGEST * TAPE_RATE) return;
    if (gap) this.missing.push({ from: this.length / TAPE_RATE, to: (this.length + gap) / TAPE_RATE });
    if (gap) this.add(new Int16Array(gap));
    this.add(Int16Array.from(samples, whole));
  }
  // TRLC-LINKS: REQ-SND-974
  private add(piece: Int16Array): void {
    this.pieces.push(piece);
    this.length += piece.length;
  }
  /** A stroke that was due at `time`, in seconds of the audio device. */
  // TRLC-LINKS: REQ-SND-974
  ask(time: number, due: Due): void {
    this.asked.push({ time: time - (this.start ?? 0) / TAPE_RATE, due });
  }
  /** What there is; null when nothing came. */
  // TRLC-LINKS: REQ-SND-974
  end(): Recording | null {
    if (!this.length) return null;
    const samples = new Int16Array(this.length);
    let at = 0;
    for (const piece of this.pieces) {
      samples.set(piece, at);
      at += piece.length;
    }
    const inside = ({ time }: Asked) => time >= 0 && time * TAPE_RATE < this.length;
    return { samples, asked: this.asked.filter(inside), missing: this.missing };
  }
}
/** The largest sample in each of `columns` equal parts between two moments, 1 for full scale: to draw it. */
// TRLC-LINKS: REQ-SND-975
export function outline({ samples }: Recording, { from, to }: Span, columns: number): number[] {
  const wide = ((to - from) * TAPE_RATE) / columns;
  const first = from * TAPE_RATE;
  return Array.from({ length: columns }, (_, i) =>
    samples
      .subarray(Math.round(first + i * wide), Math.round(first + (i + 1) * wide))
      .reduce((top, v) => Math.max(top, Math.abs(v) / FULL), 0),
  );
}
