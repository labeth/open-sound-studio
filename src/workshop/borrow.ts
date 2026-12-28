// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Where a part of the shelf can go in the open sound, and what taking it writes. Nothing is added together silently: a
// part that gives two signals stands at the end, where nothing after it wants one.
import { above, type Change, changed, nameFor } from "./edit.ts";
import { parse } from "./parse.ts";
import type { Item, Kind } from "./shelf.ts";
import { ALSO, type Group } from "./shelfwords.ts";
import { definitionsOf } from "./tree.ts";
import { behindKeys, forEach, joined, outerOf, rowOf, type Spot, type Way } from "./ways.ts";

/** Where a part goes: where the player points, at the end of the whole sound, or behind all keys together. */
export type Where = "here" | "end" | "keys";
/** An echo or a room must not stop with the key; the rest is worked out for each key where the player points. */
const AFTER_KEYS: ReadonlySet<Group> = new Set(["Echo", "Movement", "Room", "Speaker", "Whole effects"]);
export interface Goes {
  where: Where;
  spot: Spot;
}
/** The end of the whole sound; `outs`: how many signals it gives. */
// TRLC-LINKS: REQ-SND-982
export function endOf(s: Spot, outs: number): Spot | null {
  const process = definitionsOf(s.program.body).find((d) => d.name === "process");
  return process ? { ...s, shown: process, behind: rowOf(process), width: outs } : null;
}
/** A part that makes two signals of one takes only one. */
const fitsAt = (k: Kind, { width }: Spot) => width === 1 || k.nIn === k.nOut;
/** Null when it fits nowhere: two signals come, and the part takes one of them and gives two. `s`: where the player
 * points; `end`: the end of the whole sound. */
// TRLC-LINKS: REQ-SND-982
export function goesAt(k: Kind, group: Group, { s, end }: { s: Spot; end: Spot | null }): Goes | null {
  const ringsOn = s.instrument && AFTER_KEYS.has(group);
  if (k.nOut === 1 && !ringsOn) return { where: "here", spot: s };
  if (!end || !fitsAt(k, end)) return null;
  return { where: s.instrument ? "keys" : "end", spot: end };
}
/** The way that puts a part into the sound; `text`: its file on the shelf. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-982
export function borrowed(k: Kind, text: string, { where, spot }: Goes): Way {
  const name = nameFor(k.title, spot.all);
  const { at } = definitionsOf(parse(text).body)[0];
  const lines = changed(text, [{ ...at, insert: name }]).trim();
  const outer = above(spot.program.text, outerOf(spot));
  const piece = k.nIn === 1 && k.nOut === 1 ? forEach(spot.width, name) : name;
  const op = k.nIn > spot.width ? "<:" : ":";
  const joins: Change[] = where === "keys" ? behindKeys(spot, piece, op) : joined(spot, piece, op);
  return {
    ...{ id: k.id, name: k.title, says: k.says, shows: lines, mark: name },
    changes: [{ from: outer, to: outer, insert: `${lines}\n\n` }, ...joins],
    done: `“${k.title}” from “${k.from}” is a new part`,
  };
}
/** Whether its loudness can be set: a part of the player's own is as loud as he has made it. */
export const hasLoudness = (text: string) => LOUDNESS.test(text);
const LOUDNESS = /^( *part_loudness = 1 \* )([\d.e-]+);/m;
/** The same part, so many decibels louder: a part that bends the wave is as loud as its sound only by trial. */
// TRLC-LINKS: REQ-SND-982
function louder(text: string, db: number): string {
  return text.replace(LOUDNESS, (_, before, v) => `${before}${Number((Number(v) * 10 ** (db / 20)).toPrecision(2))};`);
}
const NEAR = 0.7; // dB: nobody hears so little
const SILENT = -100; // dB
const TRIES = 3;
/** Tries the part until the sound is as loud with it as it was: what bends the wave makes it louder or not by how strong
 * the sound is that comes in. */
// TRLC-LINKS: REQ-SND-982
export async function asLoud<T extends { m: { loud: number } }>(
  text: string,
  was: number | undefined,
  play: (text: string) => Promise<T>,
): Promise<T> {
  let now = text;
  for (let n = 1; ; n++) {
    const got = await play(now);
    const by = was !== undefined && was > SILENT && got.m.loud > SILENT ? was - got.m.loud : 0;
    if (Math.abs(by) < NEAR || n === TRIES) return got;
    now = louder(now, by);
  }
}
const plain = (s: string) => s.toLowerCase();
/** What the ear may say for a word that a sound has been given. */
const ALIKE: Record<string, string> = { old: "vintage", bright: "treble", quack: "wah", dirty: "rough" };
/** The boxes in which each word that was typed is found, those with the words in their name first. Of a box that is
 * found only by some of its kinds, only these are there. */
// TRLC-LINKS: REQ-SND-981
export function found(all: Item[], typed: string): Item[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  const has = (...t: string[]) => {
    const text = plain(t.join(" "));
    return words.every((w) => text.includes(w) || (!!ALIKE[w] && text.includes(ALIKE[w])));
  };
  const named = all.filter((b) => has(b.name));
  const others = all.flatMap((b): Item[] => {
    if (named.includes(b)) return [];
    const own = [b.name, b.says, b.group, ALSO[b.group]];
    if (has(...own)) return [b];
    const kinds = b.kinds.filter((k) => has(...own, k.title, k.from, ...k.tags));
    return kinds.length ? [{ ...b, kinds }] : [];
  });
  return [...named, ...others];
}
