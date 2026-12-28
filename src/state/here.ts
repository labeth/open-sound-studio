// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the open page is about, if there is something to hear in it: for the play button and for the
// player's own hands.
import { computed, effect, signal, untracked } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import { SOURCES } from "../audio/phrases.ts";
import type { NoteEvent } from "../audio/voices.ts";
import { PlayedKeys } from "../lib/keysetup.ts";
import type { KeysSetup } from "../lib/preset.ts";
import { fail, type Place, place } from "./app.ts";
import { compiled, doc, hear, hearWhenReady, titleOf, waits } from "./doc.ts";
import { playable, selected } from "./library.ts";
import { load, play, playing, start, stop, subject } from "./listen.ts";
import { part, preset } from "./presets.ts";
import { hearPreset } from "./rig.ts";
import { valuesHere } from "./selection.ts";
import { keyboardOpen, source } from "./source.ts";

interface Here {
  /** Of the subject that it becomes. */
  id: string;
  title: string;
  instrument: boolean;
  load: () => unknown;
}
// TRLC-LINKS: REQ-SND-713, REQ-SND-719
function ofLibrary(): Here | null {
  const s = selected.value;
  if (!s || !playable(s)) return null;
  return { id: s.id, title: s.info.title, instrument: s.info.nIn === 0, load: () => load(s, valuesHere(s)) };
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-713
function ofDocument(): Here | null {
  const c = compiled.value;
  if (waits.value)
    return {
      id: doc.value!.id,
      title: titleOf(doc.value!.source),
      instrument: false,
      load: hearWhenReady,
    };
  return c && { id: doc.value!.id, title: c.info.title, instrument: c.info.nIn === 0, load: hear };
}
// TRLC-LINKS: REQ-SND-713, REQ-SND-749
function ofPreset(): Here | null {
  const p = preset.value;
  return p && { id: `${p.id}/${part.value}`, title: p.name, instrument: part.value !== "guitar", load: hearPreset };
}
const OF: Record<Place, () => Here | null> = {
  create: ofDocument,
  presets: ofPreset,
  library: ofLibrary,
  practice: () => null,
  // (it is about no sound: what was heard last stays, else the one that was chosen in the library)
  unit: () => (subject.value ? null : ofLibrary()),
};
export const here = computed(() => OF[place.value]());

/** Play or stop, as the space bar does. */
// TRLC-LINKS: REQ-SND-719
export async function playOrStop(): Promise<void> {
  if (place.value === "practice") return; // what sounds there are the clicks of a run
  if (playing.value) return stop();
  if (!subject.value) await here.value?.load();
  if (subject.value) await play();
}

/** The Practice page has no Play and Stop for the sound that was heard before, so it does not go on there. */
// TRLC-LINKS: REQ-SND-997
function quietForPractice(): void {
  if (place.value === "practice") untracked(stop);
}
effect(quietForPractice);
/** Is there an instrument for the hands? On a page about nothing that sounds, it is the one that was heard last. */
export const handsPlay = computed(() => (here.value ?? subject.value)?.instrument ?? false);
/** The instrument of the page is what the hands play. */
// TRLC-LINKS: REQ-SND-713
async function takeUp(): Promise<void> {
  const h = here.value;
  if (h?.instrument && subject.value?.id !== h.id) await h.load();
}
/** With the keyboard open, choosing an instrument makes it ready, so that the first key sounds at once. */
effect(() => {
  if (keyboardOpen.value && here.value) untracked(() => void takeUp());
});
/** Is a phrase playing the instrument? The player's own notes take its place. */
// TRLC-LINKS: REQ-SND-713
function phraseRuns(): boolean {
  const byItself = SOURCES.find((s) => s.id === source.value)!.kind === "notes";
  return playing.value && byItself && !!subject.value?.instrument;
}
/** The player's own notes have stopped the phrase, and it has not begun again. */
export const tookOver = signal(false);
effect(() => {
  void subject.value?.id;
  if (playing.value || !keyboardOpen.value) tookOver.value = false;
});
/** The phrase makes room for the player. */
// TRLC-LINKS: REQ-SND-713
function giveWay(): void {
  stop();
  tookOver.value = true;
}
const keys = new PlayedKeys();
/** The setup of the keys part, when that is what plays. */
// TRLC-LINKS: REQ-SND-938
function keysOf(id: string | undefined): KeysSetup | null {
  const p = preset.value;
  return p && id === `${p.id}/keys` ? p.keys : null;
}
// TRLC-LINKS: REQ-SND-713, REQ-SND-938
async function sendNote(e: NoteEvent): Promise<void> {
  if (!handsPlay.value) return;
  await takeUp();
  if (e.t === "on" && phraseRuns()) giveWay();
  const played = keys.through(e, keysOf(subject.value?.id));
  if (played && (engine.running || (await start()))) engine.note(played);
}
let before: Promise<void> = Promise.resolve();
/** A note of the on-screen keyboard or of a MIDI keyboard; they stay in order while the sound loads. */
// TRLC-LINKS: REQ-SND-713
export function playNote(e: NoteEvent): Promise<void> {
  before = before.then(() => sendNote(e)).catch(fail); // a sound that did not load leaves the keys working
  return before;
}
