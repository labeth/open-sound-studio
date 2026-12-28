// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The buttons of a part: hear the sound without it, move it, remove it.
import { broken } from "../../state/doc.ts";
import { IconButton } from "../../ui/parts.tsx";
import type { Box } from "../figure.ts";
import { canGo, canLeave, go, type Held, heldOf, isOff, switchOff, takeOut } from "../handle.ts";

const FIXED = "It has to stay: the parts beside it need what it gives out";
// TRLC-LINKS: REQ-SND-957
function Move({ h, by }: { h: Held; by: 1 | -1 }) {
  const on = by > 0;
  return (
    <IconButton
      icon={on ? "right" : "left"}
      label={`Move ${h.b.title} one place ${on ? "later" : "earlier"}`}
      disabled={broken.value || !canGo(h, by)}
      onClick={() => go(h, by)}
    />
  );
}
/** Nothing can be done with a part that can neither go nor move. */
// TRLC-LINKS: REQ-SND-957
function isFixed(h: Held): boolean {
  if (broken.value || canLeave(h)) return false;
  return !canGo(h, 1) && !canGo(h, -1);
}
// TRLC-LINKS: REQ-SND-957
export function Handles({ b }: { b: Box }) {
  const h = heldOf(b);
  if (!h) return null;
  if (isFixed(h)) return null;
  const off = isOff(h);
  const stays = broken.value || !canLeave(h);
  const why = stays ? FIXED : "";
  return (
    <div class="handles" role="group" aria-label={`What to do with ${b.title}`}>
      <Move h={h} by={-1} />
      <button class="btn" aria-pressed={off} disabled={stays} title={why} onClick={() => switchOff(h)}>
        {off ? "Hear it with" : "Hear it without"}
      </button>
      <button class="btn" disabled={stays} title={why} onClick={() => takeOut(h)}>
        Remove it
      </button>
      <Move h={h} by={1} />
    </div>
  );
}
