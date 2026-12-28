// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One undo list for the whole page. A step belongs to what it changed: it is offered only while that is there
// as the step left it, so that it neither changes something else nor takes away what came later.
import { computed, signal } from "@preact/signals";

export interface Step {
  label: string;
  undo: () => void;
  redo: () => void;
  /** Whether it can be taken back, or done again, now. Always, if it does not say. */
  canUndo?: () => boolean;
  canRedo?: () => boolean;
  /** Steps with the same key within a moment are one step (a knob turn). */
  key?: string;
}
type Dated = Step & { at: number };
const MOMENT = 900;
const KEPT = 100;
const past = signal<Dated[]>([]);
const future = signal<Step[]>([]);
const nextUndo = computed(() => past.value.findLast((s) => s.canUndo?.() ?? true));
const nextRedo = computed(() => future.value.findLast((s) => s.canRedo?.() ?? true));
export const canUndo = computed(() => nextUndo.value?.label ?? null);
/** The last thing was a step back. */
export const undone = signal(false);
export const canRedo = computed(() => nextRedo.value?.label ?? null);

// TRLC-LINKS: REQ-SND-722
export function did(s: Step): void {
  const last = past.value.at(-1);
  const at = Date.now();
  const same = s.key !== undefined && last?.key === s.key && at - last.at < MOMENT;
  past.value = same
    ? [...past.value.slice(0, -1), { ...last, redo: s.redo, canUndo: s.canUndo, at }]
    : [...past.value.slice(1 - KEPT), { ...s, at }];
  future.value = [];
  undone.value = false;
}
interface Change<T> extends Pick<Step, "label" | "key"> {
  from: T;
  to: T;
  put: (v: T) => void;
  /** Whether what was changed is there, and as this value left it. */
  is?: (v: T) => boolean;
}
/** Puts a new value in place and remembers how to go back. */
// TRLC-LINKS: REQ-SND-660, REQ-SND-722
export function apply<T>({ label, key, from, to, put, is = () => true }: Change<T>): void {
  put(to);
  did({
    label,
    key,
    undo: () => put(from),
    redo: () => put(to),
    canUndo: () => is(to),
    canRedo: () => is(from),
  });
}
/** Something in a list: whether it is there, and whether it is there unchanged. */
interface Entry {
  put: () => void;
  drop: () => void;
  there: () => boolean;
  same: () => boolean;
}
// TRLC-LINKS: REQ-SND-664, REQ-SND-722
export function didAdd(label: string, { put, drop, there, same }: Entry): void {
  did({ label, undo: drop, redo: put, canUndo: same, canRedo: () => !there() });
}
/** Gives back the same step as a button of its own. */
// TRLC-LINKS: REQ-SND-664, REQ-SND-722
export function didDelete(name: string, { put, drop, there, same }: Entry): { label: string; run: () => void } {
  did({ label: `Delete ${name}`, undo: put, redo: drop, canUndo: () => !there(), canRedo: same });
  return { label: "Undo", run: () => void (there() || put()) };
}
// TRLC-LINKS: REQ-SND-660, REQ-SND-722
export function undo(): void {
  const s = nextUndo.value;
  if (!s) return;
  past.value = past.value.filter((x) => x !== s);
  s.undo();
  future.value = [...future.value, s];
  undone.value = true;
}
// TRLC-LINKS: REQ-SND-660, REQ-SND-722
export function redo(): void {
  const s = nextRedo.value;
  if (!s) return;
  future.value = future.value.filter((x) => x !== s);
  s.redo();
  past.value = [...past.value, { ...s, at: 0 }];
  undone.value = false;
}
