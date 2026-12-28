// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The keys that the player presses on a MIDI keyboard while a song runs.
import { computed, signal } from "@preact/signals";
import type { NoteEvent } from "../audio/voices.ts";
import { type KeysResult, markKeys, type Pressed } from "../lib/practice/mark.ts";
import type { Due } from "../lib/practice/song.ts";
import { midiInputs, takeKeys } from "./midi.ts";

/** A MIDI keyboard is connected and may be read. */
export const keyboardThere = computed(() => (midiInputs.value?.length ?? 0) > 0);
/** The last key, to see that the keyboard arrives; null until one was pressed. */
export const lastKey = signal<number | null>(null);
/** The keys of the run; their moments in beats. */
let run: Pressed[] = [];
/** Where the song is at a moment of `performance.now()`; null while nothing runs. */
type Place = (now: number) => number | null;

// TRLC-LINKS: REQ-SND-905
export function readKeys(place: Place): void {
  takeKeys((e: NoteEvent, now: number) => {
    if (e.t !== "on") return;
    lastKey.value = e.note;
    const at = place(now);
    if (at !== null) run.push({ at, pitch: e.note });
  });
}
/** The keys play the instrument of the studio again. */
// TRLC-LINKS: REQ-SND-905
export function leaveKeys(): void {
  takeKeys(null);
  lastKey.value = null;
}
/** Forgets the keys from this beat on, because it is played again. */
// TRLC-LINKS: REQ-SND-905
export function clearKeys(from: number): void {
  run = run.filter((k) => k.at < from);
}
/** Marks the first `count` notes. */
// TRLC-LINKS: REQ-SND-905
export function markedKeys(dues: readonly Due[], count: number, beatsPerSecond: number): KeysResult {
  const beat = 1 / beatsPerSecond;
  const keys = run.map((k) => ({ ...k, at: k.at * beat }));
  const { marks, extra } = markKeys({ dues, keys, beat }, "normal");
  return { marks: marks.slice(0, count), extra };
}
