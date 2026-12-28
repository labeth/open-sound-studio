// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Practice mode: the song that is open, how it is to be played, and the run. With an input open (hearing.ts) the guitar
// is heard, and with a MIDI keyboard its keys are read (pressed.ts); without either an example is shown (simulate.ts),
// and the page says so.
import { computed, effect, signal, untracked } from "@preact/signals";
import { type Advice, chordOf, coach, handAdvice, nextTempo, praised, repeated } from "../lib/practice/coach.ts";
import { type Mark, score } from "../lib/practice/mark.ts";
import { fits, type Pattern, placeOf, strummed } from "../lib/practice/pattern.ts";
import { exerciseOf, PATTERNS, slowOf } from "../lib/practice/patterns.ts";
import {
  adviseOn,
  doubtsOf,
  dueFrom,
  type HeardStroke,
  habitsOf,
  judged,
  matched,
  type Rounds,
  SURE,
  settled,
  silentIn,
  wayHint,
  without,
} from "../lib/practice/rounds.ts";
import { simulated, simulatedStroke } from "../lib/practice/simulate.ts";
import {
  type Due,
  easier,
  type Fullness,
  type Part,
  readSong,
  type Song,
  type SongFile,
} from "../lib/practice/song.ts";
import { type Strike, settledStrings, strikesOf } from "../lib/practice/strings.ts";
import amazingGrace from "../songs/amazing-grace.json";
import changes from "../songs/change-g-c-d.json";
import odeToJoy from "../songs/ode-to-joy.json";
import scale from "../songs/scale-c-major.json";
import { notify, recall, remember } from "./app.ts";
import { closeInput, type Follower, listenToRun, ready, rest, setup } from "./hearing.ts";
import { ownSongs } from "./ownsongs.ts";
import { clearKeys, keyboardThere, leaveKeys, markedKeys, readKeys } from "./pressed.ts";
import { keep } from "./progress.ts";
import { endTape, startTape, taped, throwAway } from "./recording.ts";

export type Instrument = Part["instrument"];
export interface Entry {
  id: string;
  group: "own" | "songs" | "exercises" | "patterns";
  song: Song;
  pattern?: Pattern;
}
// TRLC-LINKS: REQ-SND-900
function entry(id: string, group: Entry["group"], file: unknown): Entry {
  return { id, group, song: readSong(file as SongFile) };
}
export const ENTRIES: Entry[] = [
  entry("ode-to-joy", "songs", odeToJoy),
  entry("amazing-grace", "songs", amazingGrace),
  entry("change-g-c-d", "exercises", changes),
  entry("scale-c-major", "exercises", scale),
  ...PATTERNS.map((p): Entry => ({ id: `pattern-${p.id}`, group: "patterns", song: exerciseOf(p), pattern: p })),
];

export type Stage = "songs" | "ready" | "play" | "result";
export const stage = signal<Stage>("songs");
export const instrument = signal<Instrument>(recall("practice instrument") === "keys" ? "keys" : "guitar");
export const leftHanded = signal(recall("left-handed") === "yes");
export const chosen = signal<{ entry: Entry; part: Part } | null>(null);
/** How it is played: percent of the tempo, how full, and which bars. */
export const tempo = signal(80);
export const fullness = signal<Fullness>("strums");
export const bars = signal({ from: 0, to: 1 });
/** The strumming pattern with which the chords are played; null as the song is written. */
export const pattern = signal<Pattern | null>(null);

