// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What the last press in the picture has done: said beside the way back, and marked where it is. When the whole
// sound got louder or quieter by it, that is said too, with a press that gives it the old loudness back.
import { computed, effect, signal } from "@preact/signals";
import { doc, info } from "../state/doc.ts";
import { source } from "../state/source.ts";
import { canRedo, canUndo, undone } from "../state/undo.ts";
import { evened } from "./balance.ts";
import { rowFrom } from "./groups.ts";
import type { Measured } from "./measure.ts";
import { type Pair, textOf } from "./paired.ts";
import { type Chosen, chosen, definitions, drawnNow, isIn, program, write } from "./state.ts";
import { type Definition, definitionsOf, everyPart, type Place } from "./tree.ts";
import { rowOf } from "./ways.ts";
import { arity, whole } from "./wires.ts";

/** Why the sound may be louder now, or quieter. */
export interface Why {
  louder: string;
  quieter: string;
}
interface Taken {
  says: string;
  /** The definition that is new or changed. */
  mark: string | null;
  /** The step that takes it back. */
  step: string | null;
  /** What came out before, of which phrase; only when a change of the loudness is to be told. */
  before?: Before;
}
interface Before {
  m: Measured | undefined;
  source: string;
  why: Why;
  /** The part that a change of the loudness is there for. */
  part: string | null;
}
/** What came out before a change, and why it may be louder now; or that nothing is to be said of the loudness. */
export type Than = { m: Measured | undefined; why: Why } | "settled";
const SINCE: Why = { louder: "because of your last changes", quieter: "because of your last changes" };
const KEPT = 50;
const all = signal<Taken[]>([]);
/** What the step that can be taken back now has done: after an undo, the one before it again. */
export const taken = computed(() => all.value.findLast((t) => t.step !== null && t.step === canUndo.value) ?? null);
/** The step of this sound that was taken back last, as long as it can be done again. */
export const takenBack = computed(
  () => (undone.value && all.value.find((t) => t.step === canRedo.value)?.step) || null,
);
/** What was changed in the open sound only to even out a new part. */
export const pairs: Pair[] = [];
/** Another sound has other steps. */
let whose = "";
effect(() => {
  const { id } = doc.value ?? { id: "" };
  if (id !== whose) {
    all.value = [];
    pairs.length = 0;
  }
  whose = id;
});
/** The definition in the code that it is about. */
export const fresh = computed((): Definition | null => {
  const t = taken.value;
  return (t?.mark && definitions.value.find((d) => d.name === t.mark)) || null;
});
/** Where the open picture names a definition. */
// TRLC-LINKS: REQ-SND-954
function namedIn(name: string): Place | undefined {
  const parts = drawnNow.value.flatMap((d) => [d.body, ...everyPart(d.body)]);
  return parts.find((x) => x.t === "name" && x.text === name) ?? inside(name);
}
/** The definition itself is open: all of it is meant. */
// TRLC-LINKS: REQ-SND-954
function inside(name: string): Place | undefined {
  const d = definitions.value.find((x) => x.name === name);
  return d && drawnNow.value.some((o) => isIn(d.body, o)) ? d.body : undefined;
}
/** An offer of the old loudness that the player has not seen yet, or not answered. */
// TRLC-LINKS: REQ-SND-958
function openOffer(): Before | null {
  const [b, now] = [all.value.at(-1)?.before, whole.value];
  if (!b?.m || b.source !== source.value) return null;
  return !now || now === b.m || tipOf(b, now) ? b : null;
}
/** Whoever goes on quickly keeps the offer: the loudness is then compared with that before the first of the changes. */
// TRLC-LINKS: REQ-SND-958
function beforeOf(mark: string | null, than?: Than): Before | undefined {
  if (than === "settled") return undefined;
  const b = openOffer();
  if (b) return { ...b, why: SINCE, part: than && mark !== b.part ? null : b.part };
  return than && { ...than, source: source.value, part: mark };
}
/** Says what has been done, and points at it. `m` is what came out before. */
// TRLC-LINKS: REQ-SND-954
export function announce(says: string, mark: string | null, than?: Than): void {
  const at = mark && namedIn(mark);
  const c: Chosen | null = at ? { t: "part", at: { from: at.from, to: at.to } } : null;
  if (mark) chosen.value = c;
  const t = { says, mark, step: canUndo.value, before: beforeOf(mark, than) };
  all.value = [...all.value.slice(-KEPT), t];
}

const PLAIN = 4; // dB, which everybody hears
const FULL = 0.95; // more than this would be cut off
interface Tipped {
  says: string;
  /** What the loudness has to be multiplied by. */
  by: number;
}
/** What is said when a change made the sound plainly louder or quieter, if the old loudness can be had again. */
// TRLC-LINKS: REQ-SND-958
export function tippedBy(was: Measured, now: Measured, why: Why): Tipped | null {
  const more = now.loud - was.loud;
  if (Math.abs(more) < PLAIN) return null;
  const by = Math.min(10 ** (-more / 20), FULL / 10 ** (now.peak / 20));
  if (more < 0 && by < 1) return null;
  return {
    says:
      more > 0 ? `The whole sound is louder now, ${why.louder}.` : `The whole sound is quieter now, ${why.quieter}.`,
    by,
  };
}
// TRLC-LINKS: REQ-SND-958
function tipOf(b: Before | undefined, now: Measured | undefined): Tipped | null {
  const was = b?.source === source.value ? b.m : undefined;
  if (!b || !was || !now) return null;
  return now === was ? null : tippedBy(was, now, b.why);
}
/** The whole sound got louder or quieter with the last press. */
export const tipped = computed(() => tipOf(taken.value?.before, whole.value));
const OVER = 0.1; // dB above the highest value that can come out
/** The whole sound is so loud that its tops are cut off. */
export const clips = computed((): Tipped | null => {
  const { peak = 0 } = whole.value ?? {};
  return peak > OVER ? { says: "It is too loud: its tops are cut off.", by: FULL / 10 ** (peak / 20) } : null;
});
/** Turns the whole sound down until nothing is cut off. */
// TRLC-LINKS: REQ-SND-962
export function turnDown(t: Tipped): void {
  evenOut("Turn it down", t.by, "Nothing is cut off any more");
}
/** Gives the whole sound the loudness back that it had. */
// TRLC-LINKS: REQ-SND-958
export function bringBack({ by }: Tipped): void {
  evenOut("Bring the loudness back", by, "As loud as before");
}
// TRLC-LINKS: REQ-SND-958, REQ-SND-962
function evenOut(step: string, by: number, says: string): void {
  const [p, i] = [program.value!, info.value!];
  const shown = definitionsOf(p.body).find((d) => d.name === "process");
  if (!shown) return;
  // (one key of an instrument can give one signal, of which what follows all keys makes two)
  const width = arity(rowFrom(rowOf(shown)).at(-1)!)?.outputs ?? i.nOut;
  const place = { program: p, all: definitions.value, shown, behind: null, instrument: false, knobs: [] };
  const spot = { ...place, width, out: i.nOut };
  const e = evened(spot, by);
  if (!e) return;
  const [part, before] = [taken.value?.before?.part, textOf(p, e.mark)];
  write(step, e.changes);
  const now = textOf(program.value!, e.mark);
  if (part && now !== null) pairs.push({ part, mark: e.mark, now, before });
  announce(`${says}: ${e.says}.`, null, "settled");
}
