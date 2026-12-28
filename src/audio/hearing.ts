// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the engine tells a listener of its own: the player's input as it came, and where the backing is.
// Both carry the audio device's own count of samples, so that no delay of the page costs the player anything.
import { BLOCK } from "./instance.ts";
import type { FromEngine } from "./messages.ts";
import type { Player } from "./player.ts";

type Post = (m: FromEngine) => void;
const RATE = 48000;
/** The samples of a message: 50 ms. */
export const HEARD = 2400;

/** One channel of the input, in pieces of the same length. */
export class RawInput {
  private channel: number | null = null;
  private count = 0;
  /** The frame that follows the last sample that was taken. */
  private next = 0;
  private readonly samples = new Float32Array(HEARD); // (a message takes a copy)

  // TRLC-LINKS: REQ-SND-790
  constructor(private readonly post: Post) {}
  /** Null hears nothing. */
  // TRLC-LINKS: REQ-SND-790
  open(channel: number | null): void {
    this.channel = channel;
    this.count = 0;
  }
  /** What came at `frame`. A piece with a gap in it is dropped: its samples would stand at the wrong time. */
  // TRLC-LINKS: REQ-SND-790
  take(frame: number, input: Float32Array[]): void {
    const x = this.channel === null ? undefined : input[this.channel];
    if (!x || frame !== this.next) this.count = 0;
    if (!x) return;
    this.next = frame + x.length;
    for (let at = 0; at < x.length; ) at += this.fill(x.subarray(at), frame + at);
  }
  /** As many of the samples as the piece still takes. */
  // TRLC-LINKS: REQ-SND-790
  private fill(x: Float32Array, frame: number): number {
    const part = x.subarray(0, HEARD - this.count);
    this.samples.set(part, this.count);
    this.count += part.length;
    if (this.count === HEARD) {
      this.count = 0;
      this.post({ m: "heard", frame: frame + part.length - HEARD, samples: this.samples });
    }
    return part.length;
  }
}

/** Says at which frame the backing is at which beat, whenever that cannot be worked out from the last time. */
export class Backing {
  private changed = false;
  private told = 0;
  /** The frame that follows the last block. */
  private next = 0;

  // TRLC-LINKS: REQ-SND-790
  constructor(
    private readonly player: Player,
    private readonly post: Post,
  ) {}
  /** It was started, stopped or moved, or has another tempo. */
  // TRLC-LINKS: REQ-SND-790
  change(): void {
    this.changed = true;
  }
  /**
   * Before the block that begins at `frame`; a tempo of 0 stands still. A device can count frames in which it did not
   * ask for sound, as some do when they start: the backing is late by them from then on.
   */
  // TRLC-LINKS: REQ-SND-790
  before(frame: number, bpm: number): void {
    const moved = this.changed || (bpm > 0 && frame !== this.next);
    if (moved && (bpm || this.told)) this.tell(frame, bpm);
    this.changed = false;
    this.next = frame + BLOCK;
  }
  /** After a block that began at sample `from` of the phrase and ended at `frame`: did the phrase begin anew? */
  // TRLC-LINKS: REQ-SND-790
  after(frame: number, from: number): void {
    if (this.player.sample < from)
      this.post({ m: "backing", frame: frame - this.player.sample, beat: 0, bpm: this.told });
  }
  // TRLC-LINKS: REQ-SND-790
  private tell(frame: number, bpm: number): void {
    const beat = (this.player.sample / RATE) * ((bpm || this.told) / 60);
    this.told = bpm;
    this.post({ m: "backing", frame, beat, bpm });
  }
}
