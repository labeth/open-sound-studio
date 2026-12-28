// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Strumming patterns through the same listener as in the studio, piece by piece: every stroke, and what is said about
// the pattern after four rounds, with one mistake in every round or with none.
//   node listen-proof/patternruns.ts EVENTS STRUMS.json WEIGHTS.json PLAYER [PART PARTS [one|varied [PATTERN]]]
// "one" repeats a single strum in all the rounds; "varied" lets three or more strums of the same chord take turns, as a
// hand does. With a PATTERN every hand plays that one, for more cases of what few patterns have.
import { readFileSync } from "node:fs";
import type { Heard } from "../src/audio/messages.ts";
import { grouped } from "../src/lib/practice/group.ts";
import { Listener, type Told } from "../src/lib/practice/listener.ts";
import type { Weights } from "../src/lib/practice/net.ts";
import { type Pattern, strummed } from "../src/lib/practice/pattern.ts";
import { PATTERNS, ROUNDS } from "../src/lib/practice/patterns.ts";
import type { Part } from "../src/lib/practice/song.ts";
import { filtered, RATE, TAPS } from "../src/lib/practice/spectrum.ts";
import { type Ear, earOf } from "../src/lib/practice/strum.ts";
import { handsOf, type Mistake, type Performance, type Plan, perform, type Take, takesOf } from "./perform.ts";
import type { Starts } from "./strokes.ts";
import { print, tally } from "./tally.ts";
import { recordings, strings } from "./trials.ts";

