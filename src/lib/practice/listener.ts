// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Listens to the player's input while it comes, and says what it was: the string that is tuned, the clicks that were
// played along, the strums that teach it this guitar, and in a run every note, chord and stroke. It is told only what
// the audio device counts, so it says the same whether it is asked at once or late.
import type { Heard } from "../../audio/messages.ts";
import { attacks } from "./attack.ts";
import { Beats } from "./beats.ts";
import { pieceAt } from "./evidence.ts";
import { hear } from "./hear.ts";
import { type Learned, learnedFrom } from "./lean.ts";
import type { Mark, Strictness } from "./mark.ts";
import type { Struck } from "./rises.ts";
import type { HeardStroke } from "./rounds.ts";
import { Signal } from "./signal.ts";
import type { Due } from "./song.ts";
import { AFTER, type Ear, type Strum } from "./strum.ts";
import { dampedOf, markStrum, patienceOf, type StrumQuestion, spanOf, wayOf } from "./strummark.ts";
import { type Recording, Tape } from "./tape.ts";
import { type Tuned, tuned } from "./tuner.ts";

/** What is played, and how it is heard. Beats are those of the song. */
export interface Run {
  dues: readonly Due[];
  /** The beat at which the backing starts, which is where the count-in begins, and its beats until it goes round. */
  first: number;
  round: number;
  /** Seconds from a click of the backing to the player's note in time with it, as `offset` below measured it. */
  offset: number;
  lean: number;
  strictness: Strictness;
  /** The first of the notes that is played: a run can begin in the middle. */
  start: number;
}
export type Ask =
  /** With `tape` the input is recorded until the next thing that is asked. */
  | { m: "run"; run: Run; tape?: boolean }
  | { m: "tune" }
  /** The backing clicks COUNT_IN times, and then `clicks` times for the player to play along. */
  | { m: "clicks"; clicks: number }
  /** The player strums this chord: half of the times down, then half of them up. */
  | { m: "strums"; chord: Struck[]; count: number }
  | { m: "rest" };
export type Told =
  | { m: "mark"; mark: Mark; stroke: HeardStroke | null; others: HeardStroke[] }
  | { m: "tuned"; tuned: Tuned | null }
  | { m: "offset"; offset: number | null }
  | { m: "strums"; heard: number; learned: Learned | null }
  /** What was recorded; null when nothing came. */
  | { m: "taped"; recording: Recording | null }
  /** The largest sample of the last piece, 1 for full scale. */
  | { m: "level"; peak: number }
  /** The beat of the run at a moment of the audio device, in seconds, and the beats in a second from then on. */
  | { m: "beat"; time: number; beat: number; speed: number }
  | { m: "lost"; why: "ended" | "clock" };

const LEAD = 0.35; // seconds of signal before a moment that the looks at it need
const TUNE_EVERY = 0.15;
const LOOK = 0.3; // seconds of a string that is tuned
export const COUNT_IN = 4;
const TOO_FAR = 0.35; // seconds from a click within which a note belongs to it
const EVEN = 0.035; // seconds that the notes may differ from click to click
const STRUM_LOOK = 0.4;
type Job = () => void;
/** A note in time; its moments in seconds. */
type Moment = Omit<StrumQuestion, "chord">;
const median = (v: number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1];

export class Listener {
  private signal = new Signal();
  private beats = new Beats(1, 0);
  private job: Job = () => {};
  /** Only while a run is played that the player wants to be recorded. */
  private tape: Tape | null = null;
  private readonly ear: Ear;
  private readonly tell: (t: Told) => void;

  // TRLC-LINKS: REQ-SND-919
  constructor(ear: Ear, tell: (t: Told) => void) {
    this.ear = ear;
    this.tell = tell;
  }
  // TRLC-LINKS: REQ-SND-919
  take(h: Heard): void {
    if (h.m === "heard") return this.hear(h);
    if (h.m === "backing") return this.tell({ m: "beat", ...this.beats.take(h) });
    this.signal = new Signal();
    this.job = () => {};
    this.tape = null;
    this.tell({ m: "lost", why: h.m });
  }
  // TRLC-LINKS: REQ-SND-919
  private hear(h: Extract<Heard, { m: "heard" }>): void {
    const { frame, samples } = h;
    this.signal.take(frame, samples);
    this.tape?.take(h);
    this.tell({ m: "level", peak: samples.reduce((top, v) => Math.max(top, Math.abs(v)), 0) });
    this.job();
  }
  // TRLC-LINKS: REQ-SND-919
  ask(a: Ask): void {
    this.endTape();
    if (a.m === "run") this.job = this.running(a.run, a.tape);
    else if (a.m === "tune") this.job = this.tuning();
    else if (a.m === "clicks") this.job = this.clicking(a.clicks);
    else if (a.m === "strums") this.job = this.learning(a.chord, a.count);
    else this.job = () => {};
  }
  // TRLC-LINKS: REQ-SND-974
  private endTape(): void {
    if (this.tape) this.tell({ m: "taped", recording: this.tape.end() });
    this.tape = null;
  }

