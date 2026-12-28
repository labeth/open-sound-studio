// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Lays a part of a Faust text out as boxes and wires, as Faust's own block diagrams do: `:` goes along, `,`
// across, and `~` comes back beside it. Lying it reads from left to right, standing from top to bottom.
import { readable, titleOf } from "./comment.ts";
import { bare, type Definition, type Place, type Tree, wholeOf } from "./tree.ts";
import { nameOf } from "./words.ts";

/** How many signals go into a part and come out of it. */
export interface Arity {
  inputs: number;
  outputs: number;
}
export type ArityOf = (x: Place) => Arity | undefined;
/** `x` and `w` go along with the signal, `y` and `h` across it. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Box extends Place, Rect {
  /** What it is, in plain words, and as it is written. */
  title: string;
  code: string;
  /** What is handed to it in brackets. */
  given: Tree[];
  /** The name that it is the definition of, when it can be opened. */
  opens: string | null;
  kind: "part" | "name" | "input" | "knob" | "closed" | "group";
  /** Of a group: the part of it that gives out the sound, and what its parts are called. */
  gives?: Place;
  holds?: string[];
}
/** A wire that comes out of a part; `late`: it goes back, and arrives one sample later. */
export interface Wire {
  d: string;
  /** Where its number and its button stand. */
  x: number;
  y: number;
  source: Place | null;
  signal: number;
  late: boolean;
}
export interface End {
  y: number;
  source: Place | null;
  signal: number;
}
export interface Figure {
  w: number;
  h: number;
  ins: number[];
  outs: End[];
  boxes: Box[];
  wires: Wire[];
}
/** The measures of a picture. */
export interface Look {
  /** Between two parts behind each other, with room for a button on the wire. */
  gap: number;
  /** Between two parts beside each other. */
  row: number;
  /** Between two wires of one part. */
  pin: number;
  /** The same when there are many. */
  tight: number;
  /** The same while they are drawn as one thick wire. */
  bound: number;
  /** The size of a part. */
  w: number;
  h: number;
}
const LOOP = 30;
const ROOMY = 2;
/** So many wires out of one part are drawn as one thick wire, until the player spreads them. */
export const MANY = 4;
/** Lying from left to right, closer when there are many parts, or standing from top to bottom on a narrow screen. */
export const LOOKS: Record<"lying" | "close" | "standing", Look> = {
  lying: { gap: 104, row: 22, pin: 70, tight: 36, bound: 4, w: 172, h: 132 },
  close: { gap: 58, row: 22, pin: 70, tight: 36, bound: 4, w: 140, h: 132 },
  standing: { gap: 52, row: 16, pin: 104, tight: 92, bound: 4, w: 80, h: 224 },
};

