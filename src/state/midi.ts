// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Notes from a MIDI keyboard.
import { signal } from "@preact/signals";
import type { NoteEvent } from "../audio/voices.ts";
import { BEND_RANGE } from "../lib/keysetup.ts";
import { notify } from "./app.ts";
import { playNote } from "./here.ts";

/** Names of the inputs; null while MIDI is off. */
export const midiInputs = signal<string[] | null>(null);
/** Gets each event with its moment, as `performance.now()` counts. */
export type KeyTaker = (e: NoteEvent, now: number) => void;
const plays: KeyTaker = (e) => void playNote(e);
let taker = plays;
/** The keys go to a page that reads them, instead of to the instrument; null gives them back. */
// TRLC-LINKS: REQ-SND-713, REQ-SND-905
export function takeKeys(by: KeyTaker | null): void {
  taker = by ?? plays;
}

// TRLC-LINKS: REQ-SND-713
export async function enableMidi(): Promise<void> {
  if (!navigator.requestMIDIAccess) {
    notify("This browser has no MIDI. Use the on-screen keyboard, or open the studio in Chrome or Edge.", {
      tone: "bad",
    });
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    access.onstatechange = () => listen(access);
    listen(access);
  } catch {
    notify("The browser did not allow MIDI. Allow it for this page and try again.", { tone: "bad" });
  }
}
// TRLC-LINKS: REQ-SND-713
function listen(a: MIDIAccess): void {
  const inputs = [...a.inputs.values()];
  for (const i of inputs)
    i.onmidimessage = (m) => {
      const e = m.data && midiEvent(m.data);
      if (e) taker(e, m.timeStamp);
    };
  midiInputs.value = inputs.map((i) => i.name ?? "MIDI input");
}

/** The unit's number for the pressure of the whole keyboard. */
const AFTERTOUCH = 128;
const PANIC = (): NoteEvent => ({ t: "panic" });
const CONTROLLERS: Record<number, (v: number) => NoteEvent> = {
  1: (v) => ({ t: "mod", value: v / 127 }),
  64: (v) => ({ t: "sustain", on: v >= 64 }),
  120: PANIC,
  123: PANIC,
};
const MESSAGES: Record<number, (a: number, b: number) => NoteEvent | undefined> = {
  0x80: (note) => ({ t: "off", note }),
  0x90: (note, vel) => (vel ? { t: "on", note, vel: vel / 127 } : { t: "off", note }),
  0xb0: (n, v) => CONTROLLERS[n]?.(v) ?? (n < 120 ? { t: "control", n, value: v / 127 } : undefined),
  0xd0: (v) => ({ t: "control", n: AFTERTOUCH, value: v / 127 }),
  0xe0: (lo, hi) => ({ t: "bend", semitones: (((hi << 7) | lo) / 8192 - 1) * BEND_RANGE }),
};
/** The note event of a MIDI message, on any channel. */
// TRLC-LINKS: REQ-SND-713
export function midiEvent([status, a, b]: ArrayLike<number> & Iterable<number>): NoteEvent | undefined {
  return MESSAGES[status & 0xf0]?.(a, b);
}