  // --- a run ---
  // TRLC-LINKS: REQ-SND-919, REQ-SND-974
  private running(run: Run, tape = false): Job {
    if (tape) this.tape = new Tape();
    this.beats = new Beats(run.round, run.first);
    let next = run.start;
    let taped = run.start;
    return () => {
      while (this.taped(run, taped)) taped++;
      while (next < run.dues.length && this.marked(run, next)) next++;
    };
  }
  /** Tells the recording when a note was due; false until then. */
  // TRLC-LINKS: REQ-SND-974
  private taped(run: Run, i: number): boolean {
    const due = this.tape && this.dueAt(run, i);
    if (typeof due !== "number" || this.signal.end < due) return false;
    this.tape!.ask(due, run.dues[i]);
    return true;
  }
  /** The moment at which the player's note for a beat comes in. */
  // TRLC-LINKS: REQ-SND-919
  private dueAt(run: Run, i: number): number | null {
    const time = run.dues[i] && this.beats.timeOf(run.dues[i].at);
    return typeof time === "number" ? time + run.offset : null;
  }
  /** When a note is due and when those before and after it are; null before the backing has started. */
  // TRLC-LINKS: REQ-SND-919
  private question(run: Run, index: number): Moment | null {
    const due = this.dueAt(run, index);
    if (due === null) return null;
    const { at, length, stroke } = run.dues[index];
    const end = this.beats.timeOf(at + length)! + run.offset;
    // Before the first note there is nothing of the song: as much is listened to as after it.
    const before = this.dueAt(run, index - 1) ?? 2 * due - end;
    return { index, due, before, after: this.dueAt(run, index + 1) ?? end, stroke };
  }
  /** Marks a note when all of it has come; false until then. */
  // TRLC-LINKS: REQ-SND-919
  private marked(run: Run, index: number): boolean {
    const q = this.question(run, index);
    if (!q) return false;
    const to = q.due + patienceOf(q);
    if (this.signal.end < to) return false;
    const from = spanOf(q).from - LEAD;
    const x = this.signal.cut(from, to);
    const inside = { ...q, due: q.due - from, before: q.before - from, after: q.after - from };
    this.tell({ m: "mark", ...(x ? this.answer(run, inside, x) : lost(index)) });
    return true;
  }
  // TRLC-LINKS: REQ-SND-919
  private answer(run: Run, q: Moment, x: Float32Array) {
    const { notes } = run.dues[q.index];
    const chord = notes.flatMap((n): Struck[] => (n.string === undefined ? [] : [[n.pitch, n.string]]));
    if (chord.length < 3)
      return { mark: hear(x, { ...q, asked: notes.map((n) => n.pitch) }, run.strictness), stroke: null, others: [] };
    const { mark, strum, others } = markStrum(x, { ...q, chord }, { ear: this.ear, strictness: run.strictness });
    const start = this.dueAt(run, q.index)! - q.due;
    const heard = (s: Strum): HeardStroke => ({
      ...{ at: this.beats.beatAt(start + s.at - run.offset)!, way: wayOf(s, run.lean), sure: s.way - run.lean },
      ...{ muted: dampedOf(s), there: s.there, level: s.level },
    });
    return { mark, stroke: strum && heard(strum), others: others.map(heard) };
  }

  // --- before a run ---
  // TRLC-LINKS: REQ-SND-918
  private tuning(): Job {
    let last = 0;
    return () => {
      const { end } = this.signal;
      if (end - last < TUNE_EVERY) return;
      last = end;
      const x = this.signal.cut(end - LOOK - LEAD, end);
      this.tell({ m: "tuned", tuned: x && tuned(pieceAt(x, LEAD, LEAD + LOOK)) });
    };
  }
  /** Measures the way from a click to the note that is played with it: the computer's and the player's delay as one. */
  // TRLC-LINKS: REQ-SND-920
  private clicking(clicks: number): Job {
    this.beats = new Beats(clicks + COUNT_IN, -COUNT_IN);
    const offs: number[] = [];
    let next = 0;
    return () => {
      const due = this.beats.timeOf(next);
      if (next >= clicks || due === null || this.signal.end < due + TOO_FAR + 0.05) return;
      offs.push(...this.strikeNear(due));
      if (++next === clicks) this.tell({ m: "offset", offset: offsetOf(offs, clicks) });
    };
  }
  /** Seconds from a click to the nearest strike, if there is one. */
  // TRLC-LINKS: REQ-SND-920
  private strikeNear(due: number): number[] {
    const x = this.signal.cut(due - TOO_FAR, due + TOO_FAR + 0.05);
    const near = x ? attacks(x, 0.03, 2 * TOO_FAR).map((t) => t - TOO_FAR) : [];
    return near.sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 1);
  }
  /** Waits for strums, first those down and then those up, and learns from them how this guitar sounds. */
  // TRLC-LINKS: REQ-SND-921
  private learning(chord: Struck[], count: number): Job {
    let looked = this.signal.end;
    const heard: Strum[] = [];
    return () => {
      const to = looked + STRUM_LOOK;
      if (heard.length >= count || this.signal.end < to + AFTER) return;
      const from = looked - LEAD;
      const x = this.signal.cut(from, to + AFTER);
      looked = to;
      if (!x) return;
      const found = this.ear(x, { from: LEAD, to: LEAD + STRUM_LOOK }, chord);
      if (!found.length) return;
      heard.push(...found);
      this.tell({
        m: "strums",
        heard: heard.length,
        learned: heard.length < count ? null : learnedFrom(heard.slice(0, count)),
      });
    };
  }
}
/** Some of the signal was lost: that is not the player's fault. */
// TRLC-LINKS: REQ-SND-919
function lost(index: number): { mark: Mark; stroke: null; others: [] } {
  const mark: Mark = { index, verdict: "unsure", off: null, timing: null, wrong: [], unsure: [], lost: true };
  return { mark, stroke: null, others: [] };
}
/** The middle of the ways; null when too few notes came, or they differ too much to say. */
// TRLC-LINKS: REQ-SND-920
export function offsetOf(offs: number[], clicks: number): number | null {
  if (offs.length < 0.75 * clicks) return null;
  const middle = median(offs);
  return median(offs.map((o) => Math.abs(o - middle))) > EVEN ? null : middle;
}