// TRLC-LINKS: REQ-SND-901
export function pickInstrument(i: Instrument): void {
  instrument.value = i;
  remember("practice instrument", i);
}
// TRLC-LINKS: REQ-SND-902
export function pickHand(left: boolean): void {
  leftHanded.value = left;
  remember("left-handed", left ? "yes" : "no");
}
/** The songs and exercises for an instrument, each with its parts for it. */
// TRLC-LINKS: REQ-SND-901
export const offered = computed(() =>
  [...ownSongs.value.map((s): Entry => ({ ...s, group: "own" })), ...ENTRIES]
    .map((e) => ({ entry: e, parts: e.song.parts.filter((p) => p.instrument === instrument.value) }))
    .filter((o) => o.parts.length > 0),
);
/** What the progress is kept by. */
// TRLC-LINKS: REQ-SND-653
export function pieceOf(e: Entry, p: Part): string {
  return `${e.id} ${p.id}`;
}
// TRLC-LINKS: REQ-SND-901
export function open(entry: Entry, part: Part): void {
  chosen.value = { entry, part };
  bars.value = { from: 0, to: entry.song.bars };
  pattern.value = entry.pattern ?? null;
  if (entry.pattern) tempo.value = slowOf(entry.pattern);
  points.length = 0;
  drill = null;
  fullness.value = part.dues.some((d) => d.notes.length > 2 && part.instrument === "guitar") ? "strums" : "full";
  stage.value = "ready";
}
/** The notes that are played: the chosen bars, as full as chosen. */
export const played = computed<Part | null>(() => {
  if (!chosen.value) return null;
  const { entry, part } = chosen.value;
  const { beats, bars: all } = entry.song;
  const { from, to } = bars.value;
  const inside = (dues: Due[]) => dues.filter((d) => d.at >= from * beats && d.at < to * beats);
  if (pattern.value) return { ...part, dues: inside(strummed(part, pattern.value, all).dues) };
  return { ...part, dues: easier(inside(part.dues), fullness.value, beats) };
});

/** The patterns that the part can be played with. */
export const patterns = computed(() => {
  const now = chosen.value;
  return now ? PATTERNS.filter((p) => fits(now.part, now.entry.song.beats, p)) : [];
});

// --- the run ---
export const marks = signal<Mark[]>([]);
/** The strokes that were heard, also those that nobody asked for; in beats from the first bar that is played. */
export const strokes = signal<HeardStroke[]>([]);
export const running = signal(false);
/** Number of the note or chord that is due now or next. */
export const current = signal(0);
/** Read on every frame; in beats from the start of the song. */
export const clock = { started: 0, from: 0 };
const ANSWER_AFTER = 0.3; // seconds from a strike to its mark
const LAST_ANSWER = 3; // seconds that the end waits for the answers of the listener

