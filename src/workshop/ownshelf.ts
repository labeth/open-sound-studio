// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The player's own parts on the shelf: which are in sight, and why one cannot go into the open sound at this place.
import { computed } from "@preact/signals";
import { clashes } from "../lib/partfile.ts";
import { doc, info } from "../state/doc.ts";
import { ownParts } from "../state/ownparts.ts";
import { endOf, type Goes, goesAt } from "./borrow.ts";
import type { OwnPart } from "./ownpart.ts";
import type { Item, Kind } from "./shelf.ts";
import { group, type Offer, typed, YOURS } from "./shelfstate.ts";
import { borrowing, spotNow } from "./trial.ts";
import type { Spot } from "./ways.ts";

export interface OwnShown {
  p: OwnPart;
  box: Item;
  /** Null when it cannot go there. */
  o: Offer | null;
  why: string;
}
/** It listens to the key, where there is none. */
// TRLC-LINKS: REQ-SND-982
export function isDeaf({ keys }: Pick<OwnPart, "keys">, { where }: Goes, { all }: Pick<Spot, "all">): boolean {
  const comes = (g: string) => where === "here" && all.some((d) => d.name === g);
  return !keys.every(comes);
}
/** Why it cannot go there; empty when it can. */
// TRLC-LINKS: REQ-SND-982, REQ-SND-992
function whyNot(p: OwnPart, goes: Goes | null, s: Spot): string {
  if (!goes) return "It does not fit at this place.";
  if (isDeaf(p, goes, s)) return "It listens to the key, and there is no key at this place.";
  const [other] = clashes(p.files, doc.value!.source);
  return other ? `It brings the file ${other}, and this sound has another one of that name.` : "";
}
// TRLC-LINKS: REQ-SND-982, REQ-SND-992
function ownShown(p: OwnPart, s: Spot, outs: number): OwnShown {
  const from = p.stranger ? p.author || "somebody" : "your own parts";
  const k: Kind = { ...p, from, tags: [], bright: 0 };
  const box: Item = { group: "Whole effects", name: p.title, says: p.says, kinds: [k] };
  // (it goes where the player points, whatever it does; what takes no sound in fits nowhere)
  const goes = p.nIn ? goesAt(k, "Tone", { s, end: endOf(s, outs) }) : null;
  const why = whyNot(p, goes, s);
  return { p, box, o: goes && !why ? { k, goes, own: p } : null, why };
}
/** Those that are asked for: all of them, or those with the word that was typed. */
const asked = computed((): OwnPart[] => {
  if (group.value === YOURS) return ownParts.value;
  const word = typed.value.trim().toLowerCase();
  return word ? ownParts.value.filter((p) => `${p.title} ${p.says}`.toLowerCase().includes(word)) : [];
});
export const ownNow = computed((): OwnShown[] => {
  const [s, i] = [spotNow(), info.value];
  return s && i && borrowing.value ? asked.value.map((p) => ownShown(p, s, i.nOut)) : [];
});
