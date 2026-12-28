// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Which voice plays which note: the rules of crates/soundc/c/voices.h, step by step, so that an
// instrument answers in the page as on the unit. test/alloc.test.ts plays the same events to both.

/** Blocks of silence after which a released voice sleeps, and the peak that counts as silence. */
export const QUIET_BLOCKS = 150;
const AUDIBLE = 1e-5;
const STACK = 16;

export interface Strike {
  note: number;
  vel: number;
}
/** What a voice does in the next block: nothing new, a new note, or the new pitch only. */
type Pending = "steady" | "attack" | "glide";
export interface Voice {
  note: number;
  vel: number;
  held: boolean;
  sustained: boolean;
  pending: Pending;
  asleep: boolean;
  /** The controls as they are. */
  freq: number;
  /** The number of the note that `freq` is of. */
  key: number;
  gain: number;
  gate: number;
}
interface Slept extends Voice {
  quiet: number;
  age: number;
}
// TRLC-LINKS: REQ-SND-709
function pitch(note: number): Pick<Voice, "freq" | "key"> {
  return { freq: 440 * 2 ** ((note - 69) / 12), key: note };
}

export class Allocator {
  /** Of the control `legato`: with one voice, a note that follows a held one has no new start. */
  legato = false;
  readonly voices: readonly Voice[];
  private readonly all: Slept[];
  /** With one voice: the notes held, of which the last sounds. */
  private stack: Strike[] = [];
  private clock = 0;
  private pedal = false;

  // TRLC-LINKS: REQ-SND-709
  constructor(count: number) {
    this.all = Array.from({ length: count }, () => ({
      ...{ note: 0, vel: 0, held: false, sustained: false, pending: "steady" as const, asleep: true },
      ...{ freq: 0, key: 0, gain: 0, gate: 0, quiet: 0, age: 0 },
    }));
    this.voices = this.all;
  }
  // TRLC-LINKS: REQ-SND-709
  private start(v: Slept, s: Strike): void {
    v.note = s.note;
    v.vel = s.vel;
    v.held = true;
    v.sustained = false;
    v.pending = "attack";
    v.age = ++this.clock;
  }
  /** The lowest note that a key or the pedal holds, the new one included. */
  // TRLC-LINKS: REQ-SND-709
  private lowest(note: number): number {
    const held = this.all.filter((v) => v.held || v.sustained);
    return Math.min(note, ...held.map((v) => v.note));
  }
  /** One that plays the note already, then a sleeping one, a released one, a held one, and the lowest held
   * note `low` last; the oldest first. */
  // TRLC-LINKS: REQ-SND-709
  private rank(v: Slept, note: number, low: number): [kind: number, age: number] {
    const age = this.clock - v.age;
    if (v.asleep && v.pending === "steady") return [3, age];
    if (v.note === note) return [4, 0];
    if (!v.held && !v.sustained) return [2, age];
    return [v.note === low ? 0 : 1, age];
  }
  // TRLC-LINKS: REQ-SND-709
  private pick(note: number): Slept {
    const low = this.lowest(note);
    const better = (a: Slept, b: Slept) => {
      const [x, y] = [this.rank(a, note, low), this.rank(b, note, low)];
      return (y[0] - x[0] || y[1] - x[1]) > 0 ? b : a;
    };
    return this.all.reduce(better);
  }
  /** One voice: the last held note sounds. */
  // TRLC-LINKS: REQ-SND-709
  private lastNote(glide: boolean): void {
    const [v] = this.all;
    const attacks = v.pending === "attack";
    this.start(v, this.stack.at(-1)!);
    if (glide && !attacks) v.pending = "glide";
  }
  // TRLC-LINKS: REQ-SND-709
  private unhold(note: number): void {
    this.stack = this.stack.filter((s) => s.note !== note);
  }
  // TRLC-LINKS: REQ-SND-709
  noteOn(s: Strike): void {
    if (this.all.length > 1) return this.start(this.pick(s.note), s);
    const sounding = this.all[0].held || this.all[0].sustained;
    this.unhold(s.note);
    if (this.stack.length === STACK) this.stack.shift();
    this.stack.push({ note: s.note, vel: s.vel });
    this.lastNote(this.legato && sounding);
  }
  // TRLC-LINKS: REQ-SND-709
  noteOff(note: number): void {
    this.unhold(note);
    if (!this.stack.length) this.release(note);
    else if (this.all[0].note === note) this.lastNote(this.legato);
  }
  // TRLC-LINKS: REQ-SND-709
  private release(note: number): void {
    for (const v of this.all.filter((x) => x.held && x.note === note)) {
      v.held = false;
      v.sustained = this.pedal;
    }
  }
  // TRLC-LINKS: REQ-SND-709
  sustain(on: boolean): void {
    this.pedal = on;
    if (!on) for (const v of this.all) v.sustained = false;
  }
  // TRLC-LINKS: REQ-SND-709
  allOff(): void {
    this.stack = [];
    this.sustain(false);
    for (const v of this.all) v.held = false;
  }
  /** All voices sleep at once. */
  // TRLC-LINKS: REQ-SND-708
  clear(): void {
    this.allOff();
    for (const v of this.all) Object.assign(v, { pending: "steady", asleep: true, gate: 0 });
  }
  /** Sets the controls of voice `k` for this block; true if one changed. */
  // TRLC-LINKS: REQ-SND-709
  step(k: number): boolean {
    const v = this.all[k];
    if (v.pending === "glide") {
      Object.assign(v, pitch(v.note));
      v.pending = "steady";
      return true;
    }
    return v.gate ? this.close(v) : this.open(v);
  }
  // TRLC-LINKS: REQ-SND-709
  private close(v: Slept): boolean {
    if (v.pending === "steady" && (v.held || v.sustained)) return false;
    v.gate = 0;
    return true;
  }
  // TRLC-LINKS: REQ-SND-709
  private open(v: Slept): boolean {
    if (v.pending === "steady") return false;
    Object.assign(v, { ...pitch(v.note), gain: v.vel, gate: 1, pending: "steady", asleep: false });
    return true;
  }
  /** Puts voice `k` to sleep that was released and is silent for long enough. */
  // TRLC-LINKS: REQ-SND-709
  listen(k: number, peak: number): void {
    const v = this.all[k];
    v.quiet = v.gate || v.pending !== "steady" || peak > AUDIBLE ? 0 : v.quiet + 1;
    if (v.quiet >= QUIET_BLOCKS) v.asleep = true;
  }
}
