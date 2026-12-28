// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Where the song is at each moment of the audio device. The backing goes round, one bar or more at a time, and its beat
// is 0 again at each turn; the beats of the run go on.
import type { Heard } from "../../audio/messages.ts";

type Backing = Extract<Heard, { m: "backing" }>;
export interface Anchor {
  /** Seconds of the audio device, and the beat of the run at that moment. */
  time: number;
  beat: number;
  /** Beats in a second; 0 stands still. */
  speed: number;
}
const FRAMES = 48000; // in a second
const KEPT = 16;

export class Beats {
  private anchors: Anchor[] = [];
  private readonly round: number;
  private readonly first: number;

  /** `round`: beats of the backing until it begins again; `first`: the beat of the run at which it starts. */
  // TRLC-LINKS: REQ-SND-919
  constructor(round: number, first: number) {
    this.round = round;
    this.first = first;
  }
  // TRLC-LINKS: REQ-SND-919
  take({ frame, beat, bpm }: Backing): Anchor {
    const time = frame / FRAMES;
    const last = this.anchors.at(-1);
    const turns = last ? Math.round((this.on(last, time) - this.first - beat) / this.round) : 0;
    const now = { time, beat: this.first + turns * this.round + beat, speed: bpm / 60 };
    this.anchors = [...this.anchors, now].slice(-KEPT);
    return now;
  }
  // TRLC-LINKS: REQ-SND-919
  private on(a: Anchor, time: number): number {
    return a.beat + (time - a.time) * a.speed;
  }
  /** The moment of a beat, in seconds; null before the backing has started. */
  // TRLC-LINKS: REQ-SND-919
  timeOf(beat: number): number | null {
    const a = this.anchors.findLast((x) => x.beat <= beat) ?? this.anchors[0];
    return a?.speed ? a.time + (beat - a.beat) / a.speed : null;
  }
  // TRLC-LINKS: REQ-SND-919
  beatAt(time: number): number | null {
    const a = this.anchors.findLast((x) => x.time <= time) ?? this.anchors[0];
    return a ? this.on(a, time) : null;
  }
}
