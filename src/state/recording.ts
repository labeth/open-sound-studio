// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The recording of a run, which the player asked for by a button. It is in the memory of this page only, until the
// player saves it as a file on this computer, throws it away, or goes on. It is sent nowhere.
import { computed, signal } from "@preact/signals";
import type { Recording } from "../lib/practice/tape.ts";
import { type TapeSettings, tapeFile } from "../lib/practice/tapefile.ts";
import { fail, notify } from "./app.ts";
import { giveFile } from "./files.ts";

export interface Kept {
  recording: Recording;
  settings: TapeSettings;
}
const tape = signal<"none" | "on" | "over">("none");
/** What is played now is recorded. */
export const recording = computed(() => tape.value === "on");
/** The player wants to see a recording of this run at its end. */
export const taped = computed(() => tape.value !== "none");
export const recorded = signal<Kept | null>(null);
/** Counts the runs: a recording that comes late belongs to none of the later ones. */
let turn = 0;

// TRLC-LINKS: REQ-SND-974, REQ-SND-975
export function throwAway(): void {
  turn++;
  tape.value = "none";
  recorded.value = null;
}
/** From now on it is recorded; the answer takes what the listener has at the end. */
// TRLC-LINKS: REQ-SND-974
export function startTape(settings: TapeSettings): (r: Recording | null) => void {
  throwAway();
  const mine = turn;
  tape.value = "on";
  return (r) => {
    if (mine !== turn) return;
    if (r) recorded.value = { recording: r, settings };
    else notify("No sound came, so there is no recording.", { tone: "bad" });
  };
}
// TRLC-LINKS: REQ-SND-974
export function endTape(): void {
  if (recording.value) tape.value = "over";
}
// TRLC-LINKS: REQ-SND-976
export async function saveTape(): Promise<void> {
  if (!recorded.value) return;
  const { recording: r, settings } = recorded.value;
  await giveFile(tapeFile(r, settings), `strumming-${settings.pattern.id}.wav`).catch(fail);
}
