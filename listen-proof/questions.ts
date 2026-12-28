// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Writes every question of the proof with the figures of each note, so that ways to answer can be compared on
// the very same questions (ways.py).
//   node listen-proof/questions.ts EVENTS learn|proof OUT
import { closeSync, openSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { evidence, pieceAt } from "../src/lib/practice/evidence.ts";
import { FIGURES, figures } from "./figures.ts";
import {
  type Attack,
  complete,
  dice,
  mixer,
  type Recording,
  recordings,
  strings,
  type Trial,
  trials,
} from "./trials.ts";

const [, , folder, use, out] = process.argv;
interface Row {
  recording: string;
  from: string;
  kind: string;
  /** Notes that were struck, and seconds from the first string to the last. */
  size: number;
  last: number;
  at: number;
  asked: number[];
  wrong: number[];
  /** What the page itself says of each note. */
  evidence: number[];
}
const file = openSync(join(out, `${use}.f32`), "w");
const rows: Row[] = [];
// TRLC-LINKS: REQ-SND-912
function write(r: Recording, e: Attack, { x, t }: { x: Float32Array; t: Trial }): void {
  const asked = [...new Set(t.asked)];
  const p = pieceAt(x, e.at, e.next);
  for (const note of asked) {
    const others = asked.filter((o) => o !== note);
    writeSync(file, Float32Array.from(figures(p, note, others)));
  }
  const said = asked.map((note) =>
    evidence(
      p,
      note,
      asked.filter((o) => o !== note),
    ),
  );
  const size = new Set(e.notes.map(([n]) => n)).size;
  rows.push({
    ...{ recording: r.name, from: r.kind, kind: t.kind, size, last: e.last, at: e.at },
    ...{ asked, wrong: t.wrong, evidence: said },
  });
}
for (const r of recordings(folder).filter((o) => o.use === use)) {
  const mix = mixer(strings(folder, r));
  const roll = dice(`proof ${r.name}`);
  r.events.forEach((e, i) => {
    if (!complete(mix(), e)) return;
    for (const t of trials(r, i, roll)) write(r, e, { x: mix(t.without), t });
  });
}
if (!rows.length) throw new Error(`No recordings for "${use}" in ${folder}.`);
closeSync(file);
writeFileSync(join(out, `${use}.json`), JSON.stringify({ figures: FIGURES, rows }));
console.log(`${use}: ${rows.length} questions`);
