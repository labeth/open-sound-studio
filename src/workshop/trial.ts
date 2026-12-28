// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// A way that is heard before it is taken, and what taking it writes.
import { effect, signal, untracked } from "@preact/signals";
import { type Compiled, CompileError, compileFaust } from "../lib/faust.ts";
import type { ModuleInfo } from "../lib/faustui.ts";
import { fail } from "../state/app.ts";
import { doc, info, setValue, type Values, values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import { hearAll, hearInstead } from "./ear.ts";
import type { Change } from "./edit.ts";
import { type Box, givesAt } from "./figure.ts";
import { carriedText } from "./says.ts";
import type { Scene } from "./scene.ts";
import { chosen, definitions, isIn, isWhole, program, shown, sourceWith, write } from "./state.ts";
import { announce } from "./taken.ts";
import { definitionsOf, type Place, samePlace } from "./tree.ts";
import { evenedOut, SHAPES, type Shape, shaped, throughQuietly } from "./twoways.ts";
import { landing, type Spot, type Way, type Wish } from "./ways.ts";
import { weigh } from "./weigh.ts";
import { arity, carried, scene, whole, wireId } from "./wires.ts";

/** The word that the player has pressed. */
export const wish = signal<Wish | null>(null);
/** The shelf is open, and not the words. */
export const borrowing = signal(false);
/** Where the part goes that was heard last, when that is not where the player points. */
export const placeOnShelf = signal<Spot | null>(null);
/** The way that is made ready to be heard. */
export const trying = signal<string | null>(null);

/** The box of a part, or that of the group that holds it. */
// TRLC-LINKS: REQ-SND-966
export function boxAt(s: Scene, at: Place): Box | undefined {
  return s.f.boxes.find((x) => samePlace(x, at)) ?? s.f.boxes.find((x) => x.holds && isIn(at, x));
}
/** What a group gives out comes from the last of its parts. */
// TRLC-LINKS: REQ-SND-953
function givenAt(s: Scene, at: Place): Place {
  const b = s.f.boxes.find((x) => samePlace(x, at));
  return b ? givesAt(b) : at;
}
/** Where a change goes: to the wire that is chosen, behind the part that is chosen, or to the end of the sound. */
// TRLC-LINKS: REQ-SND-953
function placeNow(): { behind: Place | null } | null {
  const [c, s] = [chosen.value, scene.value];
  if (!s) return null;
  // (a part that an undo has taken away is chosen no more)
  if (c?.t === "part" && boxAt(s, c.at)) return { behind: givenAt(s, c.at) };
  if (c?.t === "in") return { behind: null };
  const wires = [...s.f.wires, ...s.outs];
  const w = c?.t === "wire" ? wires.find((x) => wireId(x.source, x.signal) === c.id) : s.outs[0];
  return w ? { behind: w.source } : null;
}
// TRLC-LINKS: REQ-SND-955
function unitOf(i: ModuleInfo, p: number): string {
  return i.ui.pages.flatMap((g) => g.items).find((x) => x.p === p)?.unit ?? "";
}
// TRLC-LINKS: REQ-SND-953
export function spotNow(): Spot | null {
  const [p, d, i] = [program.value, shown.value, info.value];
  if (!p || !d) return null;
  const at = i && placeNow();
  if (!at) return null;
  const now = valuesOf(i, values.value);
  return {
    ...{ program: p, all: definitions.value, shown: d, behind: at.behind, instrument: i.nIn === 0 },
    out: i.nOut,
    width: at.behind ? (arity(at.behind)?.outputs ?? 1) : Math.max(1, scene.value!.f.ins.length),
    knobs: i.params.map(({ label, min, max }, n) => ({ label, min, max, v: now[n], unit: unitOf(i, n) })),
  };
}
/** Whether a part gives out a number and no sound: nothing for the ear can be put there. */
// TRLC-LINKS: REQ-SND-953
export function givesNumber({ behind }: Spot): boolean {
  return !!behind && carriedText(carried.value.get(wireId(behind, 0))).still;
}
/** Where the wish that is pressed puts its parts; without one, where the player points. */
// TRLC-LINKS: REQ-SND-953
export function goesTo(): Spot | null {
  const spot = spotNow();
  if (spot && borrowing.value) return placeOnShelf.value ?? spot;
  return spot && wish.value ? landsAt(wish.value, spot) : spot;
}
// TRLC-LINKS: REQ-SND-953
function landsAt(w: Wish, spot: Spot): Spot | null {
  const at = landing(w, spot);
  if (at !== "keys") return at;
  const last = scene.value?.outs[0];
  return isWhole.value && last ? { ...spot, behind: last.source } : null;
}
/** The part that is chosen, when one signal goes in and one comes out. */
// TRLC-LINKS: REQ-SND-985
function plainPart(): Place | null {
  const c = chosen.value;
  if (c?.t !== "part") return null;
  const { inputs, outputs } = arity(c.at) ?? {};
  return inputs === 1 && outputs === 1 ? c.at : null;
}
/** Other shapes that can be put around the part that is chosen. */
// TRLC-LINKS: REQ-SND-985
export function shapesNow(): Way[] {
  const [at, p, outer] = [plainPart(), program.value, shown.value];
  if (!at || !p || !outer) return [];
  const own = definitionsOf(p.body).find((d) => d.from <= outer.from && outer.to <= d.to);
  if (!own) return [];
  const all = definitions.value;
  return (Object.keys(SHAPES) as Shape[]).flatMap((k) => shaped(k, { program: p, all, outer: own, at }) ?? []);
}
/** A shape as it is heard and taken: what goes around has to die away also when the part makes much of a quiet sound. */
// TRLC-LINKS: REQ-SND-986
export async function readied(w: Way): Promise<Way> {
  const [at, p] = [plainPart(), program.value];
  const goesRound = w.id === "around" && info.value?.nIn !== 0;
  if (!goesRound || !at || !p) return w;
  try {
    const [alone, through] = throughQuietly({ program: p, at });
    const [a, b] = [await weigh(alone), await weigh(through)];
    return evenedOut(w, 10 ** ((b.m.loud - a.m.loud) / 20));
  } catch (e) {
    // (a part that names something inside another one is not heard alone)
    if (e instanceof CompileError) return w;
    throw e;
  }
}
let turn = 0;
/** What can be heard in place of the open sound, and by which name it is told apart. */
interface Trial {
  id: string;
  says: string;
  changes: Change[];
  turns?: Values;
}
/** Plays the sound with a change in it; the open sound stays as it is. */
// TRLC-LINKS: REQ-SND-954
async function tryOut({ id, says, changes, turns }: Trial): Promise<void> {
  const now = ++turn;
  trying.value = id;
  try {
    const { spec, info: i } = await compileFaust(sourceWith(changes), "workshop:trial");
    if (now !== turn) return;
    hearInstead({ t: "way", id, says }, spec, valuesOf(i, { ...values.value, ...turns }));
  } finally {
    if (now === turn) trying.value = null;
  }
}
// TRLC-LINKS: REQ-SND-954
export function hearTrial(t: Trial): void {
  tryOut(t).catch((e) => {
    // (nothing is said when another trial has taken its place)
    if (!(e instanceof CompileError) || e.diagnostics.length) fail(e, "This change does not work here.");
  });
}
/** Plays a way that is compiled already. */
// TRLC-LINKS: REQ-SND-954
export function hearCompiled({ id, name, turns }: Way, { spec, info: i }: Compiled): void {
  turn++;
  hearInstead({ t: "way", id: id ?? name, says: `a trial: ${name}` }, spec, valuesOf(i, { ...values.value, ...turns }));
}
// TRLC-LINKS: REQ-SND-954
export function hear({ id, name, changes, turns }: Way): void {
  hearTrial({ id: id ?? name, says: `a trial: ${name}`, changes, turns });
}
/** Ends what is tried, or on its way to be. */
// TRLC-LINKS: REQ-SND-954
export function endTrial(): void {
  turn++;
  trying.value = null;
  hearAll();
}
const BY_THAT = { louder: "because of this change", quieter: "because of this change" };
// TRLC-LINKS: REQ-SND-953
export function take(w: Way): void {
  endTrial();
  const params = info.value!.params;
  const [m, loudness] = [whole.value, wish.value?.loudness];
  for (const [label, v] of Object.entries(w.turns ?? {}))
    setValue(
      params.findIndex((p) => p.label === label),
      v,
    );
  if (w.changes.length) write(w.name, w.changes, { files: w.files });
  announce(`Taken: ${w.done}.`, w.mark, loudness ? undefined : { m, why: BY_THAT });
}
// TRLC-LINKS: REQ-SND-954
export function choose(w: Wish | null): void {
  endTrial();
  borrowing.value = false;
  wish.value = w;
}
/** Another place or another sound begins with the words again. */
effect(() => {
  void [chosen.value, doc.value?.id];
  untracked(() => {
    wish.value = null;
    placeOnShelf.value = null;
  });
});
