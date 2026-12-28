// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Two peak meters with hold, -60 to 0 dB.
import { useEffect, useRef } from "preact/hooks";
import { clamp } from "../lib/values.ts";
import { live } from "../state/listen.ts";
import { fit, onFrame } from "./frame.ts";
import type { Plot } from "./scopedraw.ts";

const RANGE = 60;
const NONE = -90;
const FALL = 20; // dB per second
const HOLD = 1200; // ms
const CLIP = 1500;
const FRESH = 200;
const ZONES: [from: number, to: number, color: string][] = [
  [-RANGE, -12, "#4cc27a"],
  [-12, -3, "#e9b440"],
  [-3, 0, "#ff5a4f"],
];

/** Level and hold of one side. */
export class Ballistics {
  level = NONE;
  hold = NONE;
  private heldAt = 0;
  // TRLC-LINKS: REQ-SND-714
  step(db: number, now: number, seconds: number): void {
    this.level = Math.max(db, this.level - FALL * seconds);
    if (this.level >= this.hold) {
      this.hold = this.level;
      this.heldAt = now;
    } else if (now - this.heldAt > HOLD) this.hold -= FALL * seconds;
  }
}
// TRLC-LINKS: REQ-SND-714
function place(db: number, w: number): number {
  return clamp(1 + db / RANGE, 0, 1) * w;
}
// TRLC-LINKS: REQ-SND-714
function drawSide({ g, w, h }: Plot, b: Ballistics, y: number): void {
  g.fillStyle = "#262e2f";
  g.fillRect(0, y, w, h);
  for (const [from, to, color] of ZONES) {
    g.fillStyle = color;
    g.fillRect(place(from, w), y, Math.max(0, place(Math.min(to, b.level), w) - place(from, w)), h);
  }
  if (b.hold <= -RANGE) return;
  g.fillStyle = b.hold > -3 ? "#ff5a4f" : "#dfe6e4";
  g.fillRect(Math.min(w - 2, place(b.hold, w)), y, 2, h);
}
// TRLC-LINKS: REQ-SND-714
function words(db: number): string {
  return db < -RANGE ? "–∞ dB" : `${db.toFixed(0).replace("-", "–")} dB`;
}

class OutputMeter {
  private readonly sides = [new Ballistics(), new Ballistics()];
  private last = 0;
  private clippedAt = -CLIP;
  // TRLC-LINKS: REQ-SND-714
  frame(c: HTMLCanvasElement, text: HTMLElement, t: number): void {
    const { g, w, h } = fit(c);
    const seconds = Math.min(0.1, (t - this.last) / 1000);
    const fresh = performance.now() - live.at < FRESH;
    const high = (h - 3) / 2;
    this.last = t;
    g.clearRect(0, 0, w, h);
    this.sides.forEach((b, k) => {
      b.step(fresh ? 20 * Math.log10(Math.max(1e-5, live.levels.outPeak[k])) : NONE, t, seconds);
      drawSide({ g, w, h: high }, b, k * (high + 3));
    });
    if (fresh && live.levels.clipped) this.clippedAt = t;
    const clip = t - this.clippedAt < CLIP;
    text.textContent = clip ? "Clip" : words(Math.max(...this.sides.map((b) => b.hold)));
    text.dataset.clip = String(clip);
  }
}
// TRLC-LINKS: REQ-SND-714
export function OutMeter() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const m = new OutputMeter();
    return onFrame((t) => m.frame(canvas.current!, text.current!, t));
  }, []);
  return (
    <div class="outmeter">
      <canvas ref={canvas} role="img" aria-label="Output level" />
      <span ref={text} class="peak" />
    </div>
  );
}
