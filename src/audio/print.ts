// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A sound's print: loudness and brightness over the test phrase of its class, 96 columns.
import { Chain, ModuleNode, type ModuleSpec } from "./dsp.ts";
import { BLOCK } from "./instance.ts";
import type { Phrase } from "./messages.ts";
import { Player } from "./player.ts";
import { type Stereo, stereo } from "./voices.ts";

export const COLUMNS = 96;
const RATE = 48000;
const SECONDS = 5;
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const LOWEST = 100; // Hz, brightness 0
const OCTAVES = Math.log(80); // to 8 kHz, brightness 1

/** The output of a phrase through a chain, without a sound card. */
export function* render(chain: Chain, p: Phrase | null, blocks: number): Generator<Stereo, void, void> {
  const player = new Player();
  const input = stereo();
  player.load(p);
  for (let b = 0; b < blocks; b++) {
    input.l.fill(0);
    input.r.fill(0);
    player.block(input, (e) => chain.event(e));
    chain.process(input);
    yield chain.out;
  }
}

interface Column {
  /** Energy of the signal and of its difference from sample to sample. */
  sum: number;
  diff: number;
}
/** Two characters per column: height, brightness. */
// TRLC-LINKS: REQ-SND-717
export function renderPrint(spec: ModuleSpec, p: Phrase | null): string {
  const blocks = Math.floor((SECONDS * RATE) / BLOCK);
  const cols = Array.from({ length: COLUMNS }, (): Column => ({ sum: 0, diff: 0 }));
  let last = 0;
  let b = 0;
  for (const out of render(new Chain([new ModuleNode(spec, RATE)]), p, blocks))
    last = measure(cols[Math.floor((b++ * COLUMNS) / blocks)], out, last);
  const top = Math.max(...cols.map((c) => c.sum), 1e-12);
  return cols.map((c) => digit(Math.sqrt(c.sum / top)) + digit(brightness(c))).join("");
}
// TRLC-LINKS: REQ-SND-717
function measure(c: Column, out: Stereo, last: number): number {
  let was = last;
  for (let i = 0; i < BLOCK; i++) {
    const x = 0.5 * (out.l[i] + out.r[i]);
    if (!Number.isFinite(x)) throw new Error("the sound produces values that are not numbers");
    c.sum += x * x;
    c.diff += (x - was) ** 2;
    was = x;
  }
  return was;
}
/** The rms of the difference over the rms is 2 sin(w/2) for one frequency; on a log scale. */
// TRLC-LINKS: REQ-SND-717
function brightness(c: Column): number {
  if (c.sum < 1e-9) return 0;
  const w = 2 * Math.asin(Math.min(1, Math.sqrt(c.diff / c.sum) / 2));
  return Math.log(Math.max(1, (w * RATE) / (2 * Math.PI * LOWEST))) / OCTAVES;
}
// TRLC-LINKS: REQ-SND-717
function digit(v: number): string {
  return DIGITS[Math.round(63 * Math.min(1, v))];
}
// TRLC-LINKS: REQ-SND-717
export function readPrint(s: string): { h: number; b: number }[] {
  return Array.from({ length: s.length >> 1 }, (_, i) => ({
    h: DIGITS.indexOf(s[2 * i]) / 63,
    b: DIGITS.indexOf(s[2 * i + 1]) / 63,
  }));
}
