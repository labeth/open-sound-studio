// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The shelf as the player has it before him: what is looked for, which kind of each thing is out, and what is heard.
import { computed, effect, signal, untracked } from "@preact/signals";
import { CompileError } from "../lib/faust.ts";
import { fail } from "../state/app.ts";
import { doc, info } from "../state/doc.ts";
import { docBuilt } from "../state/docbuild.ts";
import { shelfFile } from "../state/library.ts";
import { loadPartSizes, sizeOf } from "../state/partsizes.ts";
import { partsOf, tipsOver, tooBig } from "./bigness.ts";
import { asLoud, borrowed, endOf, found, type Goes, goesAt, hasLoudness } from "./borrow.ts";
import { shelfCost } from "./costs.ts";
import { withOrigin } from "./keeping.ts";
import type { Measured } from "./measure.ts";
import type { OwnPart } from "./ownpart.ts";
import type { Item, Kind } from "./shelf.ts";
import type { Group } from "./shelfwords.ts";
import { chosen, program } from "./state.ts";
import { borrowing, choose, hearCompiled, placeOnShelf, spotNow, take, trying } from "./trial.ts";
import type { Way } from "./ways.ts";
import { type Weighed, weigh } from "./weigh.ts";
import { whole } from "./wires.ts";

/** All that is on the shelf; null before it is loaded. */
export const items = signal<Item[] | null>(null);
export const typed = signal("");
export const YOURS = "Yours";
export const group = signal<Group | typeof YOURS | null>(null);
/** How many boxes are in sight; the rest folds. */
const FEW = 4;
export const more = signal(false);
/** Which kind of a thing is out, by the name of its box; at first the one in the middle. */
const out = signal<Record<string, string>>({});
/** A kind that fits, with the place that it goes to. */
export interface Offer {
  k: Kind;
  goes: Goes;
  /** It is one of the player's own. */
  own?: OwnPart;
}
export interface Shown {
  box: Item;
  offers: Offer[];
  /** Which of them is out. */
  nth: number;
}
const keyOf = (b: Item) => `${b.group} ${b.name}`;
const fitting = computed((): Shown[] => {
  const [s, i] = [spotNow(), info.value];
  if (!s || !i || !borrowing.value) return [];
  const end = endOf(s, i.nOut);
  const asked = typed.value.trim() ? found(items.value ?? [], typed.value) : (items.value ?? []);
  return asked.flatMap((box) => {
    if (group.value && box.group !== group.value) return [];
    const offers = box.kinds.flatMap((k): Offer[] => {
      const goes = goesAt(k, box.group, { s, end });
      return goes ? [{ k, goes }] : [];
    });
    const last = offers.findIndex((o) => o.k.id === out.value[keyOf(box)]);
    const nth = last < 0 ? Math.floor((offers.length - 1) / 2) : last;
    return offers.length ? [{ box, offers, nth }] : [];
  });
});
/** Nothing is shown before a group is pressed or a word is typed. */
export const asked = computed(() => !!group.value || !!typed.value.trim());
export const boxesNow = computed(() => (asked.value ? fitting.value.slice(0, more.value ? undefined : FEW) : []));
export const folded = computed(() => (asked.value ? fitting.value.length - boxesNow.value.length : 0));
export const waiting = computed(() => borrowing.value && !items.value);