interface Setting {
  text: string;
  spread?: boolean;
  arity: ArityOf;
  look: Look;
  /** The names that are defined here, and those that a definition is given. */
  definitions: Definition[];
  given: Set<string>;
}
const EMPTY: Figure = { w: 0, h: 0, ins: [], outs: [], boxes: [], wires: [] };
interface At {
  x: number;
  y: number;
}
/** The paths are made of `x,y` only. */
const POINT = /(-?[\d.]+),(-?[\d.]+)/g;
// TRLC-LINKS: REQ-SND-966
function eachPoint(d: string, f: (p: At) => At): string {
  return d.replace(POINT, (_, x, y) => {
    const p = f({ x: Number(x), y: Number(y) });
    return `${p.x},${p.y}`;
  });
}
// TRLC-LINKS: REQ-SND-966
export function movedPath(d: string, dx: number, dy: number): string {
  return eachPoint(d, (p) => ({ x: p.x + dx, y: p.y + dy }));
}
// TRLC-LINKS: REQ-SND-966
export function moved(f: Figure, dx: number, dy: number): Figure {
  const by = (p: At) => ({ x: p.x + dx, y: p.y + dy });
  return {
    ...f,
    boxes: f.boxes.map((b) => ({ ...b, ...by(b) })),
    wires: f.wires.map((w) => ({ ...w, ...by(w), d: eachPoint(w.d, by) })),
    ins: f.ins.map((y) => y + dy),
    outs: f.outs.map((o) => ({ ...o, y: o.y + dy })),
  };
}
/** The same path in a picture that stands. */
// TRLC-LINKS: REQ-SND-966
export function turned(d: string): string {
  return eachPoint(d, ({ x, y }) => ({ x: y, y: x }));
}
// TRLC-LINKS: REQ-SND-966
export function curve(a: At, b: At): string {
  const m = (a.x + b.x) / 2;
  return a.y === b.y ? `M${a.x},${a.y} L${b.x},${b.y}` : `M${a.x},${a.y} C${m},${a.y} ${m},${b.y} ${b.x},${b.y}`;
}
/** Functions of the library whose last argument is the effect that they put into its place. */
const WRAPS = new Set("insert insert1 blend blend1 lifted lifted1 direct cabinet".split(" "));
class Drawing {
  private readonly s: Setting;
  // TRLC-LINKS: REQ-SND-966
  constructor(s: Setting) {
    this.s = s;
  }
  // TRLC-LINKS: REQ-SND-966
  private written(x: Place): string {
    return this.s.text.slice(x.from, x.to).replace(/\s+/g, " ");
  }
  /** Many wires stand closer together. */
  // TRLC-LINKS: REQ-SND-966
  private pin(n: number): number {
    const { pin, tight, bound } = this.s.look;
    if (n <= MANY || this.s.spread) return n > ROOMY ? tight : pin;
    return bound;
  }
  // TRLC-LINKS: REQ-SND-966
  private pins(n: number, h: number): number[] {
    return Array.from({ length: n }, (_, i) => h / 2 + (i - (n - 1) / 2) * this.pin(n));
  }
  // TRLC-LINKS: REQ-SND-966
  draw(x: Tree): Figure {
    const y = bare(x);
    switch (y.t) {
      case "join":
        return this.join(y);
      case "with":
        return this.draw(y.a);
      case "infix":
        return this.infix(y);
      case "bundle":
        return this.bundle(y);
      case "before":
        return this.behind(this.draw(y.a), this.box(y, { arity: ONE }));
      default:
        return this.one(y);
    }
  }
  // TRLC-LINKS: REQ-SND-966
  private bundle(x: Tree & { t: "bundle" }): Figure {
    const [first, last] = [x.parts[0], x.parts.at(-1)!].map((p) => this.draw(p));
    const f = this.box(x, { arity: { inputs: first.ins.length, outputs: last.outs.length }, given: x.parts });
    const [b] = f.boxes;
    const gives = last.outs[0]?.source ?? undefined;
    return {
      ...f,
      outs: f.outs.map((o, i) => ({ ...last.outs[i], y: o.y })),
      boxes: [{ ...b, holds: x.holds, gives, opens: x.name }],
    };
  }
  /** What is no row of parts and no sign between two. */
  // TRLC-LINKS: REQ-SND-966
  private one(y: Tree): Figure {
    if (y.t === "sign" || y.t === "name") return this.word(y);
    const wraps = y.t === "call" && WRAPS.has(this.signOf(y).split(".").at(-1)!);
    return wraps ? this.wrapped(y) : this.box(y);
  }
  // TRLC-LINKS: REQ-SND-966
  private word(x: Tree & { t: "name" | "sign" | "number" }): Figure {
    const { pin } = this.s.look;
    if (x.text === "_") return { ...EMPTY, w: 24, h: pin, ins: [pin / 2], outs: [end(pin / 2)], wires: [plain(pin)] };
    if (x.text === "!") return { ...EMPTY, w: 24, h: pin, ins: [pin / 2] };
    return this.box(x);
  }
  /** A frame of the library that is handed the effect itself: its parts are drawn, and the frame behind them. */
  // TRLC-LINKS: REQ-SND-966
  private wrapped(x: Tree & { t: "call" }): Figure {
    const inner = this.draw(x.args.at(-1)!);
    const outputs = this.s.arity(x)?.outputs ?? inner.outs.length;
    const frame = this.box(x, { arity: { inputs: inner.outs.length, outputs }, given: [] });
    return this.behind(inner, frame);
  }
  /** One box, with as many ends as the compiler has counted. */
  // TRLC-LINKS: REQ-SND-966
  private box(x: Tree, over: { arity?: Arity; given?: Tree[] } = {}): Figure {
    const { inputs, outputs } = over.arity ?? this.s.arity(x) ?? guess(x);
    const given = over.given ?? (x.t === "call" ? x.args : []);
    const code = this.signOf(x);
    const { title, kind } = this.kindOf(x);
    const { look } = this.s;
    const h = Math.max(look.h, 6 + Math.max(this.pin(inputs) * inputs, this.pin(outputs) * outputs));
    const opens = kind === "name" ? code : null;
    const { from, to } = x;
    return {
      ...{ w: look.w, h, ins: this.pins(inputs, h), wires: [] },
      outs: this.pins(outputs, h).map((y, signal) => ({ y, signal, source: { from, to } })),
      boxes: [{ x: 0, y: 0, w: look.w, h, title, kind, code, given, opens, from, to }],
    };
  }
  // TRLC-LINKS: REQ-SND-966
  private signOf(x: Tree): string {
    if (x.t === "infix") return x.op;
    return x.t === "before" ? "'" : this.written(x.t === "call" ? x.f : x);
  }
  /** A name that this program gives itself. */
  // TRLC-LINKS: REQ-SND-966
  private ownName(name: string): Pick<Box, "title" | "kind"> | null {
    if (this.s.given.has(name)) return { title: readable(name), kind: "input" };
    return this.s.definitions.some((d) => d.name === name) ? { title: titleOf(name, this.s), kind: "name" } : null;
  }
  // TRLC-LINKS: REQ-SND-966
  private kindOf(x: Tree): Pick<Box, "title" | "kind"> {
    if (x.t === "bundle") return { title: readable(x.name), kind: "group" };
    const f = x.t === "call" ? bare(x.f) : x;
    const own = f.t === "name" ? this.ownName(f.text) : null;
    if (own) return own;
    if (f.t === "control") return { title: labelOf(f.label), kind: "knob" };
    const title = nameOf(f, this.written(f));
    return title ? { title, kind: "part" } : { title: "Taken as written", kind: "closed" };
  }

