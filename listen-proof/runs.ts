// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The whole way from the signal to the mark: strikes on time and 80 ms off, and notes that were left out;
// the name of a chord that nobody asked for; and how long an answer takes to compute.
//   node listen-proof/runs.ts EVENTS learn|proof|final [KIND [PART PARTS]]
// KIND is the beginning of a kind of recording; PART (from 0) of PARTS measures only every so many recordings.
import { type ChordName, nameOfNotes } from "../src/lib/practice/chords.ts";
import { pieceAt } from "../src/lib/practice/evidence.ts";
import { chordHeard } from "../src/lib/practice/free.ts";
import { hear, type Question } from "../src/lib/practice/hear.ts";
import type { Mark } from "../src/lib/practice/mark.ts";
import { type Attack, complete, mixer, type Recording, recordings, strings } from "./trials.ts";

const [, , folder, use, only = "", part = "0", parts = "1"] = process.argv;
const ROOM = 0.25; // seconds without another strike on both sides, so that the question has one answer
const GAP = 0.8; // seconds between two strikes, in the middle of which a note was left out
const OFF = 0.08;

const counts = new Map<string, Map<string, number>>();
// TRLC-LINKS: REQ-SND-912
function count(question: string, answer: string): void {
  const row = counts.get(question) ?? new Map<string, number>();
  counts.set(question, row.set(answer, (row.get(answer) ?? 0) + 1));
}
let spent = 0;
let asked = 0;
const pitches = (e: Attack): number[] => e.notes.map(([p]) => p);
// TRLC-LINKS: REQ-SND-912
function timed(x: Float32Array, q: Omit<Question, "index">): Mark {
  const start = performance.now();
  const mark = hear(x, { index: 0, ...q }, "normal");
  spent += performance.now() - start;
  asked++;
  return mark;
}
const errors: number[] = [];
const TIMES = [
  ["on time", 0],
  ["80 ms late", OFF],
  ["80 ms early", -OFF],
] as const;
// TRLC-LINKS: REQ-SND-912
function strikes(r: Recording, x: Float32Array, i: number): void {
  const e = r.events[i];
  const before = r.events[i - 1]?.at ?? 0;
  if (Math.min(e.at - before, e.next - e.at) < ROOM) return;
  for (const [name, by] of TIMES) {
    const m = timed(x, { due: e.at - by, before: before - by, after: e.next - by, asked: pitches(e) });
    count(`${r.kind}: struck ${name}`, m.timing ?? "no strike found");
    if (!by) errors.push(...(m.off === null ? [] : [Math.abs(m.off)]));
  }
}
/** In the middle between two strikes nothing was played. */
// TRLC-LINKS: REQ-SND-912
function leftOut(r: Recording, x: Float32Array, i: number): void {
  const e = r.events[i];
  const following = r.events[i + 1];
  if (!following || e.next - e.at < GAP || following.at !== e.next) return;
  const due = (e.at + e.next) / 2;
  const sounds = new Set([...pitches(e), ...e.ringing.map(([p]) => p)]);
  const other = pitches(following).some((p) => !sounds.has(p));
  const m = timed(x, { due, before: e.at, after: e.next, asked: pitches(following) });
  count(`${r.kind}: left out, ${other ? "another note rings" : "the same rings on"}`, m.verdict);
}

// --- names ---
const minor = (n: ChordName): boolean => n.kind.startsWith("m") && !n.kind.startsWith("maj");
// TRLC-LINKS: REQ-SND-912
function judged(heard: ChordName | null, truths: ChordName[]): string {
  if (!heard) return "no name";
  if (truths.some((t) => t.root === heard.root && t.kind === heard.kind)) return "right name";
  return truths.some((t) => t.root === heard.root && minor(t) === minor(heard))
    ? "right root and family"
    : "another chord";
}
// TRLC-LINKS: REQ-SND-912
function named(r: Recording, x: Float32Array, e: Attack): void {
  const struck = pitches(e);
  if (new Set(struck.map((p) => p % 12)).size < 3) return;
  const truths = [struck, [...struck, ...e.ringing.map(([p]) => p)]].map(nameOfNotes).filter((t) => t !== null);
  if (truths.length) count(`${r.kind}: which chord is this`, judged(chordHeard(pieceAt(x, e.at, e.next)), truths));
}

const chosen = recordings(folder).filter((o) => o.use === use && o.kind.startsWith(only));
for (const r of chosen.filter((_, i) => i % Number(parts) === Number(part))) {
  const x = mixer(strings(folder, r))();
  r.events.forEach((e, i) => {
    if (!complete(x, e)) return;
    strikes(r, x, i);
    leftOut(r, x, i);
    named(r, x, e);
  });
}
for (const [question, answers] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
  const n = [...answers.values()].reduce((a, b) => a + b, 0);
  const shares = [...answers].sort((a, b) => b[1] - a[1]).map(([a, k]) => `${a} ${((100 * k) / n).toFixed(1)}%`);
  console.log(`${question.padEnd(50)} ${String(n).padStart(5)}  ${shares.join(", ")}`);
}
if (!errors.length) throw new Error(`No strikes for "${use}" in ${folder}.`);
errors.sort((a, b) => a - b);
console.log(
  `strike found within ${errors[errors.length >> 1]} ms (half), ${errors[Math.floor(errors.length * 0.95)]} ms (95%)`,
);
console.log(`${(spent / asked).toFixed(1)} ms of one core for an answer`);
