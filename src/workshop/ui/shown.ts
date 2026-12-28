// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What the player needs next is brought into sight, when it is below the edge of its pane.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";

/** Calls `f` in the frame after a size has changed: what `f` does may change sizes, too. */
// TRLC-LINKS: REQ-SND-966
export function onSize(f: (width: number) => void): ResizeObserver {
  return new ResizeObserver(([e]) => requestAnimationFrame(() => f(e.contentRect.width)));
}
const SETTLED = 2000; // ms; after that the player may scroll away
/** `within`: all of what it stands in is brought into sight, or its beginning when it is higher than the pane. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-959
export function useShown<T extends HTMLElement>(needed: boolean, within?: string): RefObject<T | null> {
  const el = useRef<T>(null);
  useEffect(() => {
    const at = (within && el.current?.closest(within)) || el.current;
    if (!needed || !at) return;
    let alive = true; // (a frame can still come when it is not needed any more)
    const show = () => at.scrollIntoView({ block: "nearest" });
    show();
    // (the picture above it and what is said before it can still grow when the waves come)
    const again = onSize(() => alive && show());
    for (let around = at.parentElement; around?.closest(".work"); around = around.parentElement) again.observe(around);
    const enough = setTimeout(() => again.disconnect(), SETTLED);
    return () => {
      alive = false;
      clearTimeout(enough);
      again.disconnect();
    };
  }, [needed, within]);
  return el;
}
