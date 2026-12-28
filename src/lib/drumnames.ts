// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The drums of the notes: of a kit in Faust as its keys say it, of a kit in C as General MIDI gives them.
import type { ModuleInfo } from "./faustui.ts";

export interface DrumName {
  note: number;
  label: string;
}
const FIRST = 35;
const GENERAL = [
  ...["Kick 2", "Kick", "Stick", "Snare", "Clap", "Snare 2", "Tom 1", "Hat", "Tom 2", "Hat pedal", "Tom 3", "Open hat"],
  ...["Tom 4", "Tom 5", "Crash", "Tom 6", "Ride", "China", "Ride bell", "Tambourine", "Splash", "Cowbell", "Crash 2"],
  ...["Vibraslap", "Ride 2", "Bongo 1", "Bongo 2", "Conga mute", "Conga 1", "Conga 2", "Timbale 1", "Timbale 2"],
  ...["Agogo 1", "Agogo 2", "Cabasa", "Maracas", "Whistle 1", "Whistle 2", "Guiro 1", "Guiro 2", "Claves"],
  ...["Block 1", "Block 2", "Cuica 1", "Cuica 2", "Triangle 1", "Triangle 2"],
].map((label, i): DrumName => ({ note: FIRST + i, label }));

/** The drums that a sound has, for the keyboard; none when it is no kit. */
// TRLC-LINKS: REQ-SND-710
export function drumNames({ cls, nIn, voices, drumKeys }: ModuleInfo): DrumName[] {
  if (drumKeys.length) return drumKeys;
  return cls === "drums" && !nIn && !voices ? GENERAL : [];
}
