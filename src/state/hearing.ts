// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The player's guitar on an audio input: which one, whether it is in tune, how long the way through this computer is,
// and what the listener says of it. Nothing of it is kept but the numbers of the setup, and nothing leaves the computer.
// Only a run that the player asked to be recorded goes to the follower as a whole (recording.ts).

import { computed, signal } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import { type Clicks, clicks } from "../lib/practice/click.ts";
import { type Ask, COUNT_IN, type Run, type Told } from "../lib/practice/listener.ts";
import type { ToListener } from "../lib/practice/listener.worker.ts";
import listenerWorker from "../lib/practice/listener.worker.ts?worker&url";
import type { Struck } from "../lib/practice/rises.ts";
import { startWorker } from "../lib/startworker.ts";
import { fail, notify, recall, remember } from "./app.ts";
import { playing, stop, subject, tempo } from "./listen.ts";
import { feedAgain } from "./source.ts";

export interface Input {
  /** Undefined for the one that the browser takes by itself. */
  device: string | undefined;
  /** From 0. */
  channel: number;
}
export type Doing = "nothing" | "tuning" | "clicks" | "strums" | "run";
/** The input that is open. */
export const input = signal<Input | null>(null);
export const opening = signal(false);
export const inputs = signal<{ id: string; name: string }[]>([]);
export const doing = signal<Doing>("nothing");
/** The largest sample of the last pieces, from 0 to 1; falls slowly. */
export const level = signal(0);
/** Cents from the right pitch for each string that was played, the lowest first. */
export const tuning = signal<(number | null)[]>([null, null, null, null, null, null]);
export const strumsHeard = signal(0);

/** What was measured belongs to one input: another one has another delay. */
interface Setup {
  /** Seconds from a click to the player's note. */
  offset: number | null;
  lean: number | null;
  /** The last warm-up could not tell down from up: they are not judged with this input. */
  alike?: boolean;
}
const keyOf = (i: Input): string => `practice input ${i.device ?? "default"} ${i.channel}`;
// TRLC-LINKS: REQ-SND-920
function setupOf(i: Input): Setup {
  const kept = recall(keyOf(i));
  return kept ? (JSON.parse(kept) as Setup) : { offset: null, lean: null };
}
export const setup = signal<Setup>({ offset: null, lean: null });
// TRLC-LINKS: REQ-SND-920, REQ-SND-921
function measured(change: Partial<Setup>): void {
  setup.value = { ...setup.value, ...change };
  if (input.value) remember(keyOf(input.value), JSON.stringify(setup.value));
}
/** Without the clicks every note would be called late by the delay of the computer. */
export const ready = computed(() => input.value !== null && setup.value.offset !== null);

type Said<M extends Told["m"]> = Extract<Told, { m: M }>;
/** What a run wants to hear of the listener. */
export interface Follower {
  mark(t: Said<"mark">): void;
  /** The run is at `beat` at this time of `performance.now()`. */
  beat(at: { beat: number; now: number }): void;
  /** Only when the run is to be recorded: takes the recording, null when nothing came. */
  taped?(r: Said<"taped">["recording"]): void;
}
let worker: Worker | null = null;
let follower: Follower | null = null;
const FALL = 0.9;
/** Who takes what the listener says. */
const TAKES: { [M in Told["m"]]: (t: Said<M>) => void } = {
  level: ({ peak }) => {
    level.value = Math.max(peak, level.value * FALL);
  },
  mark: (t) => follower?.mark(t),
  beat: moved,
  taped: ({ recording }) => follower?.taped?.(recording),
  tuned: retuned,
  offset: clicked,
  strums: strummed,
  lost,
};
// TRLC-LINKS: REQ-SND-918, REQ-SND-919, REQ-SND-920, REQ-SND-921
function told(t: Told): void {
  return (TAKES[t.m] as (t: Told) => void)(t);
}
/** The player hears the click a little later than the audio device counts it. */
// TRLC-LINKS: REQ-SND-919
function moved({ time, beat, speed }: Said<"beat">): void {
  const { clock } = engine;
  if (!clock || !speed) return;
  const since = clock.currentTime - time - clock.outputLatency;
  follower?.beat({ beat, now: performance.now() - 1000 * since });
}
// TRLC-LINKS: REQ-SND-918
function retuned({ tuned }: Said<"tuned">): void {
  if (tuned) tuning.value = tuning.value.map((c, s) => (s === tuned.string ? tuned.cents : c));
}
// TRLC-LINKS: REQ-SND-920
function clicked({ offset }: Said<"offset">): void {
  rest();
  if (offset === null)
    notify("The notes did not come with the clicks. Play one string on each click, and try again.", { tone: "bad" });
  else measured({ offset });
}
// TRLC-LINKS: REQ-SND-921
function strummed({ heard, learned }: Said<"strums">): void {
  strumsHeard.value = heard;
  if (!learned) return;
  rest();
  const alike = learned.lean === null;
  measured({ lean: learned.lean, alike });
  if (alike) notify("Down and up sound much alike here, so I leave them out. All else is marked as usual: just play.");
}
// TRLC-LINKS: REQ-SND-919
function lost({ why }: Said<"lost">): void {
  if (why === "clock") {
    if (doing.value !== "run") return;
    measured({ offset: null });
    notify("The sound of this computer started anew. Play along with the clicks once more.", { tone: "bad" });
  } else {
    input.value = null;
    notify("The audio input was taken away. Connect it and choose it again.", { tone: "bad" });
  }
  rest();
}

