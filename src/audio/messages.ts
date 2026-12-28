// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the page and the preview engine tell each other.
import type { ModuleSpec } from "./dsp.ts";
import type { Item } from "./instance.ts";
import type { NoteEvent } from "./voices.ts";

export type Side = 0 | 1;
export interface SlotSpec {
  spec: ModuleSpec;
  values: number[];
  on: boolean;
  /** Runs for the left and for the right. */
  twice?: boolean;
  /** The impulse response or the model that it plays. */
  item?: Item;
}
/** The chain of the part that plays the notes of a guitar-to-MIDI sound. */
export interface PlayedPart {
  mods: SlotSpec[];
  strip: Strip;
}
/** The place of a part in the whole: decibels, -1 (left) to 1, and silent or not. */
export interface Strip {
  level: number;
  pan: number;
  mute: boolean;
}
export interface TimedNote {
  /** Sample in the phrase. */
  at: number;
  e: NoteEvent;
}
/** A looped phrase: sound on the input, or notes. */
export type Phrase =
  { t: "audio"; left: Float32Array; right: Float32Array | null } | { t: "notes"; length: number; events: TimedNote[] };

export type ToEngine =
  | { m: "chain"; side: Side; mods: SlotSpec[]; played?: PlayedPart }
  | { m: "side"; side: Side }
  | { m: "param"; side: Side; node: number; i: number; v: number }
  | { m: "on"; side: Side; node: number; on: boolean }
  | { m: "strip"; strip: Strip }
  | { m: "note"; e: NoteEvent }
  | { m: "phrase"; phrase: Phrase | null }
  | { m: "play"; on: boolean }
  | { m: "bypass"; on: boolean }
  | { m: "match"; on: boolean }
  | { m: "tempo"; bpm: number }
  | { m: "live"; on: boolean }
  /** The channel of the raw input that the listener wants; null for none. */
  | { m: "input"; channel: number | null }
  /** The listener has just come: tell it where the backing is. */
  | { m: "listen" };

export interface Levels {
  m: "levels";
  inPeak: number;
  outPeak: [number, number];
  /** Meters of the chain that is heard: [node][meter]. */
  meters: number[][];
  voices: number;
  /** Position in the phrase, 0..1. */
  pos: number;
  /** Gain applied to match loudness, dB. */
  matchDb: number;
  clipped: boolean;
}
/** What a listener is told. Every `frame` is the audio device's own count of samples. */
export type Heard =
  /** The input as it came, from `frame` on. */
  | { m: "heard"; frame: number; samples: Float32Array }
  /** At `frame` the backing is at `beat`, counted from its start, and goes on at `bpm`; 0 is stopped. */
  | { m: "backing"; frame: number; beat: number; bpm: number }
  /** A new audio device: its frames count from 0 again. */
  | { m: "clock" }
  /** The input was unplugged or taken away. */
  | { m: "ended" };
export type FromEngine = Levels | { m: "error"; text: string; side: Side } | Heard;
