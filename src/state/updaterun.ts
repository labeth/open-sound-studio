// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The practice run of an update.
import { signal } from "@preact/signals";
import { type UpdateStep, updater } from "../lib/updater.ts";
import { fail } from "./app.ts";

export const step = signal<UpdateStep | null>(null);
/** The way to stop the run that is going on. */
export const running = signal<AbortController | null>(null);
/** Null practises with a made-up package. */
export const chosen = signal<{ name: string; bytes: Uint8Array } | null>(null);
/** Switch the power off half-way. */
export const cut = signal(false);
// TRLC-LINKS: REQ-SND-750
export async function choosePackage(f: File | undefined): Promise<void> {
  if (f) chosen.value = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
}
// TRLC-LINKS: REQ-SND-750, REQ-SND-751
export async function practise(): Promise<void> {
  const stop = new AbortController();
  running.value = stop;
  step.value = null;
  try {
    await updater.run({
      pkg: chosen.value?.bytes ?? null,
      cut: cut.value,
      on: (s) => (step.value = s),
      stop: stop.signal,
    });
  } catch (e) {
    if (stop.signal.aborted) step.value = null;
    fail(e, "The practice run stopped.");
  } finally {
    running.value = null;
  }
}