// TRLC-LINKS: REQ-SND-919
function listener(): Worker {
  if (worker) return worker;
  worker = startWorker(listenerWorker);
  worker.onmessage = (e: MessageEvent<Told>) => told(e.data);
  const { port1, port2 } = new MessageChannel();
  worker.postMessage({ m: "port", port: port1 } satisfies ToListener, [port1]);
  engine.listen(port2);
  return worker;
}
// TRLC-LINKS: REQ-SND-919
function ask(a: Ask): void {
  listener().postMessage(a);
}
/** Asks the browser for the input; the page says beforehand what it listens to. */
// TRLC-LINKS: REQ-SND-909, REQ-SND-919
export async function openInput(i: Input): Promise<void> {
  opening.value = true;
  try {
    listener();
    await engine.openInput(i.device, i.channel);
    const all = await navigator.mediaDevices.enumerateDevices();
    // From here on without a pause: what the player starts once the new input is shown must not be stopped again.
    input.value = i;
    setup.value = setupOf(i);
    inputs.value = all
      .filter((d) => d.kind === "audioinput")
      .map((d, n) => ({ id: d.deviceId, name: d.label || `Input ${n + 1}` }));
    tune();
  } catch (e) {
    const denied = e instanceof DOMException && e.name === "NotAllowedError";
    fail(denied ? new Error("The browser did not allow the audio input. Allow the microphone for this page.") : e);
  } finally {
    opening.value = false;
  }
}
// TRLC-LINKS: REQ-SND-919
export function closeInput(): void {
  if (!input.value) return;
  rest();
  engine.closeInput();
  input.value = null;
  level.value = 0;
}
// TRLC-LINKS: REQ-SND-918
export function tune(): void {
  rest();
  tuning.value = tuning.value.map(() => null);
  doing.value = "tuning";
  ask({ m: "tune" });
}
/** Nothing is played or waited for; the input stays open. */
// TRLC-LINKS: REQ-SND-919
export function rest(): void {
  if (doing.value === "clicks" || doing.value === "run") endClicks();
  doing.value = "nothing";
  ask({ m: "rest" });
}
/** The tempo of the rest of the studio. */
let usual = tempo.value;
/** Plays a round of clicks again and again, instead of the sound that was chosen. */
// TRLC-LINKS: REQ-SND-920
function startClicks(c: Clicks): void {
  stop();
  subject.value = null;
  engine.chain(0, []);
  engine.chain(1, []);
  engine.phrase({ t: "audio", left: clicks(c), right: null });
  tempo.value = c.bpm;
  playing.value = true;
}
/** The other pages find the source and the tempo as they left them. */
// TRLC-LINKS: REQ-SND-920
function endClicks(): void {
  stop();
  feedAgain();
  tempo.value = usual;
}
const CLICKS = 8;
const CLICK_BPM = 80;
// TRLC-LINKS: REQ-SND-920
export function measureDelay(): void {
  rest();
  usual = tempo.value;
  doing.value = "clicks";
  ask({ m: "clicks", clicks: CLICKS });
  startClicks({ beats: COUNT_IN + CLICKS, bpm: CLICK_BPM, bar: 4 });
}
/** Half of them down, then half of them up. */
export const STRUMS = 8;
// TRLC-LINKS: REQ-SND-921
export function learnGuitar(chord: Struck[]): void {
  rest();
  strumsHeard.value = 0;
  doing.value = "strums";
  ask({ m: "strums", chord, count: STRUMS });
}
/** Plays the clicks of a run, one bar again and again, and tells the follower what is heard. */
// TRLC-LINKS: REQ-SND-919
export function listenToRun(run: Omit<Run, "offset" | "lean">, bpm: number, by: Follower): void {
  rest();
  usual = tempo.value;
  follower = by;
  doing.value = "run";
  const { offset, lean } = setup.value;
  ask({ m: "run", run: { ...run, offset: offset ?? 0, lean: lean ?? 0 }, tape: by.taped !== undefined });
  startClicks({ beats: run.round, bpm, bar: run.round });
}
