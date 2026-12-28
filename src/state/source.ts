// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What feeds the sound that is heard: a phrase, a file, the live input, or the player's hands.
import { effect, signal } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import type { Phrase } from "../audio/messages.ts";
import { phrase, SOURCES, type SourceId } from "../audio/phrases.ts";
import { fail, notify } from "./app.ts";

export const source = signal<SourceId>("riff");
export const audioFile = signal<string | null>(null);
export const keyboardOpen = signal(false);
/** What the drums part of the open preset plays, while that is what is heard. */
export const ownPattern = signal<Phrase | null>(null);
/** The player chose the source; it then stays when the sound changes, if it fits. */
let chosen = false;
let fileAudio: Phrase | null = null;

// TRLC-LINKS: REQ-SND-711
export function fits(id: SourceId, instrument: boolean): boolean {
  if (id === "pattern") return ownPattern.value !== null;
  const kind = SOURCES.find((s) => s.id === id)!.kind;
  return (kind === "notes" || kind === "hands") === instrument;
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-712
function phraseOf(id: SourceId): Phrase | null {
  if (id === "file") return fileAudio;
  return id === "pattern" ? ownPattern.value : phrase(id);
}
/** Does the pattern have a beat yet? */
// TRLC-LINKS: REQ-SND-780
export function hasPattern(): boolean {
  return ownPattern.value?.t === "notes" && ownPattern.value.events.length > 0;
}
/** A change of the pattern is heard at once, and its first beat takes the place of the example. */
effect(() => {
  const now = source.peek();
  if (now === "pattern" && ownPattern.value) engine.phrase(ownPattern.value);
  else if (now === "groove" && !chosen && hasPattern()) void use("pattern");
});
// TRLC-LINKS: REQ-SND-711, REQ-SND-712
async function use(id: SourceId): Promise<void> {
  if (source.value === "live") engine.closeLive();
  source.value = id;
  engine.phrase(phraseOf(id));
  if (id === "live") await engine.openLive();
}
/** Feeds the source again after something else was played in its place. */
// TRLC-LINKS: REQ-SND-711
export function feedAgain(): void {
  engine.phrase(phraseOf(source.value));
}
/** Does the source that is chosen go with this sound? */
// TRLC-LINKS: REQ-SND-711, REQ-SND-791
function suits({ instrument, follows }: { instrument: boolean; follows?: SourceId }): boolean {
  const several = SOURCES.find((s) => s.id === source.value)!.several;
  return fits(source.value, instrument) && !(follows && several);
}
/** A phrase that the player chose is not taken away in silence. */
// TRLC-LINKS: REQ-SND-791
function tellReplaced(before: SourceId, now: SourceId): void {
  const [was, is] = [before, now].map((id) => SOURCES.find((s) => s.id === id)!.name);
  notify(`${is} plays now, because this sound follows one string at a time.`, {
    action: { label: `Back to ${was}`, run: () => void chooseSource(before) },
  });
}
/** The source that suits a sound, unless the player's own choice does. */
// TRLC-LINKS: REQ-SND-711, REQ-SND-791
export function suit(want: SourceId, sound: { instrument: boolean; follows?: SourceId }): void {
  const before = source.value;
  if (chosen && suits(sound)) return;
  void use(want);
  if (chosen && sound.follows && fits(before, sound.instrument)) tellReplaced(before, want);
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-712
export async function chooseSource(id: SourceId): Promise<void> {
  chosen = true;
  if (id === "hands") keyboardOpen.value = true;
  try {
    await use(id);
  } catch (e) {
    await use("riff");
    const denied = e instanceof DOMException && e.name === "NotAllowedError";
    fail(
      denied
        ? new Error(
            "The browser did not allow the audio input. Allow the microphone for this page and choose Live input again.",
          )
        : e,
    );
  }
}
// TRLC-LINKS: REQ-SND-712
export async function useAudio(f: File): Promise<void> {
  try {
    fileAudio = await engine.decode(f);
    audioFile.value = f.name;
    await chooseSource("file");
  } catch {
    notify(`${f.name} could not be read as audio.`, { tone: "bad" });
  }
}