  // --- joins ---
  // TRLC-LINKS: REQ-SND-966
  private join(x: Tree & { t: "join" }): Figure {
    const [a, b] = [this.draw(x.a), this.draw(x.b)];
    if (x.op === ",") return beside(a, b, this.s.look.row);
    return x.op === "~" ? around(a, b, this.s.look) : this.behind(a, b);
  }
  // TRLC-LINKS: REQ-SND-966
  private behind(a: Figure, b: Figure): Figure {
    return behind(a, b, this.s.look.gap);
  }
  // TRLC-LINKS: REQ-SND-966
  private infix(x: Tree & { t: "infix" }): Figure {
    const [a, b] = [bare(x.a), bare(x.b)];
    // a number stands in the box itself: "x 3"
    if (b.t === "number") return this.behind(this.draw(a), this.box(x, { given: [b], arity: ONE }));
    if (a.t === "number") return this.behind(this.draw(b), this.box(x, { given: [a], arity: ONE }));
    const two = beside(this.draw(a), this.draw(b), this.s.look.row);
    return this.behind(two, this.box(x, { arity: { inputs: 2, outputs: 1 } }));
  }
}
const ONE: Arity = { inputs: 1, outputs: 1 };
// TRLC-LINKS: REQ-SND-966
function end(y: number): End {
  return { y, source: null, signal: 0 };
}
// TRLC-LINKS: REQ-SND-966
function plain(pin: number): Wire {
  const y = pin / 2;
  return { d: `M0,${y} L24,${y}`, x: 12, y, source: null, signal: 0, late: false };
}
const TWO = new Set("+ - * / % ^ @ < > <= >= == != & | min max pow".split(" "));
/** Until the compiler has counted. */
// TRLC-LINKS: REQ-SND-966
function guess(x: Tree): Arity {
  if (x.t === "sign" || x.t === "name") return { inputs: TWO.has(x.text) ? 2 : 1, outputs: 1 };
  return { inputs: x.t === "number" || x.t === "control" ? 0 : 1, outputs: 1 };
}
/** One behind another. When the counts differ, a signal goes to several ends, or several meet in one. */
// TRLC-LINKS: REQ-SND-966
export function behind(a: Figure, b: Figure, gap: number): Figure {
  const h = Math.max(a.h, b.h);
  const at = a.w + gap;
  const [l, r] = [moved(a, 0, (h - a.h) / 2), moved(b, at, (h - b.h) / 2)];
  const some = l.outs.length > 0 && r.ins.length > 0;
  const between = Array.from({ length: some ? Math.max(l.outs.length, r.ins.length) : 0 }, (_, i): Wire => {
    const from = l.outs[i % l.outs.length];
    const y = r.ins[i % r.ins.length];
    return { ...from, d: curve({ x: a.w, y: from.y }, { x: at, y }), x: a.w + gap / 2, y: from.y, late: false };
  });
  return {
    ...{ w: at + b.w, h, ins: l.ins, outs: r.outs },
    boxes: [...l.boxes, ...r.boxes],
    wires: [...l.wires, ...between, ...r.wires],
  };
}
/** One below another. */
// TRLC-LINKS: REQ-SND-966
function beside(a: Figure, b: Figure, row: number): Figure {
  const w = Math.max(a.w, b.w);
  const [t, u] = [reaching(a, w), moved(reaching(b, w), 0, a.h + row)];
  return {
    ...{ w, h: a.h + row + b.h },
    ins: [...t.ins, ...u.ins],
    outs: [...t.outs, ...u.outs],
    boxes: [...t.boxes, ...u.boxes],
    wires: [...t.wires, ...u.wires],
  };
}
/** A part as wide as its neighbour: its ends are drawn out to the edge. */
// TRLC-LINKS: REQ-SND-966
function reaching(f: Figure, w: number): Figure {
  if (f.w === w) return f;
  const out = f.outs.map(
    (o): Wire => ({ ...o, d: `M${f.w},${o.y} L${w},${o.y}`, x: Math.max(f.w, w - 40), y: o.y, late: false }),
  );
  return { ...f, w, wires: [...f.wires, ...out] };
}
/** `a ~ b`: what leaves `a` goes back through `b`, which is drawn below, to the first ends of `a`. */
// TRLC-LINKS: REQ-SND-966
function around(a: Figure, b: Figure, { row, gap }: Look): Figure {
  const inner = Math.max(a.w, b.w);
  // beside the part in a loop there is room for a wave on its wire
  const at = gap;
  const w = inner + 2 * at;
  const [ax, bx] = [at + (inner - a.w) / 2, at + (inner - b.w) / 2];
  const below = a.h + row;
  const [top, low] = [moved(a, ax, 0), moved(b, bx, below)];
  const back = low.outs.map((o, i): Wire => {
    const [x, foot] = [LOOP - 8 * i, below + b.h + 10 + 8 * i];
    const d = `M${bx + b.w},${o.y} L${w - x + 14},${o.y} L${w - x + 14},${foot} L${x},${foot} L${x},${top.ins[i]} L${ax},${top.ins[i]}`;
    return { ...o, d, x: w / 2, y: foot, late: true };
  });
  const down = low.ins.map((y, i): Wire => {
    const o = top.outs[i % top.outs.length];
    const x = w - LOOP + 4 + 8 * i;
    const d = `M${ax + a.w},${o.y} L${x},${o.y} L${x},${a.h + row / 2} L${bx - 14},${a.h + row / 2} L${bx - 14},${y} L${bx},${y}`;
    return { ...o, d, x: ax + a.w + gap / 2, y: o.y, late: false };
  });
  const ins = top.ins.slice(low.outs.length);
  const enter = ins.map((y): Wire => ({ ...end(y), d: `M0,${y} L${ax},${y}`, x: ax / 2, y, late: false }));
  const leave = top.outs.map(
    (o): Wire => ({ ...o, d: `M${ax + a.w},${o.y} L${w},${o.y}`, x: ax + a.w + gap / 2, late: false }),
  );
  return {
    ...{ w, h: below + b.h + 18 + 8 * low.outs.length, ins, outs: top.outs },
    boxes: [...top.boxes, ...low.boxes],
    wires: [...top.wires, ...low.wires, ...enter, ...leave, ...back, ...down],
  };
}
/** Where in the text the sound of a box comes out. */
// TRLC-LINKS: REQ-SND-966
export function givesAt(b: Box): Place {
  return b.gives ?? { from: b.from, to: b.to };
}
/** `v:[13]Echo/[02]Time[unit:ms]` is called Time. */
// TRLC-LINKS: REQ-SND-966
export function labelOf(written: string): string {
  return written
    .replace(/\[[^\]]*\]/g, "")
    .replace(/^.*\//, "")
    .trim();
}
/** What a part of a text can use, and how it is drawn. */
export interface Scope {
  text: string;
  /** Every wire is shown by itself. */
  spread?: boolean;
  definitions: Definition[];
  arity: ArityOf;
  look: Look;
}
// TRLC-LINKS: REQ-SND-966
export function drawn(d: Definition, s: Scope): Figure {
  const given = new Set(d.params.flatMap((p) => (p.t === "name" ? [p.text] : [])));
  const f = new Drawing({ ...s, given }).draw(d.body);
  const whole = wholeOf(d);
  // what leaves through a plain wire is named after the whole row
  return { ...f, outs: f.outs.map((o, signal) => (o.source || !whole ? o : { ...o, source: whole, signal })) };
}
// TRLC-LINKS: REQ-SND-966
function endsOf(w: Wire): { from: At; to: At } {
  const all = [...w.d.matchAll(POINT)].map((m): At => ({ x: Number(m[1]), y: Number(m[2]) }));
  return { from: all[0], to: all.at(-1)! };
}
const near = (a: At, b: At) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
/** What goes into a box; a wire that only goes on is followed to the part that it comes from. */
// TRLC-LINKS: REQ-SND-966
export function feeding(f: Figure, b: Rect): Wire[] {
  const ends = f.wires.map((w) => ({ w, ...endsOf(w) }));
  const origin = (w: Wire): Wire => {
    const { from } = endsOf(w);
    const before = w.source === null && ends.find((x) => x.w !== w && near(x.to, from));
    return before ? origin(before.w) : w;
  };
  return ends.filter(({ to: { x, y } }) => Math.abs(x - b.x) < 1 && y > b.y && y < b.y + b.h).map(({ w }) => origin(w));
}
