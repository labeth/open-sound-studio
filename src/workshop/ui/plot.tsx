// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The pictures of the wires, which run with the phrase that is played.
import { useEffect, useRef } from "preact/hooks";
import { live, playing } from "../../state/listen.ts";
import { fit, onFrame } from "../../ui/frame.ts";
import { type Plot, wave, waveGrid } from "../../ui/scopedraw.ts";
import type { Measured } from "../measure.ts";
import { heightOf, outline, placeAt, STRETCH } from "../moment.ts";

/** Where the phrase is now, in samples, between two reports of the engine as well. */
// TRLC-LINKS: REQ-SND-967
function playhead(length: number): number {
  return placeAt(live.levels.pos, performance.now() - live.at, length);
}
/** Calls `draw` with an empty plot for every frame; again at once when something in `on` changes. */
// TRLC-LINKS: REQ-SND-967
function usePlot(draw: (p: Plot) => void, on: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        const c = ref.current;
        if (!c?.clientWidth) return;
        const p = fit(c);
        p.g.clearRect(0, 0, p.w, p.h);
        draw(p);
      }),
    on,
  );
  return ref;
}
/** A piece of what a wire carries, and how it is drawn. */
interface Drawn {
  m: Measured;
  from: number;
  to: number;
  color: string;
  /** What is played now, in samples; what is still to come is paler. */
  now: number | null;
  height: (level: number) => number;
}
const BAR = 2;
// TRLC-LINKS: REQ-SND-967
function shape({ g, w, h }: Plot, { m, from, to, color, now, height }: Drawn): void {
  const tops = outline(m.wave, { from, to }, Math.ceil(w / BAR));
  g.fillStyle = color;
  tops.forEach((top, i) => {
    const at = from + ((to - from) * i) / tops.length;
    g.globalAlpha = now === null || at <= now ? 1 : 0.45;
    const tall = Math.max(1, height(top) * h * 0.9);
    g.fillRect(i * BAR, (h - tall) / 2, 1.3, tall);
  });
  g.globalAlpha = 1;
}
/** The small picture on a wire: the whole phrase, as high as the picture, with what has been played of it. The
 * level stands beside it as a word. */
// TRLC-LINKS: REQ-SND-967
export function SmallPicture({ m, color }: { m: Measured; color: string }) {
  const on = playing.value;
  const height = (level: number) => heightOf(level, m);
  const ref = usePlot(
    (p) => shape(p, { m, from: 0, to: m.wave.length, color, now: on ? playhead(m.phrase) : null, height }),
    [m, on, color],
  );
  return <canvas ref={ref} aria-hidden="true" />;
}
const PART = 4800;
// TRLC-LINKS: REQ-SND-967
function loudestAt(x: Float32Array): number {
  let at = 0;
  for (let i = 0; i < x.length; i += 16) if (Math.abs(x[i]) > Math.abs(x[at])) at = i;
  return Math.max(0, Math.min(at, x.length - PART));
}
interface Big {
  m: Measured;
  beside?: Measured;
  color: string;
  /** Two seconds from here, in place of a tenth of a second at the loudest moment. */
  from?: number;
}
/** The large picture of a wire, as high as the loudest moment of the louder of the two that are compared. */
// TRLC-LINKS: REQ-SND-967
export function BigPicture({ m, beside, color, from }: Big) {
  const on = playing.value;
  const top = 10 ** (Math.max(m.peak, beside?.peak ?? m.peak) / 20) || 1;
  const ref = usePlot(
    (p) => {
      waveGrid(p);
      if (from !== undefined) {
        const now = on ? playhead(m.phrase) : null;
        return shape(p, { m, from, to: from + STRETCH, color, now, height: (l) => (l / top) ** 0.6 });
      }
      const at = on ? playhead(m.phrase) : loudestAt(m.wave);
      const part = new Float32Array(PART);
      part.set(m.wave.subarray(at, at + PART));
      wave(
        p,
        part.map((v) => v / top),
        color,
      );
    },
    [m, on, top, color, from],
  );
  return <canvas ref={ref} aria-hidden="true" />;
}
