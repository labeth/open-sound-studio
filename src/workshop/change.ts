// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Says in words what a part did to the signal, from what was measured before and behind it.

import { latenessOf, remainder } from "./later.ts";
import { decibels, type Measured } from "./measure.ts";
import { onceFor } from "./once.ts";

const FFT = 2048;
/** Real spectrum of `x` from `at`, in dB for each of FFT/2 bins (radix 2, Hann window). */
// TRLC-LINKS: REQ-SND-967
export function spectrumAt(x: Float32Array, at: number, size = FFT): Float32Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const bits = Math.log2(size);
  for (let i = 0; i < size; i++) {
    let j = 0;
    for (let b = 0; b < bits; b++) j |= ((i >> b) & 1) << (bits - 1 - b);
    re[j] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  }
  for (let half = 1; half < size; half *= 2) butterflies(re, im, half);
  const db = (_: number, i: number) => 10 * Math.log10(1e-12 + (16 * (re[i] ** 2 + im[i] ** 2)) / size ** 2);
  return Float32Array.from({ length: size / 2 }, db);
}
// TRLC-LINKS: REQ-SND-967
function butterflies(re: Float64Array, im: Float64Array, half: number): void {
  for (let k = 0; k < half; k++) {
    const [c, s] = [Math.cos((Math.PI * k) / half), -Math.sin((Math.PI * k) / half)];
    for (let i = k; i < re.length; i += 2 * half) {
      const j = i + half;
      const [r, m] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c];
      [re[j], im[j]] = [re[i] - r, im[i] - m];
      [re[i], im[i]] = [re[i] + r, im[i] + m];
    }
  }
}
/** Where treble begins, and where its sharp top does, in Hz. */
const TREBLE = [1500, 5000];
const NO_TREBLE = -45; // dB: less is not heard
/** The energy of each step of the spectrum, over the whole phrase. What comes out of one part goes into the next. */
const energies = (x: Float32Array) => spectra(x, "");
const spectra = onceFor(energiesOf);
// TRLC-LINKS: REQ-SND-967
function energiesOf(x: Float32Array): Float64Array {
  const sum = new Float64Array(FFT / 2);
  for (let at = 0; at + FFT <= x.length; at += Math.max(FFT, Math.floor(x.length / 48))) {
    spectrumAt(x, at).forEach((db, i) => (sum[i] += 10 ** (db / 10)));
  }
  return sum;
}
const total = (e: Float64Array): number => e.reduce((s, v) => s + v, 1e-9);
/** The part of the energy that lies above a frequency, in dB. */
// TRLC-LINKS: REQ-SND-967
function above(e: Float64Array, hz: number): number {
  const high = e.subarray(Math.ceil((hz * FFT) / 48000)).reduce((s, v) => s + v, 0);
  return Math.max(NO_TREBLE, decibels(Math.sqrt(high / total(e))));
}
/** How much brighter it became: in the treble or in its top, wherever more happened. */
// TRLC-LINKS: REQ-SND-967
function brighter(a: Float64Array, b: Float64Array): number {
  const by = TREBLE.map((hz) => above(b, hz) - above(a, hz));
  return by.reduce((most, x) => (Math.abs(x) > Math.abs(most) ? x : most));
}
const NEW = 100; // so many times the energy, there or beside it: a tone that was not there
/** The part of the energy that lies where nothing was, in dB. */
// TRLC-LINKS: REQ-SND-967
function fresh(a: Float64Array, b: Float64Array): number {
  const gain = Math.max(1, total(b) / total(a));
  const had = (i: number) => Math.max(...a.subarray(Math.max(0, i - 2), i + 3)) * gain;
  const added = b.reduce((s, v, i) => (v > NEW * had(i) ? s + v : s), 0);
  return decibels(Math.sqrt(added / total(b)));
}
const PIECE = 2400; // samples: 50 ms
/** The level of each 50 ms, in dB, the quietest first. */
// TRLC-LINKS: REQ-SND-967
function course(wave: Float32Array): number[] {
  const power = Array.from({ length: Math.floor(wave.length / PIECE) }, (_, i) =>
    wave.subarray(i * PIECE, (i + 1) * PIECE).reduce((s, v) => s + v * v, 0),
  );
  return power.map((x) => decibels(Math.sqrt(x / PIECE))).sort((a, b) => a - b);
}
/** The level of the gaps between the notes, against the loudest tenth of a second. */
// TRLC-LINKS: REQ-SND-967
function gaps({ wave, loud }: Measured): number {
  const all = course(wave);
  return Math.max(DEEP, (all[Math.floor(0.2 * all.length)] ?? DEEP) - loud);
}
const LOUD = 8; // dB below the loudest: a note that fell this far has faded
/** For how much of the phrase the notes are loud, in dB. Later is not longer: a delay does not change it. */
// TRLC-LINKS: REQ-SND-967
function lasting({ wave, loud }: Measured): number {
  const all = course(wave);
  return 10 * Math.log10((1 + all.filter((x) => x > loud - LOUD).length) / (1 + all.length));
}
const DEEP = -45;
const SILENT = -66;
const SAME = -40;
/** A difference in dB with a word for each direction; it is said from `least` on. */
interface Fact {
  by: number;
  least: number;
  more: string;
  less: string;
}
const shown = (db: number) => Number(db.toFixed(0));
/** The difference of the figures as they are shown, or a reader would find it wrong. */
// TRLC-LINKS: REQ-SND-967
function levelFact(a: Measured, b: Measured): Fact {
  const by = shown(b.loud) - shown(a.loud);
  return { by, least: 1.5, more: `${by} dB louder`, less: `${-by} dB quieter` };
}
/** Every way in which the tone and the course of `b` can differ from `a`. */
// TRLC-LINKS: REQ-SND-967
function factsOf(a: Measured, b: Measured, pressed: boolean): Fact[] {
  const [ea, eb] = [energies(a.wave), energies(b.wave)];
  return [
    { by: brighter(ea, eb), least: 3, more: "Brighter", less: "Darker" },
    {
      by: gaps(b) - gaps(a),
      least: 3,
      more: "Fills the gaps between the notes",
      less: "Deeper gaps between the notes",
    },
    {
      by: lasting(b) - lasting(a),
      least: 2,
      more: "Notes keep their level longer",
      less: "Notes fade after their start",
    },
    {
      by: pressed ? Math.min(0, b.peak - b.loud - (a.peak - a.loud)) : 0,
      least: 2,
      more: "",
      less: "Tops pressed flat",
    },
    { by: Math.max(0, fresh(ea, eb) + 23), least: 3, more: "Adds tones that were not there", less: "" },
  ];
}
/** When one of the two is silent there is nothing to compare. */
// TRLC-LINKS: REQ-SND-967
function ofSilence(a: Measured, b: Measured): string | null {
  const before = a.loud < SILENT;
  if (b.loud < SILENT) return before ? "Silent before and after" : "Nothing is left of it";
  return before ? "Here the sound begins" : null;
}
/** A piece of what was measured, with its own levels. */
// TRLC-LINKS: REQ-SND-967
function piece(m: Measured, from: number, to: number): Measured {
  const wave = m.wave.subarray(from, to);
  const peak = decibels(wave.reduce((a, x) => Math.max(a, Math.abs(x)), 0));
  return { ...m, wave, peak, loud: loudestOf(wave) };
}
const TENTH = 4800; // samples
// TRLC-LINKS: REQ-SND-967
function loudestOf(wave: Float32Array): number {
  const powers = Array.from({ length: Math.max(1, Math.floor(wave.length / TENTH)) }, (_, i) =>
    wave.subarray(i * TENTH, (i + 1) * TENTH).reduce((s, v) => s + v * v, 0),
  );
  return decibels(Math.sqrt(Math.max(...powers) / TENTH));
}
// TRLC-LINKS: REQ-SND-967
function timeText(samples: number): string {
  const ms = samples / 48;
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;
}
// TRLC-LINKS: REQ-SND-967
function lateText(late: number, same: boolean): string {
  return `${same ? "The same, " : ""}${timeText(late)} later`;
}
/** Two signals from the same moments of what was played. */
// TRLC-LINKS: REQ-SND-967
function sameMoments(a: Measured, b: Measured): { late: number; x: Measured; y: Measured } {
  const late = latenessOf(a.wave, b.wave);
  if (!late) return { late, x: a, y: b };
  return { late, x: piece(a, 0, a.wave.length - late), y: piece(b, late, b.wave.length) };
}
const weight = (f: Fact) => Math.abs(f.by) / f.least;
/** What can be said of facts that are large enough, the biggest first. */
// TRLC-LINKS: REQ-SND-967
function said(facts: Fact[]): string[] {
  const big = facts.filter((f) => weight(f) >= 1).sort((x, y) => weight(y) - weight(x));
  return big.map((f) => (f.by > 0 ? f.more : f.less));
}
/** One to three short facts, the biggest first. Only a block that flattens can press the tops of a wave:
 * a filter or a fading note changes their height too, for other reasons. What only comes later is compared
 * with the moments that it was made from; what is then the same but for its level has no other tone. */
// TRLC-LINKS: REQ-SND-967
export function whatChanged(a: Measured, b: Measured, pressed: boolean): string[] {
  const silence = ofSilence(a, b);
  if (silence) return [silence];
  const { late, x, y } = sameMoments(a, b);
  const same = remainder(x.wave, y.wave) < SAME;
  // the end of the phrase may hide its loudest note from the later signal: that is no change of level
  const level = Math.abs(y.loud - x.loud) < 1 ? [] : [levelFact(a, b)];
  const other = same ? [] : factsOf(x, y, pressed);
  const facts = said([...level, ...other]);
  if (late) return [lateText(late, said(other).length === 0), ...facts.slice(0, 2)];
  if (facts.length) return facts.slice(0, 3);
  return [same ? "It does nothing here" : "Hardly a difference here"];
}
