// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Long work with a sound: what is being done, how far it is, and the way to stop it.
import { signal } from "@preact/signals";
import type { Watch } from "../lib/unitbuild.ts";
import { fail } from "./app.ts";

export interface Job {
  what: string;
  /** 0..1, or null when nobody can tell. */
  done: number | null;
  /** When the whole began, ms since 1970. */
  since: number;
  /** How long this kind of work takes, in words; empty when that is not known. */
  usual: string;
  cancel: () => void;
}
/** By the id of the sound. */
export const jobs = signal<Record<string, Job>>({});
/** Runs work under an id; one at a time for each. Null when it failed, which the player has been told. */
// TRLC-LINKS: REQ-SND-730
export async function runJob<T>(id: string, failed: string, work: (w: Watch) => Promise<T>): Promise<T | null> {
  if (jobs.value[id]) return null;
  const stop = new AbortController();
  const on = (what: string, done: number | null) => {
    const old = jobs.value[id];
    const since = old?.since ?? Date.now();
    jobs.value = { ...jobs.value, [id]: { what, done, since, usual: old?.usual ?? "", cancel: () => stop.abort() } };
  };
  const usual = (words: string) => {
    jobs.value = { ...jobs.value, [id]: { ...jobs.value[id], usual: words } };
  };
  on("Preparing", null);
  try {
    return await work({ on, usual, stop: stop.signal });
  } catch (e) {
    fail(e, failed);
    return null;
  } finally {
    const { [id]: _, ...rest } = jobs.value;
    jobs.value = rest;
  }
}
