// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The picture of what is shown: its parts and wires, with what goes in at one end and what comes out at the other.

import { titleOf } from "./comment.ts";
import {
  type ArityOf,
  type Box,
  behind,
  drawn,
  type Figure,
  feeding,
  givesAt,
  LOOKS,
  type Look,
  moved,
  movedPath,
  type Rect,
  type Wire,
} from "./figure.ts";
import { type Grouping, grouped } from "./groups.ts";
import { type KeyGift, takesOfKey } from "./keys.ts";
import { moversOf } from "./movers.ts";
import { type Definition, everyPart, samePlace, type Tree } from "./tree.ts";

/** What stands at an end of the picture. */
export type EndKind = "in" | "keys" | "out";
export interface EndCard extends Rect {
  t: EndKind;
}
/** The line from the key to a part that takes something from it. */
export interface Gift {
  d: string;
  x: number;
  y: number;
  takes: KeyGift[];
}
/** The dotted line from what moves a number to the part that has it. */
export interface MoverCard {
  d: string;
  x: number;
  y: number;
  title: string;
}
export interface Scene {
  w: number;
  h: number;
  f: Figure;
  look: Look;
  ends: EndCard[];
  gifts: Gift[];
  /** What moves a number of a part. */
  movers: MoverCard[];
  /** What leaves the picture. */
  outs: Wire[];
}
export interface View {
  /** Its rows; what is behind the keys of an instrument is a second one. */
  rows: Definition[];
  text: string;
  definitions: Definition[];
  arity: ArityOf;
  standing: boolean;
  /** There is little room for so many parts. */
  close?: boolean;
  /** Many wires out of one part are drawn one by one. */
  spread?: boolean;
  /** It is played with keys, whatever its parts take from them. */
  instrument: boolean;
}
/** The parts of the text that a box was drawn from: of a group, all that it holds. */
// TRLC-LINKS: REQ-SND-966
function treesOf(b: Box, all: Definition[]): Tree[] {
  const x = b.kind === "group" ? undefined : treeOf(b, all);
  // the two sides of a sign are boxes of their own
  return !x || x.t === "infix" ? b.given : [x];
}
/** The part of the text that a box was drawn from. */
// TRLC-LINKS: REQ-SND-966
export function treeOf(b: Box, all: Definition[]): Tree | undefined {
  return all.flatMap((d) => everyPart(d.body)).find((x) => samePlace(x, b));
}
const LARGEST = 7; // parts that are drawn one by one
const FEW = 5; // groups that are drawn in place of more parts, which fit across a screen
const SIDE = {
  lying: { along: 158, across: 132 },
  close: { along: 140, across: 132 },
  standing: { along: 80, across: 224 },
};
const RAIL = 46;
/** Each row has its share of the room; what is too much for it is drawn in groups. */
// TRLC-LINKS: REQ-SND-966
function fitting(rows: Definition[], g: Grouping): Definition[] {
  const counts = rows.map((d) => g.boxes(d.body).length);
  const all = counts.reduce((a, b) => a + b, 0);
  if (all <= LARGEST) return rows;
  return rows.map((d, i) => grouped(d, Math.max(1, Math.round((counts[i] / all) * FEW)), g));
}
// TRLC-LINKS: REQ-SND-966
function figureOf({ rows, standing, close, instrument: _, ...scope }: View): { f: Figure; look: Look } {
  const look = LOOKS[standing ? "standing" : close ? "close" : "lying"];
  const boxes = (x: Tree) => drawn({ ...rows[0], body: x }, { ...scope, look }).boxes.map((b) => b.title);
  const [first, ...others] = fitting(rows, { ...scope, boxes }).map((d) => drawn(d, { ...scope, look }));
  return { look, f: others.reduce((a, b) => behind(a, b, look.gap), first) };
}
interface Taker {
  b: Box;
  takes: KeyGift[];
}
// TRLC-LINKS: REQ-SND-951
function takersOf(f: Figure, all: Definition[]): Taker[] {
  return f.boxes.flatMap((b) => {
    const takes = treesOf(b, all).flatMap((y) => takesOfKey(y, all));
    return takes.length ? [{ b, takes: [...new Set(takes)] }] : [];
  });
}
/** Where the line along the edge runs, and whether the words on a straight line have room for only one thing. */
interface Rail {
  foot: number;
  short: boolean;
}
/** Straight from the key to a part that nothing else goes into, or along the edge and up to it. */
// TRLC-LINKS: REQ-SND-951
function giftTo({ b, takes }: Taker, key: Rect, { foot, short }: Rail): Gift {
  const [right, middle] = [key.x + key.w, key.y + key.h / 2];
  const beside = middle > b.y && middle < b.y + b.h && b.x - right < 200;
  if (beside && !(short && takes.length > 1))
    return { d: `M${right},${middle} L${b.x},${middle}`, x: (right + b.x) / 2, y: middle, takes };
  const [x, out, low] = [b.x + b.w / 2, right + 18, key.y + key.h - 16];
  const d = `M${right},${low} L${out},${low} L${out},${foot} L${x},${foot} L${x},${b.y + b.h}`;
  return { d, x, y: foot, takes };
}
/** Where the figure and the cards at its two ends stand. */
interface Lie {
  card: { w: number; h: number };
  gap: number;
  left: number;
  right: number;
  height: number;
  /** Of the cards beside the figure. */
  middle: number;
}
// TRLC-LINKS: REQ-SND-951, REQ-SND-966
function lieOf(inner: Figure, look: Look, { standing, close }: View): Lie {
  const side = SIDE[standing ? "standing" : close ? "close" : "lying"];
  const card = { w: side.along, h: side.across };
  const left = card.w + look.gap;
  const height = Math.max(card.h, inner.h);
  return { card, gap: look.gap, left, right: left + inner.w + look.gap, height, middle: (height - card.h) / 2 };
}
/** Where a card stands so that the wires meet it. */
// TRLC-LINKS: REQ-SND-966
function facing(wires: number[], { card, height, middle }: Lie): number {
  if (!wires.length) return middle;
  const centre = (Math.min(...wires) + Math.max(...wires)) / 2;
  return Math.max(0, Math.min(height - card.h, centre - card.h / 2));
}
/** The wires between the figure and its ends. */
// TRLC-LINKS: REQ-SND-966
function toEnds(f: Figure, { card, gap, left, right }: Lie): { enter: Wire[]; outs: Wire[] } {
  const enter = f.ins.map((y, signal): Wire => {
    const d = `M${card.w},${y} L${left},${y}`;
    return { d, x: card.w + gap / 2, y, source: null, signal, late: false };
  });
  const at = right - gap;
  const outs = f.outs.map((o): Wire => ({ ...o, d: `M${at},${o.y} L${right},${o.y}`, x: at + gap / 2, late: false }));
  return { enter, outs };
}
const CARD = 12; // half of what is written there
const RISE = 46; // over a part of the first row
const UNDER = 30; // under the others, before the buttons of the part
/** Standing there is no room beside the parts: it stands on the lower edge of its part. */
// TRLC-LINKS: REQ-SND-984
function moverCards(f: Figure, v: View): MoverCard[] {
  const first = Math.min(...f.boxes.map((b) => b.y));
  return f.boxes.flatMap((b) => {
    const all = [...new Set(treesOf(b, v.definitions).flatMap((x) => moversOf(x, v.definitions)))];
    if (!all.length) return [];
    const [x, foot] = [b.x + b.w / 2, b.y + b.h];
    const title = all.map((d) => titleOf(d.name, { text: v.text, definitions: v.definitions })).join(", ");
    if (v.standing) return [{ d: "", x: b.x + b.w, y: b.y + b.h / 2, title }];
    // (a part nearly as high as the first one has nothing over it)
    const over = b.y < first + b.h / 2;
    const [y, end] = over ? [b.y - RISE, b.y] : [foot + UNDER, foot];
    return [{ d: `M${x},${y} L${x},${end}`, x, y, title }];
  });
}
/** The picture so much lower, with room over it. */
// TRLC-LINKS: REQ-SND-984
function lowered(s: Scene, dy: number): Scene {
  if (!dy) return s;
  const by = <T extends { y: number }>(x: T): T => ({ ...x, y: x.y + dy });
  const drawnBy = <T extends { y: number; d: string }>(x: T): T => ({ ...by(x), d: movedPath(x.d, 0, dy) });
  return {
    ...{ ...s, h: s.h + dy, f: moved(s.f, 0, dy) },
    ...{ ends: s.ends.map(by), gifts: s.gifts.map(drawnBy), movers: s.movers.map(drawnBy), outs: s.outs.map(drawnBy) },
  };
}
/** The picture with its ends. An instrument begins at the key; an effect with the sound that comes in. */
// TRLC-LINKS: REQ-SND-951, REQ-SND-966
export function sceneOf(v: View): Scene {
  const { f: inner, look } = figureOf(v);
  const lie = lieOf(inner, look, v);
  const { card, right, height, middle } = lie;
  const f = moved(inner, lie.left, (height - inner.h) / 2);
  const takers = takersOf(f, v.definitions);
  const sounds = f.ins.length > 0;
  const input: EndCard[] = sounds ? [{ t: "in", x: 0, y: facing(f.ins, lie), ...card }] : [];
  const key: EndCard = { t: "keys", x: 0, y: sounds ? height + 14 : middle, ...card };
  const keys = takers.length > 0 || (v.instrument && !sounds) ? [key] : [];
  const ends: EndCard[] = [
    ...input,
    ...keys,
    {
      t: "out",
      x: right,
      y: facing(
        f.outs.map((o) => o.y),
        lie,
      ),
      ...card,
    },
  ];
  const foot = height + RAIL;
  const { enter, outs } = toEnds(f, lie);

  const plain: Scene = {
    movers: [],
    ...{
      w: right + card.w,
      h: Math.max(height, ...ends.map((e) => e.y + e.h), keys.length * (foot + 20)),
    },
    ...{ look, ends, outs, f: { ...f, wires: [...enter, ...f.wires] } },
    gifts: takers.map((t) => giftTo(t, key, { foot: sounds ? key.y + key.h / 2 : foot, short: !v.standing })),
  };
  const movers = moverCards(plain.f, v);
  const over = Math.max(0, ...movers.map((m) => CARD - m.y));
  const under = Math.max(plain.h, ...movers.map((m) => m.y + CARD));
  return lowered({ ...plain, movers, h: under }, over);
}
/** Whether a wire arrives at something; else it only goes on in the next one. */
// TRLC-LINKS: REQ-SND-966
export function arrives(s: Scene, d: string): boolean {
  const [x, y] = d
    .split(/[ ,L]+/)
    .slice(-2)
    .map(Number);
  return [...s.f.boxes, ...s.ends].some((b) => Math.abs(b.x - x) < 1 && y > b.y && y < b.y + b.h);
}
/** Whether the key ends what a wire carries; what no key ends goes on for ever. `before`: of what comes in. */
// TRLC-LINKS: REQ-SND-967
export function endsWithKey(w: Wire, { f, all, before }: { f: Figure; all: Definition[]; before: boolean }): boolean {
  const seen = new Set<Box>();
  const ends = (x: Wire): boolean => {
    const b = x.source && f.boxes.find((y) => samePlace(givesAt(y), x.source));
    if (!b) return before;
    if (seen.has(b)) return false;
    seen.add(b);
    return treesOf(b, all).some((y) => takesOfKey(y, all).includes("gate")) || feeding(f, b).some(ends);
  };
  return ends(w);
}
