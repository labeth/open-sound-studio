// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The print of a sound: height is loudness, lightness is treble.
import { useEffect, useRef } from "preact/hooks";
import { readPrint } from "../audio/print.ts";
import { heard, live } from "../state/listen.ts";
import { onFrame } from "./frame.ts";

interface Shape {
  all: string;
  treble: string;
}
const WIDTH = 120;
const MIDDLE = 14;
const shapes = new Map<string, Shape>();
// TRLC-LINKS: REQ-SND-717
function line(x: number, h: number): string {
  return `M${x.toFixed(2)} ${(MIDDLE - h).toFixed(1)}v${(2 * h).toFixed(1)}`;
}
// TRLC-LINKS: REQ-SND-717
function shape(print: string): Shape {
  const old = shapes.get(print);
  if (old) return old;
  const cols = readPrint(print).map((c, i) => ({
    x: i * 1.25 + 0.45,
    h: Math.max(0.6, 13 * Math.sqrt(c.h)),
    b: Math.min(1, c.b * 1.15),
  }));
  const s = { all: cols.map((c) => line(c.x, c.h)).join(""), treble: cols.map((c) => line(c.x, c.h * c.b)).join("") };
  shapes.set(print, s);
  return s;
}
/** Decoration: the name of the sound always stands beside it. `id` lets the playhead run through. */
// TRLC-LINKS: REQ-SND-717, REQ-SND-719
export function Print({ print, id }: { print: string | null; id: string }) {
  const head = useRef<SVGLineElement>(null);
  const on = heard(id);
  useEffect(
    () =>
      on
        ? onFrame(() => head.current?.setAttribute("transform", `translate(${(live.levels.pos * WIDTH).toFixed(1)} 0)`))
        : undefined,
    [on],
  );
  if (!print) return <span class="print none" aria-hidden="true" />;
  const { all, treble } = shape(print);
  return (
    <svg class="print" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
      <path class="lo" d={all} />
      <path class="hi" d={treble} />
      {on && <line ref={head} class="head" x1="0" x2="0" y1="0" y2="28" />}
    </svg>
  );
}
