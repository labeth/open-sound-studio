// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The strumming patterns of the studio, each as an exercise of its own: four bars of one chord that is easy to hold.
import patterns from "../../songs/patterns.json" with { type: "json" };
import { type Pattern, type PatternFile, readPattern } from "./pattern.ts";
import { readSong, type Song } from "./song.ts";

export const PATTERNS: Pattern[] = (patterns as PatternFile[]).map(readPattern);
/** Rounds of an exercise: enough to tell a habit from a slip. */
export const ROUNDS = 4;
const [SHAPE, FINGERS, CHORD] = ["022000", "x23xxx", "Em"];

// TRLC-LINKS: REQ-SND-915
export function exerciseOf(p: Pattern): Song {
  const bars = Array.from({ length: ROUNDS }, (_, i) => i * p.beats);
  return readSong({
    ...{ format: 1, title: p.name, origin: p.about, arrangement: "", license: "GPL-3.0-or-later", key: CHORD },
    ...{ tempo: p.tempo, beats: p.beats, chords: [[0, CHORD]] },
    ...{ sections: [], fingers: { [SHAPE]: FINGERS } },
    parts: [
      {
        ...{ id: "pattern", name: "Strumming", level: p.level, instrument: "guitar" },
        events: bars.map((at) => [at, p.beats, SHAPE]),
      },
    ],
  });
}
/** Percent of its tempo at which a pattern is learned, in steps of five. */
// TRLC-LINKS: REQ-SND-915
export function slowOf(p: Pattern): number {
  return Math.max(40, Math.round((20 * p.slow) / p.tempo) * 5);
}
