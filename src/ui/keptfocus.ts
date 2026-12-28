// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whoever works with the keyboard keeps a place on the page, also when the control that had the focus goes
// or is switched off.

const FOCUSABLE = "a[href],button,input,select,textarea,summary,[tabindex]";
/** The control with the focus, what it is in, and the others of the page from the nearest on. */
interface Place {
  boxes: HTMLElement[];
  near: HTMLElement[];
  kind: string;
}
const NOWHERE: Place = { boxes: [], near: [], kind: "" };
let onPage = NOWHERE;
let inWindow = NOWHERE;
/** A ring is drawn around the next control when there was one around this. */
let ring = false;

// TRLC-LINKS: REQ-SND-753
function boxesOf(e: HTMLElement | null): HTMLElement[] {
  return e ? [e, ...boxesOf(e.parentElement)] : [];
}
/** Those behind it first, as the one behind it takes its place. */
// TRLC-LINKS: REQ-SND-753
function placeOf(now: HTMLElement, root: ParentNode): Place {
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const at = all.indexOf(now);
  return {
    boxes: boxesOf(now.parentElement),
    near: [...all.slice(at), ...all.slice(0, at).reverse()],
    kind: now.className,
  };
}
// TRLC-LINKS: REQ-SND-753
function remember(e: FocusEvent): void {
  const now = e.target as HTMLElement;
  const box = now.closest("dialog");
  ring = now.matches(":focus-visible");
  if (box) inWindow = placeOf(now, box);
  else [onPage, inWindow] = [placeOf(now, document), NOWHERE];
}
// TRLC-LINKS: REQ-SND-753
function usable(x: HTMLElement): boolean {
  return x.isConnected && x.checkVisibility() && !x.matches(":disabled");
}
/** The nearest box that still has something to use: one of the same kind there, else its first control. */
// TRLC-LINKS: REQ-SND-753
function nextTo({ boxes, near, kind }: Place): HTMLElement | undefined {
  const inside = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(usable);
  const box = [...boxes, document.querySelector("main")!].find((x) => x.isConnected && inside(x).length);
  if (!box) return;
  const here = near.filter((x) => usable(x) && box.contains(x));
  return here.find((x) => x.className === kind) ?? here[0] ?? inside(box)[0];
}
// TRLC-LINKS: REQ-SND-753
function moveOn(): void {
  const place = inWindow.boxes.some((x) => x.isConnected && x.matches("dialog")) ? inWindow : onPage;
  const [now] = place.near;
  // (one that is switched off keeps the focus until the page is drawn, and then nothing has it)
  if (!now || usable(now) || ![now, document.body].includes(document.activeElement as HTMLElement)) return;
  nextTo(place)?.focus({ focusVisible: ring });
}
// TRLC-LINKS: REQ-SND-753
export function keepFocus(): void {
  addEventListener("focusin", remember);
  // (a window that closes gives the focus back itself, after its content is gone)
  new MutationObserver(() => queueMicrotask(moveOn)).observe(document.body, {
    attributeFilter: ["disabled"],
    childList: true,
    subtree: true,
  });
}
