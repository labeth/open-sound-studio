// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A recording as one file that any player plays: a WAV with what was asked for as text in its comment. The text names
// what is needed to look at the strokes again, and nothing of the player: no name, no date, no title, no device.
import type { Pattern } from "./pattern.ts";
import { type Recording, TAPE_RATE } from "./tape.ts";

/** What the recording was made with. */
export interface TapeSettings {
  pattern: Pick<Pattern, "id" | "name">;
  /** Beats in a minute as it was played. */
  bpm: number;
  /** Seconds from a click to the player's note, as it was measured. */
  offset: number;
  /** What the warm-up learned; null without it. */
  lean: number | null;
  /** The warm-up did not find down and up apart. */
  alike: boolean;
}
const round = (v: number): number => Math.round(v * 10_000) / 10_000;
/** The text in the file. */
// TRLC-LINKS: REQ-SND-976
export function aboutTape({ asked, missing }: Recording, s: TapeSettings): string {
  const strokes = asked.map(({ time, due }) => ({
    ...{ time: round(time), way: due.stroke?.way, damped: due.stroke?.muted, accent: due.stroke?.accent },
    notes: due.notes.map(({ pitch, string }) => ({ pitch, string })),
  }));
  const gone = missing.map(({ from, to }) => ({ from: round(from), to: round(to) }));
  const { pattern, bpm, offset, lean, alike } = s;
  const settings = { pattern: pattern.name, bpm: round(bpm), offset, lean, alike };
  return JSON.stringify({ about: "open-helixlt strumming, version 1", settings, strokes, missing: gone });
}
/** A part of the file: its name, its length, and what is in it, filled up to an even length. */
// TRLC-LINKS: REQ-SND-976
function part(name: string, content: Uint8Array): Uint8Array {
  const all = new Uint8Array(8 + content.length + (content.length % 2));
  all.set(new TextEncoder().encode(name));
  new DataView(all.buffer).setUint32(4, content.length, true);
  all.set(content, 8);
  return all;
}
// TRLC-LINKS: REQ-SND-976
function joined(...all: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of all) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}
/** One channel of 16-bit samples. */
// TRLC-LINKS: REQ-SND-976
function format(): Uint8Array {
  const v = new DataView(new ArrayBuffer(16));
  v.setUint16(0, 1, true); // plain samples
  v.setUint16(2, 1, true); // channels
  v.setUint32(4, TAPE_RATE, true);
  v.setUint32(8, 2 * TAPE_RATE, true); // bytes in a second
  v.setUint16(12, 2, true); // bytes of a sample
  v.setUint16(14, 16, true); // and its bits
  return new Uint8Array(v.buffer);
}
// TRLC-LINKS: REQ-SND-976
export function tapeFile(r: Recording, s: TapeSettings): Uint8Array {
  const text = new TextEncoder();
  const sound = new DataView(new ArrayBuffer(2 * r.samples.length));
  for (const [i, v] of r.samples.entries()) sound.setInt16(2 * i, v, true);
  const comment = part("ICMT", text.encode(`${aboutTape(r, s)}\0`));
  return part(
    "RIFF",
    joined(
      text.encode("WAVE"),
      part("fmt ", format()),
      part("LIST", joined(text.encode("INFO"), comment)),
      part("data", new Uint8Array(sound.buffer)),
    ),
  );
}
