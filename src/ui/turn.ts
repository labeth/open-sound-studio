// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Turning a control: by drag, by wheel and from the keyboard, on its own scale.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Param, UiItem } from "../lib/faustui.ts";
import { clamp, fromPos, quantise, toPos } from "../lib/values.ts";

export interface ControlProps {
  item: UiItem;
  param: Param;
  value: number;
  onInput: (v: number) => void;
}
const FINE = 0.2;
const REACH = 190; // pixels from end to end on a knob

const STROKE = 0.02; // of the way, for one key press or one notch of the wheel
/** The value `n` strokes further, and at least one step. */
// TRLC-LINKS: REQ-SND-705
export function nudged({ item, param, value }: ControlProps, n: number): number {
  const v = fromPos(param, item.scale, toPos(param, item.scale, value) + n * STROKE);
  const least = param.step || (param.max - param.min) / 1000;
  return v === value ? quantise(param, value + Math.sign(n) * least) : v;
}
const TURNS: Record<string, number> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
  PageUp: 5,
  PageDown: -5,
};
const JUMPS: Record<string, (p: Param) => number> = {
  Home: (p) => p.min,
  End: (p) => p.max,
  Delete: (p) => p.def,
  Backspace: (p) => p.def,
};
/** The value after a key, or null for a key that does nothing here. */
// TRLC-LINKS: REQ-SND-705, REQ-SND-753
export function keyed(p: ControlProps, key: string, fine: boolean): number | null {
  if (key in JUMPS) return JUMPS[key](p.param);
  return key in TURNS ? nudged(p, TURNS[key] * (fine ? FINE : 1)) : null;
}

/** The page scrolls under the wheel until the control has the focus. */
// TRLC-LINKS: REQ-SND-705
function useWheel(ref: RefObject<HTMLElement | null>, turn: (n: number) => void): void {
  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      if (document.activeElement !== el) return;
      e.preventDefault();
      turn(-Math.sign(e.deltaY) * (e.shiftKey ? FINE : 1));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
}
/** A knob is turned up by a drag upwards or to the right, a track by one along it. */
type Kind = "knob" | "track";
// TRLC-LINKS: REQ-SND-705
function useDrag(p: ControlProps, kind: Kind) {
  const drag = useRef<{ at: number; pos: number } | null>(null);
  const [held, setHeld] = useState(false);
  const along = (e: PointerEvent) => (kind === "knob" ? e.clientX - e.clientY : e.clientX);
  const end = () => {
    drag.current = null;
    setHeld(false);
  };
  const start = (e: PointerEvent) => {
    if (e.button) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    drag.current = { at: along(e), pos: toPos(p.param, p.item.scale, p.value) };
    setHeld(true);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const reach = kind === "knob" ? REACH : (e.currentTarget as HTMLElement).clientWidth;
    d.pos = clamp(d.pos + ((along(e) - d.at) / reach) * (e.shiftKey ? FINE : 1), 0, 1);
    d.at = along(e);
    p.onInput(fromPos(p.param, p.item.scale, d.pos));
  };
  return { held, handlers: { onPointerDown: start, onPointerMove: move, onPointerUp: end, onLostPointerCapture: end } };
}
/** Everything a turning control needs on its element. */
// TRLC-LINKS: REQ-SND-705, REQ-SND-753
export function useTurn(p: ControlProps, kind: Kind) {
  const ref = useRef<HTMLDivElement>(null);
  const { held, handlers } = useDrag(p, kind);
  useWheel(ref, (n) => p.onInput(nudged(p, n)));
  const onKeyDown = (e: KeyboardEvent) => {
    const v = keyed(p, e.key, e.shiftKey);
    if (v === null) return;
    e.preventDefault();
    p.onInput(v);
  };
  return {
    held,
    bind: {
      ref,
      tabIndex: 0,
      role: "slider" as const,
      onKeyDown,
      onDblClick: () => p.onInput(p.param.def),
      ...handlers,
    },
  };
}
