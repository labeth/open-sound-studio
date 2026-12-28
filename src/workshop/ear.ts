// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What is heard in the place of the open sound: one wire of it, or a change that is tried before it is made. It
// lies on the other side of the engine, where the open sound goes on as it is.
import { effect, signal, untracked } from "@preact/signals";
import type { ModuleSpec } from "../audio/dsp.ts";
import { engine } from "../audio/engine.ts";
import { kept } from "../state/compare.ts";
import { doc, values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import { clearB, match, play, playing, setCompare, side } from "../state/listen.ts";
import { picturing } from "./state.ts";
import { pierced, soundOf } from "./wires.ts";

export interface Heard {
  t: "wire" | "way";
  id: string;
  /** What the listen bar says of it. */
  says: string;
}
export const hearing = signal<Heard | null>(null);

// TRLC-LINKS: REQ-SND-954, REQ-SND-967
export function hearInstead(h: Heard, spec: ModuleSpec, set: number[]): void {
  engine.chain(1, [{ spec, values: set, on: true }]);
  // a wire is made as loud as the sound itself, and a change of the level is to be heard
  engine.send({ m: "match", on: false });
  hearing.value = h;
  side.value = 1;
  if (!playing.value) void play();
}
// TRLC-LINKS: REQ-SND-967
export function hearWire(id: string, says: string): void {
  const spec = soundOf(id);
  if (spec) hearInstead({ t: "wire", id, says }, spec, valuesOf(pierced.value!.c.info, values.value));
}
/** Back to the sound as it is; the other side holds again what the player keeps to compare with. */
// TRLC-LINKS: REQ-SND-967
export function hearAll(): void {
  if (!hearing.value) return;
  hearing.value = null;
  engine.send({ m: "match", on: match.value });
  side.value = 0;
  if (kept.value && kept.value.id === doc.value?.id) setCompare([kept.value.slot]);
  else clearB();
}
/** After a change the same wire goes on, in the new sound; when its part is gone, the whole sound does. */
effect(() => {
  void pierced.value;
  untracked(() => {
    const h = hearing.value;
    if (h?.t !== "wire") return;
    if (soundOf(h.id)) hearWire(h.id, h.says);
    else hearAll();
  });
});
/** Who leaves the picture, or goes to A in the listen bar, wants the whole sound. */
effect(() => {
  if (!picturing.value || side.value === 0) untracked(hearAll);
});
/** Knobs that are turned are turned in what is heard, too. */
effect(() => {
  const now = values.value;
  const { c } = pierced.peek() ?? {};
  if (hearing.peek()?.t !== "wire" || !c) return;
  valuesOf(c.info, now).forEach((v, i) => engine.send({ m: "param", side: 1, node: 0, i, v }));
});
