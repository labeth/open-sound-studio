// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What each wire of the shown picture carries: the program is compiled once more with a probe on every wire, and
// the phrase that is heard is played through it.

import { computed, effect, signal, untracked } from "@preact/signals";
import type { ModuleSpec } from "../audio/dsp.ts";
import type { Meter, Program as Sound } from "../audio/instance.ts";
import type { Phrase } from "../audio/messages.ts";
import { DEFAULT_SOURCE, phrase } from "../audio/phrases.ts";
import { withFile } from "../lib/bundle.ts";
import { type Compiled, CompileError, compileFaust } from "../lib/faust.ts";
import type { SoundClass } from "../lib/ohx.ts";
import { startWorker } from "../lib/startworker.ts";
import { fail } from "../state/app.ts";
import { doc, info, values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import { source } from "../state/source.ts";
import type { ArityOf } from "./figure.ts";
import { feeding } from "./figure.ts";
import { type Measured, type MeasureJob, SOUND } from "./measure.ts";
import type { MeasureReply } from "./measure.worker.ts";
import measureWorker from "./measure.worker.ts?worker&url";
import { accepted, namesOf, type Reading, readings, type Spot, spots, withProbes } from "./probe.ts";
import { endsWithKey, type Scene, sceneOf } from "./scene.ts";
import {
  definitions,
  drawnNow,
  isIn,
  narrow,
  opened,
  picturing,
  program,
  room,
  shown,
  spread,
  trail,
} from "./state.ts";
import type { Definition, Place, Program } from "./tree.ts";

/** One signal of one wire. */
interface Named extends Reading {
  /** The name of its wire. */
  name: string;
  /** The same with the number of the signal: the key to what it carries. */
  id: string;
}
interface Pierced {
  c: Compiled;
  main: Named[];
  effect: Named[];
}
export const pierced = signal<Pierced | null>(null);
export const carried = signal<Map<string, Measured>>(new Map());
/** A new picture or a new text is on its way to its waves. */
const atWork = signal(false);
/** What comes out of the whole sound. */
export const whole = computed(() => carried.value.get(SOUND));
/** Parts that no probe can be put on, as they are written: Faust needs their value before the sound runs. They
 * are remembered, so that the next change does not search for them again. */
const never = new Set<string>();
let turn = 0;
// TRLC-LINKS: REQ-SND-967
async function compiles(t: string, at: Spot[]): Promise<Compiled | null> {
  try {
    return await compileFaust(withFile(doc.value!.source, "", withProbes(t, at)), "workshop:probes");
  } catch (e) {
    if (e instanceof CompileError) return null;
    throw e;
  }
}
const refusal = (p: Program, x: Spot) => `${x.owner} ${x.entry} ${p.text.slice(x.from, x.to)}`;
/** Finds the probes that Faust takes, and keeps in mind which it does not. */
// TRLC-LINKS: REQ-SND-967
async function search(p: Program, likely: Spot[], old: () => boolean): Promise<Spot[]> {
  const at = await accepted(likely, async (some) => old() || (await compiles(p.text, some)) !== null);
  const refused = old() ? [] : likely.filter((x) => !at.includes(x));
  for (const x of refused) never.add(refusal(p, x));
  return at;
}
/** The program with every probe that Faust takes; null when the text does not compile. */
// TRLC-LINKS: REQ-SND-967
async function withAll(p: Program, all: Spot[], old: () => boolean): Promise<{ c: Compiled; at: Spot[] } | null> {
  const likely = all.filter((x) => !never.has(refusal(p, x)));
  const first = await compiles(p.text, likely);
  if (first) return { c: first, at: likely };
  if (old() || !(await compiles(p.text, []))) return null;
  const at = await search(p, likely, old);
  const c = old() ? null : await compiles(p.text, at);
  return c && { c, at };
}
/** Only what is shown has probes: the fewer there are, the sooner the wires carry something. */
// TRLC-LINKS: REQ-SND-967
async function pierce(p: Program, rows: Place[]): Promise<void> {
  const now = ++turn;
  atWork.value = true;
  const names = namesOf(p.text, spots(p));
  const mine = [...names.keys()].filter((x) => rows.some((d) => isIn(x, d)));
  const done = await withAll(p, mine, () => now !== turn);
  if (now !== turn) return;
  // the picture of a text that does not compile keeps what it had
  if (!done) {
    atWork.value = false;
    return;
  }
  const byId = new Map(done.at.map((x) => [x.id, names.get(x)!]));
  const named = (m?: Meter[]) =>
    readings(m ?? []).map((x): Named => ({ ...x, name: byId.get(x.spot)!, id: `${x.signal} ${byId.get(x.spot)!}` }));
  const { main, effect: behind } = done.c.spec;
  pierced.value = { c: done.c, main: named(main.meters), effect: named(behind?.meters) };
}
// TRLC-LINKS: REQ-SND-967
function givenUp(e: unknown): void {
  atWork.value = false;
  fail(e);
}
effect(() => {
  const [p, rows] = [program.value, drawnNow.value];
  if (p && rows.length && picturing.value) untracked(() => pierce(p, rows).catch(givenUp));
});

// --- the picture, whose ends the compiler counts ---
/** The names of the wires in the text as it stands now, also while the compiler is at work on it. */
const names = computed(() => {
  const p = program.value;
  return p ? [...namesOf(p.text, spots(p))] : [];
});
const key = ({ from, to }: Place) => `${from} ${to}`;
const byPlace = computed(() => new Map(names.value.filter(([s]) => !s.entry).map(([s, name]) => [key(s), name])));
const byName = computed(() => {
  const x = pierced.value;
  return new Map([...(x?.main ?? []), ...(x?.effect ?? [])].map((r) => [r.name, r]));
});
export const arity: ArityOf = (x) => byName.value.get(byPlace.value.get(key(x)) ?? "");
// TRLC-LINKS: REQ-SND-966
function sceneFor(rows: Definition[], close = false): Scene | null {
  const p = program.value;
  if (!p || !rows.length) return null;
  return sceneOf({
    rows,
    text: p.text,
    definitions: definitions.value,
    arity,
    ...{ standing: narrow.value, close },
    spread: spread.value,
    instrument: !!info.value?.voices,
  });
}
const SMALL = 0.9; // of its size: the words get hard to read
export const scene = computed(() => {
  const s = sceneFor(drawnNow.value);
  return s && !narrow.value && s.w * SMALL > room.value ? sceneFor(drawnNow.value, true) : s;
});
/** The names of the wires that stand in the definitions that are shown. */
const here = computed(() => names.value.filter(([s]) => drawnNow.value.some((d) => isIn(s, d))));
/** The name of what a part gives out, or of what goes into the definition that is shown. */
// TRLC-LINKS: REQ-SND-967
export function wireId(source: Place | null, signalNo: number): string {
  const from = source ?? shown.value?.before;
  const into = () => here.value.find(([s]) => s.entry && s.owner === shown.value?.name)?.[1];
  return `${signalNo} ${from ? byPlace.value.get(key(from)) : into()}`;
}

/** Not one wire of the picture carries something yet. */
export const awaited = computed(
  () => atWork.value && !scene.value?.f.wires.some((w) => carried.value.has(wireId(w.source, w.signal))),
);

// --- what no key ends ---
/** Whether what goes into the definition that is open has an end: the player opened it from the row before. */
// TRLC-LINKS: REQ-SND-967
function entersWithEnd(level: number): boolean {
  if (level === 0) return false;
  const before = sceneFor([opened.value[level - 1]]);
  const b = before?.f.boxes.find((x) => x.opens === trail.value[level]);
  if (!before || !b) return true;
  return feeding(before.f, b).some((w) =>
    endsWithKey(w, { f: before.f, all: definitions.value, before: entersWithEnd(level - 1) }),
  );
}
/** The wires of an instrument that sound on after the key: they are heard only while it is down. */
// TRLC-LINKS: REQ-SND-967
function endless(): Set<string> {
  const s = scene.value;
  if (!s) return new Set();
  const before = entersWithEnd(opened.value.length - 1);
  const all = [...s.f.wires, ...s.outs].filter((w) => !endsWithKey(w, { f: s.f, all: definitions.value, before }));
  return new Set(all.map((w) => wireId(w.source, w.signal)));
}

// --- measuring ---
/** Of these only the ones that are shown: what is not seen is not kept. */
// TRLC-LINKS: REQ-SND-967
function seen(list: Named[]): Map<string, number> {
  const mine = new Set(here.peek().map(([, name]) => name));
  return new Map(list.filter((r) => mine.has(r.name)).map((r) => [r.id, r.index]));
}
/** The meters that are read, those of them that sound only with the key, and the gain when they alone are heard. */
interface Put {
  taps: Map<string, number>;
  on: Set<string>;
  alone?: number;
}
// TRLC-LINKS: REQ-SND-967
function piercedWith(p: Sound, { taps, on, alone }: Put): Sound {
  return { ...p, probes: { index: [...taps.values()], keyed: [...taps.keys()].map((id) => on.has(id)), alone } };
}
/** The phrase that is played; for the player's own hands and files, and for a source that does not suit the
 * sound (keys for a guitar sound), the one that shows the sound best. */
// TRLC-LINKS: REQ-SND-967
export function phraseNow(cls: SoundClass): Phrase {
  const [now, best] = [phrase(source.value), phrase(DEFAULT_SOURCE[cls])!];
  return now?.t === best.t ? now : best;
}
let worker: Worker | null = null;
let last = 0;
// TRLC-LINKS: REQ-SND-967
function measure({ c, main, effect: behind }: Pierced): void {
  const { spec, info } = c;
  const [a, b] = [seen(main), seen(behind)];
  const on = info.voices ? endless() : new Set<string>();
  const job: MeasureJob = {
    id: ++last,
    spec: {
      ...spec,
      main: piercedWith(spec.main, { taps: a, on }),
      effect: spec.effect && piercedWith(spec.effect, { taps: b, on: new Set() }),
    },
    values: valuesOf(info, values.value),
    taps: { main: [...a.keys()], effect: [...b.keys()] },
    phrase: phraseNow(info.cls),
  };
  worker ??= listener();
  worker.postMessage(job);
}
// TRLC-LINKS: REQ-SND-967
function listener(): Worker {
  const w = startWorker(measureWorker);
  w.onmessage = ({ data }: MessageEvent<MeasureReply>) => {
    if (data.id !== last) return;
    atWork.value = false;
    // the wires of the definition that was open before stay known, for the player may be back there already
    if (data.ok) carried.value = new Map([...carried.value, ...data.wires.map((m): [string, Measured] => [m.id, m])]);
    else fail(new Error(data.text));
  };
  return w;
}
const PAUSE = 100;
let timer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const x = pierced.value;
  void [values.value, source.value];
  clearTimeout(timer);
  if (x && drawnNow.peek().length) timer = setTimeout(() => measure(x), PAUSE);
});
/** Another sound has other wires, even if they are written the same. */
let whose = "";
effect(() => {
  const { id } = doc.value ?? { id: "" };
  if (id === whose) return;
  whose = id;
  pierced.value = null;
  carried.value = new Map();
});

