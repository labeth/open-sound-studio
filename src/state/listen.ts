// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What is heard: one subject (a sound, the open document, or a part of a preset), and A/B.
import { effect, signal } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import type { Levels, PlayedPart, Side, SlotSpec, Strip } from "../audio/messages.ts";
import { DEFAULT_SOURCE, type SourceId } from "../audio/phrases.ts";
import { type DrumName, drumNames } from "../lib/drumnames.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import type { SoundClass } from "../lib/ohx.ts";
import { dismiss, fail, notify, place, recall, remember } from "./app.ts";
import { type Sound, specOf, valuesOf } from "./library.ts";
import { hasPattern, suit } from "./source.ts";

export interface Subject {
  kind: "sound" | "doc" | "preset";
  id: string;
  title: string;
  cls: SoundClass | null;
  /** Plays notes rather than processing an input. */
  instrument: boolean;
  /** Names of the notes that a drum sound answers to. */
  drums: DrumName[];
  /** The phrase for a sound that follows one string at a time. */
  follows?: SourceId;
}
// TRLC-LINKS: REQ-SND-719
export function subjectOf(kind: Subject["kind"], id: string, i: ModuleInfo): Subject {
  return { kind, id, title: i.title, cls: i.cls, instrument: i.nIn === 0, drums: drumNames(i) };
}

export const subject = signal<Subject | null>(null);
export const playing = signal(false);
export const starting = signal(false);
export const volume = signal(Number(recall("volume") ?? 0.7));
export const bypass = signal(false);
export const match = signal(recall("match") !== "off");
export const tempo = signal(120);
export const side = signal<Side>(0);
/** Side B holds something to compare with. */
export const hasB = signal(false);
/** Why the engine stopped a sound, until something else is loaded. */
export const trouble = signal<string | null>(null);

const SILENCE: Levels = {
  m: "levels",
  inPeak: 0,
  outPeak: [0, 0],
  meters: [],
  voices: 0,
  pos: 0,
  matchDb: 0,
  clipped: false,
};
/** Read by the meters on every frame; not a signal, because it changes 30 times a second. */
export const live = { levels: SILENCE, at: 0, sounded: 0 };
const FAINT = 1e-5; // 100 dB below full scale
engine.onLevels = (levels) => {
  const at = performance.now();
  const sounded = Math.max(...levels.outPeak) > FAINT ? at : live.sounded;
  Object.assign(live, { levels, at, sounded });
};
/** The notice of it. */
let notice = 0;
engine.onError = (t) => {
  trouble.value = t;
  playing.value = false;
  notice = notify(t, { tone: "bad", action: { label: "Start again", run: () => void play() } });
};
effect(() => {
  engine.setVolume(volume.value);
  remember("volume", String(volume.value));
});
effect(() => {
  engine.send({ m: "match", on: match.value });
  remember("match", match.value ? "on" : "off");
});
effect(() => engine.send({ m: "bypass", on: bypass.value }));
effect(() => engine.send({ m: "tempo", bpm: tempo.value }));
effect(() => engine.send({ m: "side", side: side.value }));
effect(() => engine.send({ m: "play", on: playing.value }));

/** Everything but a part of a preset is heard as it is. */
const FLAT: Strip = { level: 0, pan: 0, mute: false };
/** Forget B. */
// TRLC-LINKS: REQ-SND-715
export function clearB(): void {
  side.value = 0;
  hasB.value = false;
  engine.chain(1, []);
}
// TRLC-LINKS: REQ-SND-711
function sourceFor(s: Subject): SourceId {
  if (s.follows) return s.follows;
  if (s.instrument && hasPattern()) return "pattern";
  if (s.drums.length) return "groove";
  return s.cls ? DEFAULT_SOURCE[s.cls] : s.instrument ? "arp" : "riff";
}
// TRLC-LINKS: REQ-SND-789
function forgetTrouble(): void {
  trouble.value = null;
  dismiss(notice);
}
/** What the engine stopped begins anew. */
// TRLC-LINKS: REQ-SND-789
function again(): void {
  if (!trouble.value) return;
  engine.again();
  forgetTrouble();
}
/** Hear something else, or a new version of the same. Playing goes on. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-719
export function setSubject(s: Subject, mods: SlotSpec[], played?: PlayedPart): void {
  const before = subject.value;
  const same = before?.id === s.id;
  forgetTrouble();
  subject.value = s;
  engine.chain(0, mods, played);
  if (s.kind !== "preset") engine.send({ m: "strip", strip: FLAT });
  if (same && before.follows === s.follows) return;
  if (!same) {
    clearB();
    bypass.value = false;
  }
  suit(sourceFor(s), s);
}
/** Put a chain on side B, to compare with. */
// TRLC-LINKS: REQ-SND-715
export function setCompare(mods: SlotSpec[]): void {
  engine.chain(1, mods);
  hasB.value = true;
}

// TRLC-LINKS: REQ-SND-719
export async function start(): Promise<boolean> {
  starting.value = true;
  try {
    await engine.start();
    return true;
  } catch (e) {
    fail(e, "Sound could not be started.");
    return false;
  } finally {
    starting.value = false;
  }
}
// TRLC-LINKS: REQ-SND-719, REQ-SND-789
export async function play(): Promise<void> {
  again();
  const runs = await start();
  // the engine can give up before the start is answered, and the Practice page has no Stop for a sound
  playing.value = runs && !trouble.value && place.value !== "practice";
}
// TRLC-LINKS: REQ-SND-719
export function stop(): void {
  playing.value = false;
}
// TRLC-LINKS: REQ-SND-719
export function heard(id: string): boolean {
  return playing.value && subject.value?.id === id;
}
let ticket = 0;
/** Makes a sound ready to be played; false when that failed or another one was chosen meanwhile. */
// TRLC-LINKS: REQ-SND-713, REQ-SND-719
export async function load(s: Sound, values = valuesOf(s.info)): Promise<boolean> {
  const mine = ++ticket;
  try {
    const spec = await specOf(s);
    if (mine !== ticket) return false;
    setSubject(subjectOf("sound", s.id, s.info), [{ spec, values, on: true }]);
    return true;
  } catch (e) {
    if (mine === ticket) fail(e);
    return false;
  }
}
/** Hear a sound from a list. */
// TRLC-LINKS: REQ-SND-719
export async function audition(s: Sound, values = valuesOf(s.info)): Promise<void> {
  const mine = ticket + 1; // (the one that load takes)
  starting.value = !playing.value; // a sound that is compiled first takes seconds in some browsers
  const ready = await load(s, values);
  if (mine === ticket) starting.value = false;
  if (ready && !playing.value) await play();
}
