// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whether an input is one string or several at once: one string repeats itself from period to period, and the sum of
// several does not, or only with a period that none of them has.
// (The normalised difference of de Cheveigné and Kawahara, "YIN", 2002.)

/** Every fourth sample of 48 kHz is enough for the fundamentals. */
const STEP = 4;
const RATE = 48000 / STEP;
/** Periods from 1000 Hz down to the low B of a bass. */
const SHORTEST = Math.floor(RATE / 1000);
const LONGEST = Math.ceil(RATE / 30);
/** Below this a guitar has no string, but two of its strings may have a common period. */
const GUITAR = Math.ceil(RATE / 72);
const WINDOW = 512;
/** Samples of the input that one look needs. */
export const LOOK = (WINDOW + LONGEST) * STEP;
/** Below this mean square (-50 dB) nothing is played. */
const QUIET = 1e-5;
/** A bass string has at least this share of its power where two strings of a guitar have none. */
const OWN = 0.01;
/** From here on a look is no single string. */
const UNLIKE = 0.2;
/** The same below the strings of a guitar, where chords have common periods: one string, or not to be said. */
const BASS = 0.02;
const UNSURE = 0.2;

/** Several notes at once? Null in a pause, and when it could be a bass string as well as a chord. */
// TRLC-LINKS: REQ-SND-791
export function severalNotes(input: Float32Array): boolean | null {
  const x = thinned(input);
  if (power(x) < QUIET) return null;
  const unlike = unlikeness(x);
  if (periodOf(unlike, [SHORTEST, GUITAR], UNLIKE)) return false;
  const bass = periodOf(unlike, [GUITAR, LONGEST], UNSURE);
  if (!bass || ownShare(x, bass) < OWN) return true;
  return unlike[bass] < BASS ? false : null;
}
/** The last samples, each the mean of four. */
// TRLC-LINKS: REQ-SND-791
function thinned(input: Float32Array): Float32Array {
  const from = input.length - LOOK;
  return Float32Array.from({ length: LOOK / STEP }, (_, i) => {
    let s = 0;
    for (let k = 0; k < STEP; k++) s += input[from + i * STEP + k];
    return s / STEP;
  });
}
// TRLC-LINKS: REQ-SND-791
function power(x: Float32Array): number {
  return x.reduce((s, v) => s + v * v, 0) / x.length;
}
/** How far the input is from repeating itself after each number of samples: 0 for a tone, 1 for noise. */
// TRLC-LINKS: REQ-SND-791
function unlikeness(x: Float32Array): number[] {
  const unlike = [1];
  let sum = 0;
  for (let lag = 1; lag <= LONGEST; lag++) {
    const d = difference(x, lag);
    sum += d;
    unlike.push((d * lag) / sum);
  }
  return unlike;
}
/** The first period with which the input repeats itself, between two. */
// TRLC-LINKS: REQ-SND-791
function periodOf(unlike: number[], [from, to]: [number, number], most: number): number | null {
  let at = from;
  while (at <= to && unlike[at] >= most) at++;
  if (at > to) return null;
  while (unlike[at + 1] < unlike[at]) at++;
  return at;
}
// TRLC-LINKS: REQ-SND-791
function difference(x: Float32Array, lag: number): number {
  let d = 0;
  for (let i = 0; i < WINDOW; i++) d += (x[i] - x[i + lag]) ** 2;
  return d;
}
/** Two strings a fifth or a fourth apart have none of these multiples of their common frequency; one string has. */
const ITS_OWN = [1, 5, 7];
/** The share of the power that is in these multiples, over two periods. */
// TRLC-LINKS: REQ-SND-791
function ownShare(x: Float32Array, period: number): number {
  const two = x.subarray(0, 2 * period);
  const at = (k: number) => {
    const w = (2 * Math.PI * k) / period;
    const re = two.reduce((s, v, i) => s + v * Math.cos(w * i), 0);
    const im = two.reduce((s, v, i) => s + v * Math.sin(w * i), 0);
    return re ** 2 + im ** 2;
  };
  return (2 * ITS_OWN.reduce((s, k) => s + at(k), 0)) / (two.length ** 2 * power(two));
}

/** Looks that are remembered. */
const LOOKS = 20;
const MANY = 0.6;
const FEW = 0.3;
/** Says "a chord" when most of the last looks were one, and takes it back when few are. */
export class ChordWatch {
  private seen: boolean[] = [];
  chord = false;
  // TRLC-LINKS: REQ-SND-791
  look(input: Float32Array): boolean {
    const now = severalNotes(input);
    if (now === null) return this.chord;
    this.seen = [...this.seen, now].slice(-LOOKS);
    const share = this.seen.filter(Boolean).length / LOOKS;
    if (this.seen.length === LOOKS) this.chord = share > (this.chord ? FEW : MANY);
    return this.chord;
  }
}