const LEAST = -66; // dB: less is silence
const MOST = 30; // dB that a quiet wire is raised at most
/** Of a wire, how much louder it is made: as loud as the whole sound, and never louder. */
// TRLC-LINKS: REQ-SND-967
function gainOf(id: string): number {
  const [m, all] = [carried.value.get(id), whole.value];
  if (!m || !all || m.loud < LEAST) return 1;
  return 10 ** (Math.min(MOST, all.loud - m.loud) / 20);
}
/** The program again, of which only this wire is heard; null when there is no such wire. */
// TRLC-LINKS: REQ-SND-967
export function soundOf(id: string): ModuleSpec | null {
  const x = pierced.value;
  if (!x) return null;
  const { spec, info } = x.c;
  // of a part that is used several times the last is heard, which is also the one that is shown
  const of = (l: Named[]) => l.findLast((r) => r.id === id)?.index;
  const [a, b] = [of(x.main), of(x.effect)];
  const only = (p: Sound, at: number, on: Set<string>) =>
    piercedWith(p, { taps: new Map([[id, at]]), on, alone: gainOf(id) });
  if (a !== undefined) return { ...spec, main: only(spec.main, a, info.voices ? endless() : new Set()), effect: null };
  return b !== undefined && spec.effect ? { ...spec, effect: only(spec.effect, b, new Set()) } : null;
}
