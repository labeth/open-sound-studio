// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Takes one part out of a program, with all that it needs, as a definition that can stand in any other program. The
// knobs of the old sound become numbers, each at the value that it began with.
import { parseChoices } from "../lib/faustui.ts";
import { aboutSaid, UNSAID } from "./comment.ts";
import { above, type Change, changed } from "./edit.ts";
import { labelOf } from "./figure.ts";
import { GIFTS, giftOf, type KeyGift } from "./keys.ts";
import { parseExpression } from "./parse.ts";
import { type Meanings, meaningsOf } from "./scopes.ts";
import { bare, type Definition, definitionsOf, everyPart, type Place, type Program, type Tree } from "./tree.ts";

/** Why a part stays where it is. */
export type Stays =
  "hangs on what goes into its sound" | "two things it needs have one name" | "is used in several ways";
export class CannotLift extends Error {
  readonly why: Stays;
  // TRLC-LINKS: REQ-SND-980
  constructor(why: Stays) {
    super(why);
    this.why = why;
  }
}
/** The files of the sound library, by name. */
export type Files = (name: string) => Program | undefined;
export interface Source {
  program: Program;
  meanings: Meanings;
  files: Files;
}
export interface Lifted {
  /** The definition, called `name`. */
  code: string;
  /** What it uses of the key. */
  keys: KeyGift[];
}
// TRLC-LINKS: REQ-SND-980
export function sourceOf(program: Program, files: Files): Source {
  return { program, meanings: meaningsOf(program), files };
}
type Control = Extract<Tree, { t: "control" }>;
interface Knob {
  c: Control;
  text: string;
}
/** What the unit itself fills in, whatever the sound is. */
const FED = new Set<string>([...GIFTS, "tempo", "mod", "Pressure", "Pedal"]);
const METERS = new Set(["hbargraph", "vbargraph"]);
const controlsIn = (x: Tree) => everyPart(x).filter((y): y is Control => y.t === "control");
/** A number in place of a knob, and a plain wire in place of a meter. */
// TRLC-LINKS: REQ-SND-980
function still(c: Control, text: string): string {
  if (METERS.has(c.kind)) return "_";
  const [def] = c.args;
  if (!def) return "0";
  const written = text.slice(def.from, def.to);
  return /^[\d.]+$/.test(written) ? written : `(${written})`;
}

const value = (x: Tree | undefined, text: string) =>
  x ? Number(text.slice(x.from, x.to).replace(/[()\s]/g, "")) : Number.NaN;
/** The value of a word in the label of a knob, such as `[unit:dB]`. */
const tagOf = (label: string, tag: string) => new RegExp(`\\[${tag}:([^\\]]*)\\]`).exec(label)?.[1] ?? "";
/** The range of a knob, and whether it goes in whole steps. */
// TRLC-LINKS: REQ-SND-980
function reachOf({ c, text }: Knob): { lo: number; hi: number; whole: boolean } {
  if (c.kind === "checkbox") return { lo: 0, hi: 1, whole: true };
  const [lo, hi, step] = c.args.slice(1).map((x) => value(x, text));
  return { lo, hi, whole: c.kind === "nentry" && step >= 1 };
}
/** The words for the steps of a switch or a list, when they are numbered one after the other. */
// TRLC-LINKS: REQ-SND-963
function stepsOf({ kind, label }: Control, lo: number): string[] | undefined {
  if (kind === "checkbox") return ["Off", "On"];
  const choices = parseChoices(tagOf(label, "style"));
  const inOrder = choices.length > 0 && choices.every(([name, v], i) => v === lo + i && !name.includes(","));
  return inOrder ? choices.map(([name]) => name) : undefined;
}
/** Knobs whose name and hint are for somebody who knows effects. */
const PLAIN: Record<string, string> = {
  Sync: "Keeps in step with the song: how long a note one round takes. Off: it goes by its own time",
  Resonant: "On, it sweeps more sharply, as if it sang",
};
/** What a knob was, for the comment above the number that it becomes: its name, its range and its use. */
// TRLC-LINKS: REQ-SND-980
function heading(k: Knob): string | null {
  const { lo, hi, whole } = reachOf(k);
  if (![lo, hi].every(Number.isFinite)) return null;
  const { label } = k.c;
  const range = `${lo} to ${hi} ${tagOf(label, "unit")}`.trim() + (whole ? " in whole steps" : "");
  const about = PLAIN[labelOf(label)] ?? tagOf(label, "tooltip").replace(/\.$/, "");
  return `// "${labelOf(label)}", ${range}: ${aboutSaid({ about, steps: stepsOf(k.c, lo) }, UNSAID.knob)}`;
}
const isKnob = (c: Control) => !METERS.has(c.kind) && !FED.has(labelOf(c.label));