const FRAMES = 48000;
const PIECE = 2400;
const UP = FRAMES / RATE;
/** 12 kHz to the 48 kHz of the audio device. */
// TRLC-LINKS: REQ-SND-912
export function faster(x: Float32Array): Float32Array {
  const wide = new Float32Array(x.length * UP + TAPS);
  x.forEach((v, i) => {
    wide[i * UP + (TAPS - 1) / 2] = UP * v;
  });
  return Float32Array.from({ length: x.length * UP }, (_, i) => filtered(wide, i));
}
/** The chord of a take, held for all the rounds. */
// TRLC-LINKS: REQ-SND-912
export function partOf(t: Take, p: Pattern, rounds: number): Part {
  const notes = t.chord.map(([pitch, string]) => ({ pitch, string, fret: 0 }));
  const dues = [{ at: 0, length: rounds * p.beats, notes }];
  return strummed({ id: "", name: "", level: 1, instrument: "guitar", dues }, p, rounds);
}
/** All that the listener says of a performance whose first beat is one bar after the start. */
// TRLC-LINKS: REQ-SND-912
export function listened(ear: Ear, { t, plan, done }: { t: Take; plan: Plan; done: Performance }): Told[] {
  const { pattern, bpm, rounds } = plan;
  const told: Told[] = [];
  const listener = new Listener(ear, (m) => told.push(m));
  const bar = Math.round(((pattern.beats * 60) / bpm) * FRAMES);
  const run = { dues: partOf(t, pattern, rounds).dues, first: -pattern.beats, round: pattern.beats };
  listener.ask({ m: "run", run: { ...run, offset: 0, lean: 0, strictness: "normal", start: 0 } });
  const y = faster(done.x);
  for (let at = 0; at + PIECE <= y.length; at += PIECE) {
    if (at % bar < PIECE) listener.take({ m: "backing", frame: at - (at % bar), beat: 0, bpm } satisfies Heard);
    listener.take({ m: "heard", frame: at, samples: y.slice(at, at + PIECE) });
  }
  return told;
}
const TEMPOS = [60, 80, 100, 120, 140, 160];
const WIDE = [0.003, 0.008, 0.015, 0.025, 0.04, 0.06];
const FASTEST = 0.6; // of a step that a strum may take
/** Each take plays one pattern with each mistake that is possible in it. */
// TRLC-LINKS: REQ-SND-912
export function plansFor(n: number, id = ""): Plan[] {
  const pattern = PATTERNS.find((p) => p.id === id) ?? PATTERNS[n % PATTERNS.length];
  const most = pattern.steps === 4 ? 100 : 160;
  const bpm = Math.min(most, TEMPOS[(n * 5 + Math.floor(n / 10)) % TEMPOS.length]);
  const spread = Math.min(WIDE[(n * 7 + Math.floor(n / 6)) % WIDE.length], (FASTEST * 60) / bpm / pattern.steps);
  const where = (f: (i: number) => boolean) => pattern.strokes.findLastIndex((_, i) => f(i));
  const plan = (mistake: Mistake, step: number, only: number | null = null): Plan[] =>
    step < 0 ? [] : [{ pattern, bpm, spread, rounds: ROUNDS, mistake, step, only }];
  const ringing = where((i) => !!pattern.strokes[i] && !pattern.strokes[i].muted);
  return [
    ...plan("none", 0),
    ...plan("missing", ringing),
    ...plan("missing", ringing, n % ROUNDS),
    ...plan("other way", ringing),
    ...plan(
      "extra",
      where((i) => !pattern.strokes[i]),
    ),
    ...plan(
      "not damped",
      where((i) => !!pattern.strokes[i]?.muted),
    ),
    ...plan(
      "no accent",
      where((i) => !!pattern.strokes[i]?.accent && !pattern.strokes[i].muted),
    ),
  ];
}
/** The strums to play with: at most four of each recording of a player. */
// TRLC-LINKS: REQ-SND-912
export function takesFrom(folder: string, starts: string, player: string): Take[] {
  const known = JSON.parse(readFileSync(starts, "utf8")) as Record<string, (Starts | null)[]>;
  const chosen = recordings(folder).filter((r) => r.name in known && r.name.startsWith(player));
  return chosen.flatMap((r) => takesOf(r, strings(folder, r), known[r.name]));
}
const EACH = 4; // strums of a recording, or patterns of a varied hand
/** Who plays what: a hand for each performance. */
// TRLC-LINKS: REQ-SND-912
export function hands(takes: Take[], varied: boolean): Take[][] {
  if (varied) return handsOf(takes).flatMap((hand) => Array.from({ length: EACH }, () => hand));
  const songs = grouped(takes, (t) => t.name.split(" ")[0]);
  return [...songs.values()].flatMap((all) => all.slice(0, EACH).map((t) => [t]));
}
/** What test/practice-fair.test.ts needs to show the page to this player. */
// TRLC-LINKS: REQ-SND-912
function forThePage({ name, chord }: Take, plan: Plan, told: Told[]) {
  const marks = told.filter((t) => t.m === "mark");
  return { hand: name, chord, plan: { pattern: plan.pattern.id, mistake: plan.mistake }, told: marks };
}
// TRLC-LINKS: REQ-SND-912
function main([folder, starts, weights, player, ...rest]: string[]): void {
  const [part = "0", parts = "1", how = "one", id = ""] = rest;
  const ear = earOf(JSON.parse(readFileSync(weights, "utf8")) as Weights);
  const all = hands(takesFrom(folder, starts, player), how === "varied");
  all.forEach((hand, n) => {
    if (n % Number(parts) !== Number(part)) return;
    for (const plan of plansFor(n, id)) {
      const done = perform(hand, plan, (plan.pattern.beats * 60) / plan.bpm);
      const told = listened(ear, { t: hand[0], plan, done });
      const title = tally({ plan, done, told });
      if (process.env.TOLD) console.log(`TOLD\t${JSON.stringify(forThePage(hand[0], plan, told))}`);
      const what = `${plan.mistake}${plan.only === null ? "" : " once"}`;
      console.log(["CASE", hand[0].name, plan.pattern.id, plan.bpm, plan.spread, what, title].join("\t"));
    }
  });
  console.log(`${all.length} hands to play with`);
  print();
}
if (process.argv[1]?.endsWith("patternruns.ts")) main(process.argv.slice(2));
