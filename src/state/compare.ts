// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A version of the open sound that was kept, to compare with (B).
import { effect, signal } from "@preact/signals";
import type { SlotSpec } from "../audio/messages.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import { compiled, doc, docSlot, hear, isOpen, replaceSource, type Values, values } from "./doc.ts";
import { clearB, setCompare, side, subject } from "./listen.ts";
import { apply } from "./undo.ts";

interface Kept {
  /** The document it was kept from. */
  id: string;
  info: ModuleInfo;
  source: string;
  values: Values;
  slot: SlotSpec;
}
export const kept = signal<Kept | null>(null);

/** Keep what is heard now as B. */
// TRLC-LINKS: REQ-SND-715
export function keepB(): void {
  const c = compiled.value;
  const d = doc.value;
  if (!c || !d) return;
  hear();
  kept.value = { id: d.id, info: c.info, source: d.source, values: values.value, slot: docSlot(c) };
  setCompare([kept.value.slot]);
}
// TRLC-LINKS: REQ-SND-715
export function dropB(): void {
  kept.value = null;
  clearB();
}
/** It is a version of the open document, and goes with it. */
effect(() => {
  const id = doc.value?.id;
  if (kept.peek() && kept.peek()?.id !== id) dropB();
});
/** Put the code and the controls of B back into the editor. */
// TRLC-LINKS: REQ-SND-660, REQ-SND-715, REQ-SND-722
export function backToB(): void {
  const b = kept.value;
  const d = doc.value;
  if (!b || !d) return;
  const put = (s: { source: string; values: Values }) => {
    values.value = s.values;
    side.value = 0;
    replaceSource(s.source);
  };
  const from = { source: d.source, values: values.value };
  apply({ label: "Go back to the kept one", from, to: b, put, is: (s) => isOpen(d.id, s.source) });
}
/** The document is heard again, with its B, when its page is shown. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-715
export function resume(): void {
  const id = doc.value?.id;
  if (!id || subject.value?.id === id) return;
  hear();
  if (kept.value) setCompare([kept.value.slot]);
}