// TRLC-LINKS: REQ-SND-981
export function openShelf(): void {
  choose(null);
  borrowing.value = true;
  loadShelf().catch((e) => {
    borrowing.value = false;
    fail(e, "The shelf could not be loaded.");
  });
}
// TRLC-LINKS: REQ-SND-981, REQ-SND-989
async function loadShelf(): Promise<void> {
  if (items.value) return;
  const [text] = await Promise.all([shelfFile("shelf.json"), loadPartSizes()]);
  items.value = JSON.parse(text) as Item[];
}
/** The parts of the open sound that the studio knows, with what they cost. */
const partsNow = computed(() => {
  const [p, i] = [program.value, info.value];
  return p && i ? partsOf(p, i.voices, { items: items.value ?? [], sizeOf }) : [];
});
/** The open sound gets too big for the unit. */
export const tooBigNow = computed(() => (docBuilt.value ? null : tooBig(partsNow.value)));
/** It has a part that nobody has measured, so that nobody knows whether it is too big; a build tells it. */
export const uncounted = computed(() => !docBuilt.value && partsNow.value.some((p) => !p.size));
/** A sound with borrowed parts needs the shelf for what they cost. */
effect(() => {
  if (!program.value?.text.includes("// From “")) return;
  // (without it nothing is known of their cost, and nothing is said)
  untracked(() => void loadShelf().catch(() => {}));
});
/** What a kind costs, and whether the open sound has room for it. */
// TRLC-LINKS: REQ-SND-989, REQ-SND-993
export function costOf({ k, goes }: Offer): string {
  const voices = goes.where === "here" ? Math.max(1, info.value?.voices ?? 1) * goes.spot.width : 1;
  const over = tipsOver(partsNow.value, { size: sizeOf(k.id), voices });
  return `${shelfCost(k.id)}${over ? " With it, this sound gets too big for the unit." : ""}`;
}
// TRLC-LINKS: REQ-SND-981
export function lookIn(g: Group | typeof YOURS | null): void {
  group.value = g;
  typed.value = "";
  more.value = false;
}
/** A word is looked for on the whole shelf. */
// TRLC-LINKS: REQ-SND-981
export function lookFor(word: string): void {
  typed.value = word;
  group.value = null;
  more.value = false;
}
/** Another sound begins with the shelf as it lies. */
effect(() => {
  void doc.value?.id;
  untracked(() => lookIn(null));
});
const texts = new Map<string, string>();
// TRLC-LINKS: REQ-SND-980
async function textOf({ k, own }: Offer): Promise<string> {
  if (own) return withOrigin(own);
  const text = texts.get(k.id) ?? (await shelfFile(`shelf/${k.id}.dsp`));
  texts.set(k.id, text);
  return text;
}
/** The part that the player has in hand, and what comes out of the sound with it. */
export interface Hand {
  o: Offer;
  box: Item;
  m?: Measured;
}
export const hand = signal<Hand | null>(null);
let turn = 0;
/** The part in the sound, as loud as the sound was. */
// TRLC-LINKS: REQ-SND-982, REQ-SND-992
async function balanced(o: Offer): Promise<Weighed & { way: Way }> {
  const play = async (text: string) => {
    const way = { ...borrowed(o.k, text, o.goes), files: o.own?.files };
    return { way, ...(await weigh(way.changes, way.files)) };
  };
  const text = await textOf(o);
  return hasLoudness(text) ? asLoud(text, whole.value?.loud, play) : play(text);
}
// TRLC-LINKS: REQ-SND-954, REQ-SND-982
export async function hearOffer(o: Offer, box: Item): Promise<void> {
  const now = ++turn;
  trying.value = o.k.id;
  hand.value = { o, box };
  placeOnShelf.value = o.goes.where === "here" ? null : o.goes.spot;
  try {
    const { way, m, c } = await balanced(o);
    if (now !== turn) return;
    hand.value = { o, box, m };
    hearCompiled(way, c);
  } catch (e) {
    if (now === turn) failed(e);
  } finally {
    if (now === turn) trying.value = null;
  }
}
// TRLC-LINKS: REQ-SND-954
function failed(e: unknown): void {
  if (!(e instanceof CompileError) || e.diagnostics.length) fail(e, "This part does not work here.");
}
// TRLC-LINKS: REQ-SND-980, REQ-SND-982
export async function takeOffer(o: Offer): Promise<void> {
  const now = ++turn;
  try {
    const { way } = await balanced(o);
    if (now !== turn) return;
    take(way);
    borrowing.value = false;
  } catch (e) {
    if (now === turn) failed(e);
  }
}
/** Another place, another sound or a closed shelf ends what is on its way. */
effect(() => {
  void [borrowing.value, program.value, chosen.value];
  untracked(() => {
    turn++;
    hand.value = null;
  });
});
/** Another kind of the same thing; `playing`: one of them is heard, so the next one is, too. */
// TRLC-LINKS: REQ-SND-981
export function turnTo({ box, offers }: Shown, nth: number, playing: boolean): void {
  out.value = { ...out.value, [keyOf(box)]: offers[nth].k.id };
  if (playing) void hearOffer(offers[nth], box);
}
