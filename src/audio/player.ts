// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Plays a phrase, block by block: sound for the input, or notes for the chains.
import { BLOCK } from "./instance.ts";
import type { Phrase } from "./messages.ts";
import type { NoteEvent, Stereo } from "./voices.ts";

type Audio = Extract<Phrase, { t: "audio" }>;
type Notes = Extract<Phrase, { t: "notes" }>;

export class Player {
  private phrase: Phrase | null = null;
  private pos = 0;
  private next = 0;

  // TRLC-LINKS: REQ-SND-711
  load(p: Phrase | null): void {
    const follows = p?.t === "notes" && this.phrase?.t === "notes" && p.length === this.phrase.length;
    this.phrase = p;
    if (!follows) return this.rewind();
    // A pattern that was changed while it plays goes on from where it was.
    const next = p.events.findIndex((e) => e.at >= this.pos);
    this.next = next < 0 ? p.events.length : next;
  }
  // TRLC-LINKS: REQ-SND-711
  rewind(): void {
    this.pos = this.next = 0;
  }
  /** The sample of the phrase that comes next. */
  // TRLC-LINKS: REQ-SND-790
  get sample(): number {
    return this.pos;
  }
  /** Place in the phrase, 0..1. */
  // TRLC-LINKS: REQ-SND-711
  get place(): number {
    const p = this.phrase;
    if (!p) return 0;
    return this.pos / (p.t === "audio" ? p.left.length : p.length);
  }
  /** Adds the next block of sound to `to`, or sends the notes that are due in it. */
  // TRLC-LINKS: REQ-SND-711
  block(to: Stereo, send: (e: NoteEvent) => void): void {
    if (this.phrase?.t === "audio") this.audio(this.phrase, to);
    else if (this.phrase) this.notes(this.phrase, send);
  }
  // TRLC-LINKS: REQ-SND-711
  private audio(p: Audio, to: Stereo): void {
    const right = p.right ?? p.left;
    for (let i = 0; i < BLOCK; i++) {
      to.l[i] += p.left[this.pos];
      to.r[i] += right[this.pos];
      this.pos = (this.pos + 1) % p.left.length;
    }
  }
  // TRLC-LINKS: REQ-SND-711
  private notes(p: Notes, send: (e: NoteEvent) => void): void {
    while (p.events[this.next]?.at < this.pos + BLOCK) send(p.events[this.next++].e);
    this.pos += BLOCK;
    if (this.pos >= p.length) this.rewind();
  }
}