/** Who is marked: the guitar that is heard, the keys that are read, or nobody, for whom an example is shown. */
export type Player = "guitar" | "keys" | "nobody";
/** Who would be marked in a run that begins now. */
export const there = computed<Player>(() => {
  const wanted = chosen.value?.part.instrument ?? instrument.value;
  return { guitar: ready.value, keys: keyboardThere.value }[wanted] ? wanted : "nobody";
});
/** Who is marked in this run; that does not change before the next one. */
export const player = signal<Player>("nobody");
/** Keys that were pressed though nobody asked for them. */
export const extraKeys = signal(0);
const heard = () => player.value === "guitar";
const LOST: Record<Player, string> = {
  guitar: "The studio does not hear the guitar any more. Look at the input and start again.",
  keys: "The MIDI keyboard was taken away. Connect it and start again.",
  nobody: "",
};
/** Without its instrument a run ends: nobody gets marks for what was not played. */
// TRLC-LINKS: REQ-SND-908
function watchThePlayer(): void {
  const gone = there.value !== player.value;
  untracked(() => {
    if (!gone || player.value === "nobody" || stage.value !== "play") return;
    pause();
    stage.value = "ready";
    notify(LOST[player.value], { tone: "bad" });
  });
}
effect(watchThePlayer);
// TRLC-LINKS: REQ-SND-902
export function beatsPerSecond(): number {
  return ((chosen.value?.entry.song.tempo ?? 60) * tempo.value) / 100 / 60;
}
/** Where the song is, before the first beat during the count-in. */
// TRLC-LINKS: REQ-SND-902
export function position(now: number): number {
  if (!running.value) return clock.from;
  return clock.from + ((now - clock.started) / 1000) * beatsPerSecond();
}
const EARLY = 0.3; // seconds that a key may come before the bar that it belongs to
/** The beat from which keys count; those of the count-in belong to nobody. */
let keysFrom = 0;
/** Where a key belongs that is pressed now. */
// TRLC-LINKS: REQ-SND-905
function placeOfKey(now: number): number | null {
  const at = position(now);
  return running.value && player.value === "keys" && at >= keysFrom ? at : null;
}
/** Nothing is listened to any more, and what was recorded is complete. */
// TRLC-LINKS: REQ-SND-902, REQ-SND-974
function beQuiet(): void {
  if (heard()) rest();
  endTape();
}
/** Counts in one bar and goes on from there. */
// TRLC-LINKS: REQ-SND-902, REQ-SND-919
function goFrom(bar: number, record?: Follower["taped"]): void {
  const { beats } = chosen.value!.entry.song;
  clock.from = (bar - 1) * beats;
  clock.started = performance.now();
  keysFrom = bar * beats - EARLY * beatsPerSecond();
  running.value = true;
  if (player.value === "nobody") return;
  const { dues } = played.value!;
  const start = dues.findIndex((d) => d.at >= bar * beats);
  if (start < 0) return finish();
  clearKeys(keysFrom);
  marks.value = marks.value.slice(0, start);
  strokes.value = strokes.value.filter((s) => s.at < (bar - bars.value.from) * beats - 0.5);
  if (!heard()) return;
  const run = { dues, first: clock.from, round: beats, strictness: "normal" as const, start };
  listenToRun(run, 60 * beatsPerSecond(), { mark: take, beat: follow, taped: record });
}
// TRLC-LINKS: REQ-SND-902
export function begin(): void {
  if (!chosen.value) return;
  throwAway();
  changeTempo();
  start();
}
/** Only the strumming of a guitar that is heard. */
export const canRecord = computed(() => pattern.value !== null && there.value === "guitar");
/** One run that is recorded, at the tempo that the page shows. A pause ends the recording, and no run follows by itself. */
// TRLC-LINKS: REQ-SND-974
export function beginRecorded(): void {
  if (!canRecord.value) return;
  const { offset, lean, alike = false } = setup.value;
  const { id, name } = pattern.value!;
  start(startTape({ pattern: { id, name }, bpm: 60 * beatsPerSecond(), offset: offset ?? 0, lean, alike }));
}
// TRLC-LINKS: REQ-SND-902
function start(record?: Follower["taped"]): void {
  marks.value = [];
  strokes.value = [];
  extraKeys.value = 0;
  current.value = 0;
  player.value = there.value;
  clearKeys(Number.NEGATIVE_INFINITY);
  stage.value = "play";
  goFrom(bars.value.from, record);
}
/** The backing says where it is. */
// TRLC-LINKS: REQ-SND-919
function follow({ beat, now }: { beat: number; now: number }): void {
  if (running.value) Object.assign(clock, { from: beat, started: now });
}
/** A stroke that did not come. */
const missed = (index: number): Mark => ({
  ...{ index, verdict: "missed", off: null, timing: null, wrong: [], unsure: [] },
});
// TRLC-LINKS: REQ-SND-917
function withStroke(mark: Mark, heard: HeardStroke | null): Mark {
  const { stroke } = played.value!.dues[mark.index];
  if (!stroke) return mark;
  if (mark.lost) return { ...mark, stroke: "unsure" };
  const seen = heard || mark.verdict === "unsure" ? mark : missed(mark.index);
  return { ...seen, stroke: judged(stroke, heard) };
}
/** The warm-up did not find down and up apart: then nothing is said of them. */
// TRLC-LINKS: REQ-SND-921
function waysAlike(): boolean {
  return heard() && setup.value.alike === true;
}
// TRLC-LINKS: REQ-SND-921
function asJudged(s: HeardStroke): HeardStroke {
  return waysAlike() ? { ...s, way: null, sure: 0 } : s;
}
// TRLC-LINKS: REQ-SND-919
function take({ mark, stroke, others }: Parameters<Follower["mark"]>[0]): void {
  const own = stroke && asJudged(stroke);
  marks.value = [...marks.value, withStroke(mark, own)];
  const from = bars.value.from * chosen.value!.entry.song.beats;
  const all = own ? [own, ...others.map(asJudged)] : others.map(asJudged);
  strokes.value = [...strokes.value, ...all.map((s) => ({ ...s, at: s.at - from }))];
}
/** Called on every frame of a run: moves on, marks what was played, and ends the run. */
// TRLC-LINKS: REQ-SND-902, REQ-SND-904
export function advance(now: number): void {
  const part = played.value;
  if (!running.value || !part) return;
  const at = position(now);
  if (!heard()) markUntil(part, at);
  const next = part.dues.findIndex((d) => d.at + d.length > at);
  if (next >= 0) current.value = next;
  const over = at - bars.value.to * chosen.value!.entry.song.beats;
  if (over > patience(part)) finish();
}
/** Beats that the end waits, while the listener still has something to say. */
// TRLC-LINKS: REQ-SND-919
function patience(part: Part): number {
  const waits = heard() && marks.value.length < part.dues.length;
  return waits ? LAST_ANSWER * beatsPerSecond() : 0;
}
/** Marks the notes whose answer is ready. */
// TRLC-LINKS: REQ-SND-904, REQ-SND-905, REQ-SND-908
function markUntil(part: Part, at: number): void {
  const due = part.dues.filter((d) => d.at + ANSWER_AFTER * beatsPerSecond() <= at).length;
  if (due <= marks.value.length) return;
  if (player.value === "nobody") return showExample(part, due);
  const read = markedKeys(part.dues, due, beatsPerSecond());
  marks.value = read.marks;
  extraKeys.value = read.extra.length;
}
/** Nobody plays: the marks up to `due` are made up, to show how the page works. */
// TRLC-LINKS: REQ-SND-908
function showExample(part: Part, due: number): void {
  const now = part.dues.slice(marks.value.length, due).map((_, i) => simulated(part, marks.value.length + i));
  const from = bars.value.from * chosen.value!.entry.song.beats;
  const hand = now.map(({ index }) => simulatedStroke(part, index));
  marks.value = [...marks.value, ...now.map((m, i) => withStroke(m, hand[i]))];
  strokes.value = [...strokes.value, ...hand.flatMap((s) => (s ? [{ ...s, at: s.at - from }] : []))];
}
// TRLC-LINKS: REQ-SND-902
export function pause(): void {
  clock.from = position(performance.now());
  running.value = false;
  beQuiet();
}
/** Who plays is counted in again, from the beginning of the bar. */
// TRLC-LINKS: REQ-SND-902
export function resumeRun(): void {
  const { beats } = chosen.value!.entry.song;
  if (player.value !== "nobody") return goFrom(Math.max(bars.value.from, Math.floor(clock.from / beats)));
  clock.started = performance.now();
  running.value = true;
}
const SLOWEST = 40;
/** Faster or slower by so many percent, also while it runs: it goes on from where it is. */
// TRLC-LINKS: REQ-SND-996
export function tempoBy(by: number): void {
  const next = Math.max(SLOWEST, Math.min(100, tempo.value + by));
  if (next === tempo.value) return;
  const on = running.value;
  if (on) pause();
  tempo.value = next;
  if (on) resumeRun();
}
/** A run from the first to the last bar counts for the days to come; an example does not. */
// TRLC-LINKS: REQ-SND-653
function keepRun(): void {
  const { entry, part } = chosen.value!;
  const all = bars.value.from === 0 && bars.value.to === entry.song.bars;
  if (all && player.value !== "nobody" && result.value.points !== null) keep(pieceOf(entry, part), result.value.points);
}
/** The points of the last rounds that were played the same way, and what that way was. */
const points: number[] = [];
let playedAs = "";
const way = (): string => JSON.stringify([bars.value, tempo.value, pattern.value?.id, fullness.value]);
/** The bars that the coach gave to practise: they go round until the player chooses others. */
let drill: { from: number; to: number } | null = null;
const goesRound = (): boolean => chosen.value?.entry.group === "patterns" || drill === bars.value;
// TRLC-LINKS: REQ-SND-907
function keepPoints(now: number): void {
  if (way() !== playedAs) points.length = 0;
  playedAs = way();
  points.push(now);
}
/** Before a round of an exercise: faster after two good ones, slower after two bad ones. */
// TRLC-LINKS: REQ-SND-907
function changeTempo(): void {
  if (way() !== playedAs || !(goesRound() || chosen.value!.entry.group === "exercises")) return;
  const next = nextTempo(points, tempo.value);
  if (next < tempo.value) notify(`Two rounds were hard. Now it goes slower, at ${next}%.`);
  tempo.value = next;
}
// TRLC-LINKS: REQ-SND-902, REQ-SND-907
export function finish(): void {
  const whole = marks.value.length === played.value?.dues.length;
  running.value = false;
  beQuiet();
  if (whole) keepRun();
  if (whole && goesOn() && !taped.value) return begin();
  stage.value = marks.value.length ? "result" : "ready";
}
const GOOD = 90;
/** Nobody plays, and the marks are made up. A pattern goes on all the same: it is there to be heard. */
// TRLC-LINKS: REQ-SND-907
function isExample(): boolean {
  return player.value === "nobody" && chosen.value?.entry.group !== "patterns";
}
const goesAgain = (): boolean => goesRound() && !isExample();
/** Good twice, and there is no faster tempo. */
// TRLC-LINKS: REQ-SND-907
function isLearned(): boolean {
  return points.length > 1 && nextTempo(points, tempo.value) === tempo.value;
}
const isHandClean = (): boolean => (patternAdvice.value?.cause ?? "clean") === "clean";
/** After a good round of a pattern, or of the bars that the coach gave, the next one follows by itself. */
// TRLC-LINKS: REQ-SND-907
function goesOn(): boolean {
  const now = result.value.points;
  if (now === null) return false;
  keepPoints(now);
  if (now < GOOD) return false;
  if (!isHandClean()) points.length = 0; // the chords are good, but the hand is not
  if (!points.length || !goesAgain()) return false;
  const done = isLearned();
  if (done) points.length = 0;
  return !done;
}
// TRLC-LINKS: REQ-SND-901
export function leave(): void {
  running.value = false;
  beQuiet();
  throwAway();
  stage.value = "songs";
}
/** Back to the settings: a run that goes on is over. */
// TRLC-LINKS: REQ-SND-901, REQ-SND-902
export function change(): void {
  if (running.value) pause();
  throwAway();
  stage.value = "ready";
}
/** While the page is open it reads the keys, and the instrument of the studio does not sound with them. */
// TRLC-LINKS: REQ-SND-905
export function come(): void {
  readKeys(placeOfKey);
}

