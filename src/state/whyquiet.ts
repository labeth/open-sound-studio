// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Why little or nothing is heard of a sound that follows a string and sends notes, and what helps.
import { computed, effect, signal } from "@preact/signals";
import { ChordWatch, LOOK } from "../audio/chord.ts";
import { engine } from "../audio/engine.ts";
import { SOURCES } from "../audio/phrases.ts";
import { blocksOf, isOn, PART_NAME, type Part, type Preset } from "../lib/preset.ts";
import { fail } from "./app.ts";
import { playing, type Subject, subject } from "./listen.ts";
import { change, part, preset, soundOf } from "./presets.ts";
import { chooseSource, source } from "./source.ts";

export interface Why {
  text: string;
  action?: { label: string; run: () => void };
}
const NOBODY = "No part plays these notes";
/** The open preset, if its guitar part is what is heard and sends notes. */
// TRLC-LINKS: REQ-SND-791
function sender(s: Subject): Preset | null {
  const p = preset.value;
  if (!p || s.id !== `${p.id}/guitar`) return null;
  return blocksOf(p, "guitar").some((b) => isOn(p, b) && soundOf(b)?.info.cls === "midi") ? p : null;
}
// TRLC-LINKS: REQ-SND-791
function playKeys(): void {
  change("Guitar to MIDI", (q) => ({ ...q, midi: { ...q.midi, plays: "keys" } }));
}
// TRLC-LINKS: REQ-SND-791
function empty(x: Part): Why {
  const name = PART_NAME[x];
  return {
    text: `${NOBODY}: the ${name.toLowerCase()} part has no sound yet.`,
    action: { label: `Go to ${name}`, run: () => (part.value = x) },
  };
}
/** Is there nobody to play the notes? */
// TRLC-LINKS: REQ-SND-791
function unplayed(s: Subject): Why | null {
  const p = sender(s);
  if (!p) return null;
  const { plays } = p.midi;
  if (!plays) return { text: `${NOBODY}.`, action: { label: "Play them on Keys", run: playKeys } };
  return blocksOf(p, plays).length ? null : empty(plays);
}

const chord = signal(false);
const EVERY = 100; // milliseconds
/** Listens for chords while something plays that follows one string. */
effect(() => {
  const now = source.value;
  if (!now || !playing.value || !subject.value?.follows) return;
  const watch = new ChordWatch();
  const heard = new Float32Array(LOOK);
  const timer = setInterval(() => {
    engine.device?.scopeIn.getFloatTimeDomainData(heard);
    chord.value = watch.look(heard);
  }, EVERY);
  return () => {
    clearInterval(timer);
    chord.value = false;
  };
});
// TRLC-LINKS: REQ-SND-791
function oneAtATime({ follows }: Subject): Why {
  const text = "I hear a chord; play one string at a time.";
  const other = SOURCES.find((s) => s.id === follows)!;
  if (!SOURCES.find((s) => s.id === source.value)!.several) return { text };
  return { text, action: { label: `Use ${other.name}`, run: () => void chooseSource(other.id).catch(fail) } };
}
export const whyQuiet = computed<Why | null>(() => {
  const s = subject.value;
  if (!s?.follows || !playing.value) return null;
  return unplayed(s) ?? (chord.value ? oneAtATime(s) : null);
});
