// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the keys part of a preset makes of the player's keys: transposition, velocity curve and bend range, as the
// unit does it (open-helixlt-firmware: host/crates/ohfw-app/src/app/keys.rs).
import type { NoteEvent } from "../audio/voices.ts";
import type { KeysSetup } from "./preset.ts";

/** The range of a bend event, in semitones, before a preset has its say. */
export const BEND_RANGE = 2;
const CURVES = { linear: (v: number) => v, soft: Math.sqrt, hard: (v: number) => v * v };
// TRLC-LINKS: REQ-SND-938
function velocityOf(curve: KeysSetup["velocity"], v: number): number {
  return typeof curve === "number" ? curve / 127 : CURVES[curve](v);
}
type Of<T extends NoteEvent["t"]> = Extract<NoteEvent, { t: T }>;
/** The keys that are down, each with the note it started: its end must reach that note, also after a new setup. */
export class PlayedKeys {
  private readonly down = new Map<number, number>();
  /** What the part gets of an event; null when it is nothing. */
  // TRLC-LINKS: REQ-SND-938
  through(e: NoteEvent, setup: KeysSetup | null): NoteEvent | null {
    if (e.t === "off") return this.release(e);
    if (!setup) return e;
    if (e.t === "bend") return { ...e, semitones: (e.semitones / BEND_RANGE) * setup.bend };
    return e.t === "on" ? this.press(e, setup) : e;
  }
  // TRLC-LINKS: REQ-SND-938
  private release(e: Of<"off">): NoteEvent {
    const note = this.down.get(e.note) ?? e.note;
    this.down.delete(e.note);
    return { ...e, note };
  }
  // TRLC-LINKS: REQ-SND-938
  private press(e: Of<"on">, setup: KeysSetup): NoteEvent | null {
    const note = e.note + 12 * setup.octave;
    if (note < 0 || note > 127) return null;
    this.down.set(e.note, note);
    return { ...e, note, vel: velocityOf(setup.velocity, e.vel) };
  }
}
