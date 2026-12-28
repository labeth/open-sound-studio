// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Drawing of the scope: spectrum and waveform on a dark screen.
import { clamp } from "../lib/values.ts";

export interface Plot {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
}
const LOW = 20;
const HIGH = 20000;
const FLOOR = -96;
const FOOT = 14; // room for the frequencies
const GRID = "#222a2b";
export const INPUT_COLOR = "#7f8b89";
const NYQUIST = 24000;

// TRLC-LINKS: REQ-SND-714
function xOf(f: number, w: number): number {
  return (Math.log(f / LOW) / Math.log(HIGH / LOW)) * w;
}
// TRLC-LINKS: REQ-SND-714
function freqAt(x: number, w: number): number {
  return LOW * (HIGH / LOW) ** (x / w);
}
// TRLC-LINKS: REQ-SND-714
function kilo(f: number): string {
  return f >= 1000 ? `${f / 1000}k` : String(f);
}

/** Lines through points; the path stays open for a fill. */
// TRLC-LINKS: REQ-SND-714
function trace(g: CanvasRenderingContext2D, points: [number, number][]): void {
  g.beginPath();
  points.forEach(([x, y]) => g.lineTo(x, y));
}
const DECADES = [10, 100, 1000, 10000]
  .flatMap((k) => [1, 2, 5].map((d) => ({ f: d * k, main: d === 1 })))
  .filter(({ f }) => f > LOW && f < HIGH);
// TRLC-LINKS: REQ-SND-714
export function spectrumGrid({ g, w, h }: Plot): void {
  Object.assign(g, {
    font: "10px 'Archivo Variable'",
    fillStyle: INPUT_COLOR,
    strokeStyle: GRID,
    lineWidth: 1,
    textAlign: "center",
  });
  g.beginPath();
  for (const { f, main } of DECADES) {
    const x = Math.round(xOf(f, w)) + 0.5;
    g.moveTo(x, 0);
    g.lineTo(x, h - FOOT);
    if (main || w > 420) g.fillText(kilo(f), x, h - 3);
  }
  g.textAlign = "left";
  for (let db = -24; db > FLOOR; db -= 24) {
    const y = Math.round((db / FLOOR) * (h - FOOT)) + 0.5;
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.fillText(String(db), 4, y - 3);
  }
  g.stroke();
}
/** Level at a place: between two bins, or the highest of the bins that share it. */
// TRLC-LINKS: REQ-SND-714
function levelAt(d: Float32Array, from: number, to: number): number {
  const k = Math.floor(from);
  if (to - from < 1) return d[k] + (d[k + 1] - d[k]) * (from - k);
  return d.subarray(k, Math.ceil(to)).reduce((a, x) => Math.max(a, x), -Infinity);
}
const STEP = 1.5;
// TRLC-LINKS: REQ-SND-714
export function spectrum({ g, w, h }: Plot, d: Float32Array, look: { color: string; fill: boolean }): void {
  const foot = h - FOOT;
  const bin = (x: number) => (freqAt(x, w) * d.length) / NYQUIST;
  const points = Array.from({ length: Math.ceil(w / STEP) + 1 }, (_, i): [number, number] => {
    const x = i * STEP;
    return [x, clamp(levelAt(d, bin(x), bin(x + STEP)) / FLOOR, 0, 1) * foot];
  });
  trace(g, points);
  Object.assign(g, { strokeStyle: look.color, fillStyle: look.color, lineWidth: look.fill ? 1.6 : 1 });
  g.stroke();
  if (!look.fill) return;
  g.lineTo(w, foot);
  g.lineTo(0, foot);
  g.globalAlpha = 0.16;
  g.fill();
  g.globalAlpha = 1;
}
/** Frequency and level under the pointer. */
// TRLC-LINKS: REQ-SND-714
export function readout({ g, w, h }: Plot, p: { x: number; y: number }): void {
  const f = freqAt(p.x, w);
  const freq = f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : `${f.toFixed(0)} Hz`;
  const text = `${freq}   ${(clamp(p.y / (h - FOOT), 0, 1) * FLOOR).toFixed(0)} dB`;
  Object.assign(g, { strokeStyle: "#a9b4b2", fillStyle: "#eef1f0", font: "11px 'Archivo Variable'", lineWidth: 1 });
  trace(g, [
    [p.x + 0.5, 0],
    [p.x + 0.5, h - FOOT],
  ]);
  g.stroke();
  const wide = g.measureText(text).width + 8;
  g.fillText(text, p.x + wide > w ? p.x - wide : p.x + 8, h - 22);
}

// TRLC-LINKS: REQ-SND-714
export function waveGrid({ g, w, h }: Plot): void {
  Object.assign(g, { strokeStyle: GRID, lineWidth: 1 });
  for (const t of [0.25, 0.5, 0.75]) {
    trace(g, [
      [0, Math.round(h * t) + 0.5],
      [w, Math.round(h * t) + 0.5],
    ]);
    g.stroke();
  }
}
const SPAN = 2400; // samples: 50 ms
/** A rising zero crossing, so that a steady tone stands still. */
// TRLC-LINKS: REQ-SND-714
function crossing(d: Float32Array): number {
  return Math.max(
    0,
    d.findIndex((x, i) => x >= 0 && d[i - 1] < 0),
  );
}
/** Highest and lowest sample of every pixel. */
// TRLC-LINKS: REQ-SND-714
export function wave({ g, w, h }: Plot, d: Float32Array, color: string): void {
  const from = Math.min(crossing(d), d.length - SPAN);
  const y = (v: number) => h / 2 - v * h * 0.48;
  const points = Array.from({ length: Math.floor(w) }, (_, x): [number, number][] => {
    const part = d.subarray(from + Math.floor((x / w) * SPAN), from + Math.ceil(((x + 1) / w) * SPAN));
    return [
      [x, y(Math.max(...part))],
      [x, y(Math.min(...part))],
    ];
  }).flat();
  trace(g, points);
  Object.assign(g, { strokeStyle: color, lineWidth: 1.5, lineJoin: "round" });
  g.stroke();
}