/** The player goes to another page: nothing is heard or clicks there. */
// TRLC-LINKS: REQ-SND-909, REQ-SND-919
export function goAway(): void {
  leaveKeys();
  if (heard() && stage.value === "play") stage.value = "ready";
  if (running.value) pause();
  closeInput();
}

const dueOf = (m: Mark): Due => played.value!.dues[m.index];
/** The beat at which the first round begins: that of the first bar with a stroke, since a pickup has none. */
// TRLC-LINKS: REQ-SND-922
function firstRound(): number {
  const { beats } = chosen.value!.entry.song;
  return Math.floor(played.value!.dues[0].at / beats) * beats;
}
/** Beats from the beginning of the first round. */
const beatOf = (m: Mark): number => dueOf(m).at - firstRound();
/** What the strokes of all rounds of the pattern say together. */
const heardRounds = computed<Rounds | null>(() => {
  if (!pattern.value || !marks.value.length) return null;
  const p = pattern.value;
  const last = marks.value.at(-1)!;
  const whole = Math.floor((beatOf(last) + dueOf(last).length) / p.beats);
  const before = firstRound() - bars.value.from * chosen.value!.entry.song.beats;
  const strokesHeard = strokes.value.map((s) => ({ ...s, at: s.at - before }));
  const first = Math.round((played.value!.dues[0].at - firstRound()) * p.steps);
  const lost = marks.value.flatMap((m) => (m.lost ? [beatOf(m)] : []));
  return without(dueFrom(matched(p, strokesHeard, whole), first), p, lost);
});
/** The chords that are compared with each other: the same step in all rounds, or the same chord in all its strikes. */
// TRLC-LINKS: REQ-SND-917
function strikes(): Strike[] {
  const [p, r] = [pattern.value, heardRounds.value];
  if (!p || !r) return strikesOf(played.value?.dues ?? [], marks.value, (d) => chordOf(d) ?? "this chord");
  return marks.value.map((mark) => {
    const step = Math.round(beatOf(mark) * p.steps) % p.strokes.length;
    return { mark, due: dueOf(mark), same: `${step}`, place: `on ${placeOf(p, step)}`, all: r.marks.length };
  });
}
const strings = computed(() => settledStrings(strikes()));
/** The same with the doubts about single strings. */
export const rounds = computed<Rounds | null>(
  () => heardRounds.value && { ...heardRounds.value, strings: strings.value.doubts },
);
/** How many marks are missing because pieces of the sound did not come from the audio device. */
export const lostMarks = computed(() => marks.value.filter((m) => m.lost).length);
/** The marks as the player is told them: what is no habit is not sure, but where nothing at all was heard of a round. */
export const told = computed<Mark[]>(() => {
  const [p, r] = [pattern.value, rounds.value];
  const known = new Map(strings.value.marks.map((m) => [m.index, m]));
  const all = marks.value.map((m) => known.get(m.index) ?? m);
  if (!p || !r) return all;
  const [habits, silent, size] = [habitsOf(p, r), silentIn(r), p.strokes.length];
  return all.map((m) => {
    const at = Math.round(beatOf(m) * p.steps);
    return silent.includes(Math.floor(at / size)) ? m : settled(m, at % size, habits);
  });
});
const ALIKE = "Down and up: left out, since the warm-up did not find them apart on this guitar.";
// TRLC-LINKS: REQ-SND-917, REQ-SND-921
function wayHints(p: Pattern, r: Rounds): string[] {
  return waysAlike() ? [ALIKE] : p.strokes.map((_, step) => wayHint(p, r, step)).filter(Boolean);
}
/** What is only told to a player who asks. */
export const doubts = computed<string[]>(() => {
  const [p, r] = [pattern.value, rounds.value];
  if (!p || !r) return strings.value.doubts;
  if (r.marks.length < SURE) return [];
  return [...doubtsOf(p, r), ...wayHints(p, r)];
});
export const result = computed(() => score(told.value));
export const patternAdvice = computed(() => rounds.value && adviseOn(pattern.value!, rounds.value));
/** The pattern comes first: with a hand that does not swing the rest does not get better either. */
export const advice = computed<Advice | null>(() => {
  if (!chosen.value || !played.value || !marks.value.length) return null;
  const { song } = chosen.value.entry;
  const hand = patternAdvice.value;
  const at = hand?.cause === "too few" ? repeated(bars.value, song.bars) : bars.value;
  const first = hand && handAdvice(hand, at, tempo.value);
  if (first) return first;
  const a = coach({ song, part: played.value, marks: told.value, tempo: tempo.value, bars: bars.value });
  return hand ? praised(a, hand) : a;
});
/** Starts the exercise that the coach proposed. */
// TRLC-LINKS: REQ-SND-906
export function practise({ exercise }: Advice): void {
  drill = { from: exercise.from, to: exercise.to };
  bars.value = drill;
  tempo.value = exercise.tempo;
  begin();
}
