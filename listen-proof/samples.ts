// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Writes what train.py learns from: the figures of notes that were struck and of notes that were not.
//   node listen-proof/samples.ts EVENTS OUT
import { closeSync, openSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { type Piece, pieceAt } from "../src/lib/practice/evidence.ts";
import { FIGURES, figures } from "./figures.ts";
import { complete, dice, mixer, type Recording, recordings, strings, type Trial, trials } from "./trials.ts";

const [, , folder, out] = process.argv;
const HIDDEN = 3; // of 10 notes are asked for alone, as when the program does not know the chord
const FAR = [-24, -19, -12, -7, -5, -4, -3, -2, 2, 3, 4, 5, 7, 12, 19, 24];

interface Sample {
  note: number;
  others: number[];
  struck: boolean;
}
/** Each note of a question. */
// TRLC-LINKS: REQ-SND-912
function asked(t: Trial, roll: (n: number) => number): Sample[] {
  return t.asked.map((note) => ({
    note,
    others: roll(10) < HIDDEN ? [] : t.asked.filter((o) => o !== note),
    struck: !t.wrong.includes(note),
  }));
}
/** Notes that nobody asked for and that do not sound. */
// TRLC-LINKS: REQ-SND-912
function absent(played: number[], sounding: Set<number>, roll: (n: number) => number): Sample[] {
  return played.flatMap((p) => {
    const note = p + FAR[roll(FAR.length)];
    if (sounding.has(note) || note < 40 || note > 88) return [];
    return [{ note, others: roll(10) < HIDDEN ? [] : played.filter((o) => o !== p), struck: false }];
  });
}

const file = openSync(join(out, "samples.f32"), "w");
const uses: string[] = [];
const names: string[] = [];
// TRLC-LINKS: REQ-SND-912
function write(r: Recording, p: Piece, samples: Sample[]): void {
  for (const s of samples) {
    writeSync(file, Float32Array.from([Number(s.struck), ...figures(p, s.note, s.others)]));
    uses.push(r.kind);
    names.push(r.name);
  }
}
// TRLC-LINKS: REQ-SND-912
function learnFrom(r: Recording): void {
  const mix = mixer(strings(folder, r));
  const all = mix();
  const roll = dice(r.name);
  r.events.forEach((e, i) => {
    if (!complete(all, e)) return;
    const whole = pieceAt(all, e.at, e.next);
    for (const t of trials(r, i, roll)) {
      const p = t.without === null ? whole : pieceAt(mix(t.without), e.at, e.next);
      write(r, p, asked(t, roll));
    }
    const played = e.notes.map(([n]) => n);
    write(r, whole, absent(played, new Set([...played, ...e.ringing.map(([n]) => n)]), roll));
  });
  console.log(r.name, uses.length);
}
recordings(folder)
  .filter((r) => r.use === "learn")
  .forEach(learnFrom);
closeSync(file);
writeFileSync(join(out, "samples.json"), JSON.stringify({ figures: FIGURES, kinds: uses, recordings: names }));
