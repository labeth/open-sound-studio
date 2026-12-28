// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What a key gives to an instrument, and which parts of a program take it.
import { labelOf } from "./figure.ts";
import { bare, type Definition, everyPart, type Tree } from "./tree.ts";

/** What the unit fills in for every key, by the label of its control. */
export type KeyGift = "freq" | "gate" | "gain" | "bend";
export const KEY_WORDS: Record<KeyGift, { name: string; says: string }> = {
  freq: { name: "pitch", says: "How high the key is: how many times a second the tone goes up and down." },
  gate: { name: "on / off", says: "1 while the key is down, 0 when it is released." },
  gain: { name: "strength", says: "How hard the key is hit, from 0 to 1." },
  bend: { name: "pitch wheel", says: "How far the wheel beside the keys is turned." },
};
export const GIFTS = Object.keys(KEY_WORDS) as KeyGift[];
// TRLC-LINKS: REQ-SND-951
function giftIn(x: Tree): KeyGift | undefined {
  return x.t === "control" ? GIFTS.find((g) => g === labelOf(x.label)) : undefined;
}
/** What the library for instruments has made ready of the key, by the name that it is known by there. */
const READY: Record<string, KeyGift> = { pitch: "freq", key: "freq", gate: "gate", vdb: "gain", vtone: "gain" };
const INSTRUMENTS = "in"; // so every sound of the library calls it
// TRLC-LINKS: REQ-SND-951
function readyIn(x: Tree): KeyGift | undefined {
  return x.t === "member" && x.a.t === "name" && x.a.text === INSTRUMENTS ? READY[x.name] : undefined;
}
/** The gift that a definition only passes on: `freq = hslider("freq", …)`. */
// TRLC-LINKS: REQ-SND-951
export function giftOf(d: Definition | undefined): KeyGift | undefined {
  return d && giftIn(bare(d.body));
}
/** What a part takes from the key, itself or through the definitions that it names. */
// TRLC-LINKS: REQ-SND-951
export function takesOfKey(x: Tree, all: Definition[]): KeyGift[] {
  const seen = new Set<Definition>();
  const found = new Set<KeyGift>();
  const see = (p: Tree): void => {
    const gift = giftIn(p) ?? readyIn(p);
    if (gift) found.add(gift);
    if (p.t === "name") all.filter((y) => y.name === p.text).forEach(follow);
  };
  const look = (t: Tree): void => everyPart(t).forEach(see);
  const follow = (d: Definition): void => {
    if (seen.has(d)) return;
    seen.add(d);
    look(d.body);
  };
  look(x);
  return GIFTS.filter((g) => found.has(g));
}
