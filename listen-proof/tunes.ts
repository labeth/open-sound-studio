// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The tuner on real strings: open strings of the recordings that ring by themselves, against the pitch that the data set
// measured on the output of that string; as recorded, quiet, with noise and with hum.
//   node listen-proof/tunes.ts EVENTS JAMS PLAYER
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pieceAt } from "../src/lib/practice/evidence.ts";
import { TUNING } from "../src/lib/practice/song.ts";
import { tuned } from "../src/lib/practice/tuner.ts";
import { CHANGES, type Change } from "./strumruns.ts";
import { dice, type Recording, recordings, strings } from "./trials.ts";

const HALF = 0.5; // semitones from the open string
const LONG = 0.45; // seconds that a string has to ring
const SETTLED = 0.1; // seconds after the strike: a string starts sharp
const BEFORE = 0.3; // seconds before the strike
interface Label {
  time: number;
  duration: number;
  /** The pitch, with its fraction. */
  value: number;
}
interface Jams {
  annotations: { namespace: string; data: Label[] }[];
}
/** An open string: which one, how far it is off, and its sound. */
interface Open {
  string: number;
  cents: number;
  x: Float32Array;
}
/** The open strings of a take that ring long enough. */
// TRLC-LINKS: REQ-SND-912
function openStrings(folder: string, jams: string, r: Recording): Open[] {
  const file = join(jams, `${r.name}.jams`);
  if (!existsSync(file)) return [];
  const { annotations } = JSON.parse(readFileSync(file, "utf8")) as Jams;
  const each = annotations.filter((a) => a.namespace === "note_midi");
  const isOpen = (n: Label, s: number) => n.duration > LONG && Math.abs(n.value - TUNING[s]) < HALF;
  const found = each.flatMap(({ data }, string) => data.filter((n) => isOpen(n, string)).map((n) => ({ n, string })));
  if (!found.length) return [];
  const all = strings(folder, r);
  return found
    .filter(({ n }) => n.time > BEFORE)
    .map(({ n, string }) => {
      const from = Math.round((n.time - BEFORE) * 12_000);
      return { string, cents: 100 * (n.value - TUNING[string]), x: all[string].slice(from, from + 12_000) };
    });
}
// TRLC-LINKS: REQ-SND-912
function measure(open: Open[], change: Change): string {
  const heard = open.map((o) => {
    const t = tuned(pieceAt(change(o.x, dice(`${o.cents}`)), BEFORE + SETTLED, BEFORE + LONG));
    return { ...o, t };
  });
  const right = heard.filter((h) => h.t?.string === h.string);
  const others = heard.filter((h) => h.t && h.t.string !== h.string);
  const off = right.map((h) => Math.abs(h.t!.cents - h.cents)).sort((a, b) => a - b);
  const at = (q: number) => off[Math.floor(q * (off.length - 1))]?.toFixed(1);
  const pairs = [...new Set(others.map((h) => `${h.string}>${h.t!.string}`))].join(" ");
  return `${right.length} of ${open.length} heard, half within ${at(0.5)} cents, 90 % within ${at(0.9)}; as another string: ${others.length} (${pairs})`;
}
// TRLC-LINKS: REQ-SND-912
function main([folder, jams, player]: string[]): void {
  const takes = recordings(folder).filter(({ name }) => name.startsWith(`${player}_`));
  const open = takes.flatMap((r) => openStrings(folder, jams, r));
  for (const [name, change] of Object.entries(CHANGES)) console.log(name.padEnd(20), measure(open, change));
}
main(process.argv.slice(2));
