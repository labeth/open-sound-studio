// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Whether a sound ends when nobody plays any more. A part that is put into a loop later can make each round as loud as
// the one before.
import type { Phrase } from "../audio/messages.ts";
import { type Change, setNumber } from "./edit.ts";
import { decibels } from "./measure.ts";
import { offeredIn } from "./numbers.ts";
import { type Definition, everyPart, type Tree } from "./tree.ts";
import { HOW_MUCH } from "./twoways.ts";
import { AGAIN } from "./words.ts";

const SECOND = 48000;
const PLAYED = 1.5 * SECOND;
const LENGTH = 9 * SECOND;
/** The beginning of a phrase, and then nothing for some seconds. */
// TRLC-LINKS: REQ-SND-988
export function briefly(p: Phrase): Phrase {
  if (p.t === "notes") {
    const events = p.events.flatMap(({ at, e }) => {
      if (at < PLAYED) return [{ at, e }];
      return e.t === "off" ? [{ at: PLAYED, e }] : [];
    });
    return { t: "notes", length: LENGTH, events };
  }
  const left = new Float32Array(LENGTH);
  left.set(p.left.subarray(0, PLAYED));
  return { t: "audio", left, right: null };
}
const HEARD = -50; // dB
const LESS = 1; // dB that it falls at least from the fourth second to the ninth
// TRLC-LINKS: REQ-SND-988
function levelAt(wave: Float32Array, second: number): number {
  const some = wave.subarray(second * SECOND, (second + 1) * SECOND);
  return decibels(Math.sqrt(some.reduce((s, x) => s + x * x, 0) / Math.max(1, some.length)));
}
/** Of the sound after a brief phrase: whether it goes on as loud as it was, or grows until it is no number any more. */
// TRLC-LINKS: REQ-SND-988
export function goesOn(wave: Float32Array): boolean {
  if (!wave.every(Number.isFinite)) return true;
  const [early, late] = [levelAt(wave, 3), levelAt(wave, 8)];
  return late > HEARD && early - late < LESS;
}
type Loop = Extract<Tree, { t: "join" }>;
// TRLC-LINKS: REQ-SND-988
function loopsIn(all: Definition[]): Loop[] {
  const found = all.flatMap((d) => everyPart(d.body).flatMap((x) => (x.t === "join" && x.op === "~" ? [x] : [])));
  // (what stands in an inner definition is found from the outer one, too)
  return [...new Map(found.map((x) => [x.from, x])).values()];
}
/** Whether something in the text itself goes in again. */
// TRLC-LINKS: REQ-SND-988
export function hasLoop(all: Definition[]): boolean {
  return loopsIn(all).length > 0;
}

// --- to turn it down ---
/** A text with its definitions. */
interface Read {
  text: string;
  all: Definition[];
}
/** A change that makes what goes in again so many times as large; an empty one where it finds nothing to change. */
export type Calming = (r: Read, times: number) => Change[];
/** Each number that says how much goes in again. */
// TRLC-LINKS: REQ-SND-988
export function lessAgain({ text, all }: Read, times: number): Change[] {
  const numbers = all.flatMap((outer) => offeredIn(outer.body, { text, all, outer }));
  const found = numbers.flatMap((n) =>
    n.t === "number" && [AGAIN.name, HOW_MUCH].includes(n.take?.name ?? "") ? [n.x] : [],
  );
  const once = new Map(found.map((x) => [x.from, x]));
  return [...once.values()].flatMap((x) => setNumber(x, Number((Number.parseFloat(x.text) * times).toPrecision(2))));
}
const WAITS = /@|delay/;
/** Whether a loop holds the sound for a while: a filter goes round, too, and is no echo. */
// TRLC-LINKS: REQ-SND-988
function isEcho(loop: Loop, { text, all }: Read): boolean {
  const seen = new Set<string>();
  const waits = (x: Tree): boolean => {
    if (WAITS.test(text.slice(x.from, x.to))) return true;
    const names = everyPart(x).flatMap((y) => (y.t === "name" && !seen.has(y.text) ? [y.text] : []));
    for (const n of names) seen.add(n);
    return all.some((d) => names.includes(d.name) && waits(d.body));
  };
  return waits(loop);
}
/** A new number on the way back of each echo: it holds whatever stands in the loop. */
// TRLC-LINKS: REQ-SND-988
export function lessOnTheWay(r: Read, times: number): Change[] {
  return loopsIn(r.all)
    .filter((x) => isEcho(x, r))
    .flatMap(({ b }) => [
      { from: b.from, to: b.from, insert: "(" },
      { from: b.to, to: b.to, insert: ` : *(${times}))` },
    ]);
}
const TIMES = [0.7, 0.5, 0.35, 0.2, 0.1, 0.05, 0.02, 0.01, 0.003, 0.001];
/** Whether the sound goes on with a change in it; null when it does not work with it. */
export type Tried = (changes: Change[]) => Promise<boolean | null>;
/** "itself": it goes on without its echoes, too, as a hum or a tone does. */
export type Cure = { by: Calming } | "itself" | null;
/** Whether the sound goes on with the least that goes in again; null when this finds nothing, or does not work. */
// TRLC-LINKS: REQ-SND-988
async function atTheLeast(r: Read, by: Calming, goes: Tried): Promise<boolean | null> {
  const list = by(r, TIMES.at(-1)!);
  return list.length ? goes(list) : null;
}
/** What makes a sound fade that goes on: the least that goes in again is tried, so that a cure that is offered works. */
// TRLC-LINKS: REQ-SND-988
export async function cureOf(r: Read, goes: Tried): Promise<Cure> {
  if ((await atTheLeast(r, lessAgain, goes)) === false) return { by: lessAgain };
  const now = await atTheLeast(r, lessOnTheWay, goes);
  if (now === false) return { by: lessOnTheWay };
  const hasEcho = loopsIn(r.all).some((x) => isEcho(x, r));
  return now || !hasEcho ? "itself" : null;
}
/** The change that makes the sound fade, and how much of what went in again still does. */
export interface Calm {
  list: Change[];
  times: number;
}
/** As much of what goes in again as fades, by halves. */
// TRLC-LINKS: REQ-SND-988
export async function calmed(r: Read, by: Calming, goes: Tried): Promise<Calm> {
  let [from, to] = [0, TIMES.length - 1];
  while (from < to) {
    const mid = Math.floor((from + to) / 2);
    if ((await goes(by(r, TIMES[mid]))) === false) to = mid;
    else from = mid + 1;
  }
  return { list: by(r, TIMES[to]), times: TIMES[to] };
}