// --- the libraries ---
interface InLibrary {
  d: Definition;
  text: string;
}
const LIBRARY = /library\("([^"]+)"\)/;
// TRLC-LINKS: REQ-SND-980
function definitionsIn(name: string, files: Files): InLibrary[] {
  const p = files(name);
  if (!p) return [];
  const imported = p.body.flatMap((s) =>
    "words" in s && s.words[0] === "import" ? [s.words[2].replace(/"/g, "")] : [],
  );
  const own = definitionsOf(p.body).map((d) => ({ d, text: p.text }));
  return [...own, ...imported.flatMap((n) => definitionsIn(n, files))];
}
/** Everything of a library that some of its functions use. */
// TRLC-LINKS: REQ-SND-980
function reached(used: string[], all: InLibrary[]): Set<string> {
  const names = new Set<string>();
  const visit = (name: string): void => {
    if (names.has(name)) return;
    names.add(name);
    for (const { d } of all) if (d.name === name) namesOf(d.body).forEach(visit);
  };
  used.forEach(visit);
  return names;
}
const namesOf = (x: Tree) => everyPart(x).flatMap((y) => (y.t === "name" ? [y.text] : []));
/** The names of a library that a definition uses, outside its knobs: what stands behind a library is read outside of it,
 * so that it has to say where its names are from. */
// TRLC-LINKS: REQ-SND-980
function freeIn(d: Definition, known: Set<string>, knobs: Control[]): Extract<Tree, { text: string }>[] {
  const mine = new Set(d.params.flatMap((p) => (p.t === "name" ? [p.text] : [])));
  const isFree = (name: string) => known.has(name) && !mine.has(name);
  return everyPart(d.body)
    .flatMap((x) => (x.t === "name" && isFree(x.text) ? [x] : []))
    .filter((x) => !knobs.some((c) => isIn(x, c)));
}
/** Each knob that is met in a library as the number that it begins with: written behind the library, as Faust
 * allows. */
// TRLC-LINKS: REQ-SND-980
function stillKnobs(name: string, used: string[], files: Files): string[] {
  const inside = definitionsIn(name, files);
  const known = new Set(inside.map(({ d }) => d.name));
  const met = reached(used, inside);
  return inside
    .filter(({ d }) => met.has(d.name))
    .flatMap(({ d, text }) => {
      const knobs = controlsIn(d.body).filter(isKnob);
      if (!knobs.length) return [];
      const at = (x: Place, insert: string): Change => ({ from: x.from - d.from, to: x.to - d.from, insert });
      const free = freeIn(d, known, knobs).map((x) => at(x, `library("${name}").${x.text}`));
      const list = [...knobs.map((c) => at(c, still(c, text))), ...free];
      return [changed(text.slice(d.from, d.to), list).replace(/;$/, "").replace(/\s+/g, " ")];
    });
}
/** A function of a library that is used in a sound, by the name that the library has there. */
interface Used {
  alias: string;
  made: InLibrary;
  inside: InLibrary[];
}
// TRLC-LINKS: REQ-SND-980
function usedFrom(f: Tree, s: Source): Used | null {
  if (f.t !== "member" || f.a.t !== "name") return null;
  const is = s.meanings.of.get(f.a);
  if (is?.t !== "definition") return null;
  const file = LIBRARY.exec(s.program.text.slice(is.d.from, is.d.to))?.[1];
  const inside = file ? definitionsIn(file, s.files) : [];
  const made = inside.find(({ d }) => d.name === f.name);
  return made ? { alias: f.a.text, made, inside } : null;
}
/** The text of a function with what it is handed put in, and with its names as the sound says them. */
// TRLC-LINKS: REQ-SND-980
function spelledOut({ alias, made: { d, text }, inside }: Used, args: string[]): string {
  const nthOf = (name: string) => d.params.findIndex((q) => q.t === "name" && q.text === name);
  const known = new Set(inside.map((o) => o.d.name));
  const said = (name: string) => args[nthOf(name)] ?? (known.has(name) ? `${alias}.${name}` : name);
  const names = everyPart(d.body).flatMap((y) => (y.t === "name" ? [y] : []));
  const list = names.map((y) => ({ from: y.from - d.body.from, to: y.to - d.body.from, insert: said(y.text) }));
  return changed(text.slice(d.body.from, d.body.to), list);
}
/** A knob that a library makes, as if it stood in the sound: `gl.gainKnob(1, 6.5)`. */
// TRLC-LINKS: REQ-SND-980
function madeKnob(x: Tree, s: Source): string | null {
  const [f, given] = x.t === "call" ? [bare(x.f), x.args] : [x, []];
  const u = usedFrom(f, s);
  if (!u || u.made.d.params.length !== given.length) return null;
  if (controlsIn(u.made.d.body).filter(isKnob).length !== 1) return null;
  return spelledOut(
    u,
    given.map((a) => s.program.text.slice(a.from, a.to)),
  );
}
/** The line that names a library, with the knobs in it as numbers; `used`: what is taken from it. */
// TRLC-LINKS: REQ-SND-980
function libraryLine(d: Definition, used: string[], s: Source): string {
  const text = s.program.text.slice(d.from, d.to);
  const name = LIBRARY.exec(text)![1];
  const own = /\[([\s\S]*)\]/.exec(text)?.[1].replace(/;\s*$/, "");
  const more = [...(own ? [own] : []), ...stillKnobs(name, used, s.files)].map((x) => `${x};`).join(" ");
  return `${d.name} = library("${name}")${more && `[${more}]`};`;
}

// --- what a part needs ---
/** What stands in a list, through the names and the groups that hold it. */
// TRLC-LINKS: REQ-SND-980
function listed(x: Tree, m: Meanings): Tree[] {
  const y = bare(x);
  if (y.t === "join" && y.op === ",") return [...listed(y.a, m), ...listed(y.b, m)];
  if (y.t === "group") return listed(y.a, m);
  const is = m.of.get(y);
  if (is?.t !== "definition" || is.d.params.length) return [y];
  const inside = listed(is.d.body, m);
  return inside.length > 1 ? inside : [y];
}
const FROM_OUTSIDE = "hangs on what goes into its sound";
/** What a definition is handed for one of its names, when it is used in one way only. */
// TRLC-LINKS: REQ-SND-980
function handed({ by, nth }: { by: Definition; nth: number }, s: Source): Tree {
  const isIt = (x: Tree) => {
    const is = s.meanings.of.get(bare(x));
    return is?.t === "definition" && is.d === by;
  };
  const all = definitionsOf(s.program.body).flatMap((d) => everyPart(d.body));
  const uses = all.filter((x) => x.t === "name" && isIt(x));
  if (uses.length > 1) throw new CannotLift("is used in several ways");
  // (nothing in the text uses the whole sound)
  const got = inCall(all, isIt)[nth] ?? inRow(all, isIt, s.meanings)[nth];
  if (!got) throw new CannotLift(FROM_OUTSIDE);
  return got;
}
type Is = (x: Tree) => boolean;
/** What stands between the brackets of a call. */
// TRLC-LINKS: REQ-SND-980
function inCall(all: Tree[], isIt: Is): Tree[] {
  return all.flatMap((x) => (x.t === "call" && isIt(x.f) ? [x.args] : []))[0] ?? [];
}
/** What stands before it in a row. */
// TRLC-LINKS: REQ-SND-980
function inRow(all: Tree[], isIt: Is, m: Meanings): Tree[] {
  const before = all.flatMap((x) => (x.t === "join" && x.op === ":" && isIt(firstOf(x.b)) ? [lastOf(x.a)] : []));
  return before.length ? listed(before[0], m) : [];
}
const firstOf = (x: Tree): Tree =>
  bare(x).t === "join" && (bare(x) as { op: string }).op === ":" ? firstOf((bare(x) as { a: Tree }).a) : bare(x);
const lastOf = (x: Tree): Tree =>
  bare(x).t === "join" && (bare(x) as { op: string }).op === ":" ? lastOf((bare(x) as { b: Tree }).b) : bare(x);
const isIn = (a: Place, b: Place) => b.from <= a.from && a.to <= b.to;

class Lift {
  private readonly s: Source;
  private readonly knobsStay: boolean;
  private readonly lines = new Map<string, { from: unknown; text: string }>();
  readonly keys = new Set<KeyGift>();
  private readonly libraries = new Set<Definition>();
  // TRLC-LINKS: REQ-SND-980
  constructor(s: Source, knobsStay = false) {
    this.s = s;
    this.knobsStay = knobsStay;
  }
  // TRLC-LINKS: REQ-SND-980
  private add(name: string, from: unknown, write: () => string): void {
    const there = this.lines.get(name);
    if (there && there.from !== from) throw new CannotLift("two things it needs have one name");
    if (there) return;
    const line = { from, text: "" };
    this.lines.set(name, line);
    line.text = write();
  }
  /** A text of the old program, without its knobs; and all that it names is added. */
  // TRLC-LINKS: REQ-SND-980
  taken(x: Tree, place: Place = x): string {
    const { text } = this.s.program;
    const list = everyPart(x).flatMap((y) => this.changesOf(y, place));
    const outer = list.filter((a) => !list.some((b) => b !== a && isIn(a, b)));
    return changed(text.slice(place.from, place.to), outer);
  }
  /** What becomes of one thing in the text; and what it names is added. */
  // TRLC-LINKS: REQ-SND-980
  private changesOf(y: Tree, place: Place): Change[] {
    if (y.t === "name") this.need(y, place);
    if (y.t === "with") return y.defs.flatMap((d) => this.headed(d, place));
    const insert = this.numberFor(y);
    return insert === null ? [] : [{ from: y.from - place.from, to: y.to - place.from, insert }];
  }
  /** The number in the place of a knob, written there or made by a library. */
  // TRLC-LINKS: REQ-SND-980
  private numberFor(y: Tree): string | null {
    if (y.t === "control") return this.stays(y) ? null : this.control(y);
    const made = madeKnob(y, this.s);
    return made && this.stilled(made);
  }
  /** What stands above a knob inside of the part: its name and its range, as it becomes a number. */
  // TRLC-LINKS: REQ-SND-980, REQ-SND-990
  private headed(d: Definition, place: Place): Change[] {
    const knob = d.params.length ? null : this.knobOf(d.body);
    const head = knob && heading(knob);
    const from = this.startOf(d);
    const insert = `${from === d.from ? "\n" : ""}${head}\n`;
    return head ? [{ from: from - place.from, to: d.from - place.from, insert }] : [];
  }
  /** The text of a knob that was made elsewhere, as a number. */
  // TRLC-LINKS: REQ-SND-980
  private stilled(made: string): string {
    const x = parseExpression(made);
    const text = `x = ${made}\n;`;
    const all = controlsIn(x).map((c) => ({ from: c.from - 4, to: c.to - 4, insert: still(c, text) }));
    const now = changed(made, all);
    return /^[\w.() ]+(\/ [\d.]+)?$/.test(now) ? now : `(${now})`;
  }
  // TRLC-LINKS: REQ-SND-987
  private stays(c: Control): boolean {
    return this.knobsStay && isKnob(c);
  }
  /** The one knob that a definition is, if it is one. */
  // TRLC-LINKS: REQ-SND-980
  private knobOf(body: Tree): Knob | null {
    if (this.knobsStay) return null;
    const { text } = this.s.program;
    const own = controlsIn(body)
      .filter(isKnob)
      .map((c) => ({ c, text }));
    const made = everyPart(body).flatMap((y) => {
      const m = madeKnob(y, this.s);
      return m ? controlsIn(parseExpression(m)).map((c) => ({ c, text: `x = ${m}\n;` })) : [];
    });
    const all = [...own, ...made];
    return all.length === 1 ? all[0] : null;
  }
  /** A knob of the old sound in a line of its own; nothing when the definition is none. */
  // TRLC-LINKS: REQ-SND-980
  private knobLine(name: string, body: Tree): string | null {
    const knob = this.knobOf(body);
    const head = knob && heading(knob);
    return head && `${head}\n${name} = ${this.taken(body)};`;
  }
  // TRLC-LINKS: REQ-SND-980
  private control(c: Control): string {
    const label = labelOf(c.label);
    if (!(GIFTS as string[]).includes(label)) return still(c, this.s.program.text);
    this.keys.add(label as KeyGift);
    return label;
  }
  // TRLC-LINKS: REQ-SND-980
  private need(x: Extract<Tree, { text: string }>, place: Place): void {
    const is = this.s.meanings.of.get(x);
    if (is?.t === "definition" && !isIn(is.d, place)) this.definition(is.d);
    if (is?.t === "handed" && !isIn(is.by, place)) {
      const what = handed(is, this.s);
      this.add(x.text, what, () => this.knobLine(x.text, what) ?? `${x.text} = ${this.taken(what)};`);
    }
  }
  // TRLC-LINKS: REQ-SND-980
  private isLibrary(d: Definition): boolean {
    // (a part that names a library somewhere inside is none)
    return /^library\(/.test(this.s.program.text.slice(d.body.from, d.body.to)) && !d.params.length;
  }
  /** Where a definition begins, with its comment when it has a line of its own. */
  // TRLC-LINKS: REQ-SND-980
  private startOf(d: Definition): number {
    const { text } = this.s.program;
    const alone = !text.slice(text.lastIndexOf("\n", d.from - 1) + 1, d.from).trim();
    return alone ? above(text, d) : d.from;
  }
  // TRLC-LINKS: REQ-SND-980
  definition(one: Definition): void {
    const [d] = this.s.meanings.rules.get(one) ?? [one];
    const gift = giftOf(d);
    if (gift === d.name) {
      // (the sound that it comes to has that name for it, too)
      this.keys.add(gift);
      return;
    }
    if (this.isLibrary(d)) {
      // (its line is written last, when it is known what is used of it)
      this.libraries.add(d);
      return;
    }
    const knob = () => (d.params.length ? null : this.knobLine(d.name, d.body));
    const from = this.startOf(d);
    // `f(0) = …; f(n) = …;` is one thing: the first rule that fits is taken
    const rest = (this.s.meanings.rules.get(d) ?? []).slice(1);
    const rules = () => rest.map((o) => `\n${this.taken(o.body, { from: o.from, to: o.to })}`).join("");
    this.add(d.name, d, () => knob() ?? this.taken(d.body, { from, to: d.to }) + rules());
  }
  // TRLC-LINKS: REQ-SND-980
  written(name: string, body: string, last: string[] = []): string {
    const own = [...this.lines.values()].map((l) => l.text);
    const used = (d: Definition) =>
      [...[body, ...own].join("\n").matchAll(new RegExp(`\\b${d.name}\\.(\\w+)`, "g"))].map((m) => m[1]);
    const all = [...own, ...[...this.libraries].map((d) => libraryLine(d, used(d), this.s))].reverse();
    const lines = [...all, ...last].map((l) => l.replace(/^\s*/, "    ").replace(/\n[ \t]*/g, "\n    "));
    return lines.length ? `${name} = ${body}\nwith {\n${lines.join("\n")}\n};` : `${name} = ${body};`;
  }
}
/** The lanes of a part that runs several times for each sample: the names of its library that go there and back. */
export type Lanes = { library: string } | null;
export interface As {
  name: string;
  lanes: Lanes;
  /** What its loudness is multiplied by, and how many signals come out: a part of an amplifier can be a hundred times as
   * strong as the sound that it is put into. */
  loud?: { by: number; nIn: number; nOut: number; push?: number };
  /** The knobs stay what they are: the part does not leave its sound. */
  knobsStay?: true;
}
/** What stands behind a part so that it is as loud as what went in. */
// TRLC-LINKS: REQ-SND-980
function loudness({ by, nIn, nOut, push }: NonNullable<As["loud"]>, body: string): { row: string; lines: string[] } {
  const line = `// "Loudness", 0.1 to 4: how loud this part comes out; 1 is as loud as what goes in.\n${LOUDNESS} = 1 * ${Number(by.toPrecision(2))};`;
  const times = (n: number, name: string) => (n > 1 ? `par(i, ${n}, *(${name}))` : `*(${name})`);
  const row = `(${body}) : ${times(nOut, LOUDNESS)}`;
  if (!push) return { row, lines: [line] };
  const pushed = `// "How hard it is pushed", 0.5 to 30: from clean to rough.\n${PUSH} = ${push};`;
  return { row: `${times(nIn, PUSH)} : ${row}`, lines: [pushed, line] };
}
const LOUDNESS = "part_loudness";
const PUSH = "part_push";
/** A part as a definition of its own. */
// TRLC-LINKS: REQ-SND-980
export function lift(d: Definition, s: Source, { name, lanes, loud, knobsStay }: As): Lifted {
  const l = new Lift(s, knobsStay);
  let body = d.name;
  if (d.params.length) l.definition(d);
  else body = l.taken(d.body);
  if (lanes) {
    l.definition(definitionsOf(s.program.body).find((y) => y.name === lanes.library)!);
    body = `${lanes.library}.upX : (${body}) : ${lanes.library}.dnX`;
  }
  const by = loud && loudness(loud, body);
  const code = by ? l.written(name, by.row, by.lines) : l.written(name, body);
  return { code, keys: GIFTS.filter((g) => l.keys.has(g)) };
}
