// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A button that opens a list of actions.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon, type IconName } from "./icons.tsx";
import { IconButton } from "./parts.tsx";

export type Action = [icon: IconName, text: string, run: () => void];

/** Calls `onClose` when the pointer goes down outside the element's parent, or on Escape: from the moment
 * it is there, as a key can follow the click before the next frame. */
// TRLC-LINKS: REQ-SND-753
function onLeave(home: HTMLElement, onClose: () => void, off: AbortController): void {
  addEventListener("pointerdown", (e) => !home.contains(e.target as Node) && onClose(), off);
  home.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
      home.querySelector("button")!.focus();
    },
    off,
  );
}
const GAP = 6; // between the button and the box
const EDGE = 8; // to the edge of the window
/** Under its button and along its left side; along the right side, or above, where the window ends. */
// TRLC-LINKS: REQ-SND-785
function placeAt(box: HTMLElement, button: DOMRect): void {
  const { width, height } = box.getBoundingClientRect();
  const left = button.left + width + EDGE > innerWidth ? button.right - width : button.left;
  const top = button.bottom + GAP + height + EDGE > innerHeight ? button.top - GAP - height : button.bottom + GAP;
  box.style.left = `${Math.max(EDGE, left)}px`;
  box.style.top = `${Math.max(EDGE, top)}px`;
}
interface PopupProps {
  class?: string;
  onKeyDown?: (e: KeyboardEvent) => void;
  onClose: () => void;
  children: ComponentChildren;
}
/** A box at the button beside it. It is over everything else of the window, so that nothing cuts it off. */
// TRLC-LINKS: REQ-SND-753, REQ-SND-785
export function Popup({ class: kind = "", onKeyDown, onClose, children }: PopupProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    const home = box.parentElement!;
    const off = new AbortController();
    const put = () => placeAt(box, home.querySelector("button")!.getBoundingClientRect());
    box.showPopover();
    put();
    addEventListener("resize", put, off);
    addEventListener("scroll", put, { capture: true, signal: off.signal });
    onLeave(home, onClose, off);
    return () => off.abort();
  }, []);
  return (
    <div class={`menu-pop ${kind}`} popover="manual" ref={ref} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}
const MOVES: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
// TRLC-LINKS: REQ-SND-753
function List({ actions, note, onClose }: { actions: Action[]; note?: ComponentChildren; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = () => [...ref.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
  useLayoutEffect(() => items()[0].focus(), []);
  const move = (e: KeyboardEvent) => {
    const by = MOVES[e.key];
    if (!by) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length].focus();
  };
  const run = (f: () => void) => {
    onClose();
    f();
  };
  return (
    <Popup onKeyDown={move} onClose={onClose}>
      <div role="menu" ref={ref}>
        {actions.map(([icon, text, f], i) => (
          <button key={i} role="menuitem" tabIndex={-1} onClick={() => run(f)}>
            <Icon name={icon} />
            {text}
          </button>
        ))}
      </div>
      {note && <p class="hint">{note}</p>}
    </Popup>
  );
}
/** The main button of its place, which opens a list. */
// TRLC-LINKS: REQ-SND-753
export function TextMenu({ text, icon, actions }: { text: string; icon: IconName; actions: Action[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button class="btn main" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={icon} />
        {text}
      </button>
      {open && <List actions={actions} onClose={() => setOpen(false)} />}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-753
export function MoreMenu({ label, actions, note }: { label: string; actions: Action[]; note?: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <IconButton icon="more" label={label} expanded={open} onClick={() => setOpen(!open)} />
      {open && <List actions={actions} note={note} onClose={() => setOpen(false)} />}
    </div>
  );
}
