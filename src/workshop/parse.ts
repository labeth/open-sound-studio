// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Reads a Faust text as Faust's own grammar does (compiler/parser/faustparser.y of version 2.79.3).
import { lex, SyntaxFault, type Token } from "./lexer.ts";
import type { Definition, Form, Join, Program, Rule, Statement, Tree } from "./tree.ts";

/** How strongly each sign binds, and whether a row of them is read from the right. */
const JOINS: Record<string, { power: number; right: boolean }> = {
  "<:": { power: 1, right: true },
  ":>": { power: 1, right: true },
  "+>": { power: 1, right: true },
  ":": { power: 2, right: true },
  ",": { power: 3, right: true },
  "~": { power: 4, right: false },
};
const INFIX = new Map<string, number>(
  [["<", "<=", "==", ">", ">=", "!="], ["+", "-", "|"], ["*", "/", "%", "&", "xor", "<<", ">>"], ["^"], ["@"]].flatMap(
    (signs, i) => signs.map((s): [string, number] => [s, 5 + i]),
  ),
);
const LAST_JOIN = 4;
const PRECISION = new Set(["singleprecision", "doubleprecision", "quadprecision", "fixedpointprecision"]);
/** With a label and so many numbers behind it. */
const CONTROLS: Record<string, number> = {
  ...{ button: 0, checkbox: 0, soundfile: 1, hbargraph: 2, vbargraph: 2, hslider: 4, vslider: 4, nentry: 4 },
};
const REPEATS = new Set(["par", "seq", "sum", "prod"]);
const GROUPS = new Set(["hgroup", "vgroup", "tgroup"]);
const COUNTS = new Set(["inputs", "outputs"]);
const CLOSED: Record<string, string> = {
  ...{ component: "(", library: "(", ffunction: "(", fconstant: "(", fvariable: "(", route: "(", waveform: "{" },
};
const ENDS: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
const NOT_ALONE = new Set([":", ",", "<:", ":>", "+>", "~", "=", ";", ")", "}", "]", ".", "=>", "->", "{"]);

class Reader {
  private readonly words: Token[];
  private i = 0;
  // TRLC-LINKS: REQ-SND-966
  constructor(text: string) {
    this.words = lex(text);
  }
  // TRLC-LINKS: REQ-SND-966
  private get now(): Token {
    return this.words[this.i];
  }
  // TRLC-LINKS: REQ-SND-966
  private is(text: string): boolean {
    return this.now.text === text && this.now.kind !== "string";
  }
  // TRLC-LINKS: REQ-SND-966
  private take(): Token {
    return this.words[this.i++];
  }
  // TRLC-LINKS: REQ-SND-966
  private fail(wanted: string): never {
    const { kind, text, from } = this.now;
    throw new SyntaxFault(`${wanted} is expected here, not ${kind === "end" ? "the end of the text" : text}.`, from);
  }
  // TRLC-LINKS: REQ-SND-966
  private want(text: string): Token {
    return this.is(text) ? this.take() : this.fail(text);
  }
  // TRLC-LINKS: REQ-SND-966
  private wantKind(kind: Token["kind"]): Token {
    return this.now.kind === kind ? this.take() : this.fail(`A ${kind}`);
  }
  // TRLC-LINKS: REQ-SND-966
  private made(from: number, form: Form): Tree {
    return { ...form, from, to: this.words[this.i - 1].to };
  }

  // --- statements ---
  // TRLC-LINKS: REQ-SND-966
  statements(end: string): Statement[] {
    const out: Statement[] = [];
    while (!(this.now.kind === "end" || (end && this.is(end)))) out.push(this.statement());
    return out;
  }
  // TRLC-LINKS: REQ-SND-966
  private statement(): Statement {
    while (PRECISION.has(this.now.text)) this.take();
    if (!(this.is("import") || this.is("declare"))) return this.definition();
    const { from } = this.now;
    const words: string[] = [];
    while (!this.is(";") && this.now.kind !== "end") words.push(this.take().text);
    return { words, from, to: this.want(";").to };
  }
  // TRLC-LINKS: REQ-SND-966
  private definition(): Definition {
    const at = this.wantKind("name");
    const params = this.is("(") ? this.inside("(", () => this.listed()) : [];
    this.want("=");
    const body = this.expression();
    return { name: at.text, at: { from: at.from, to: at.to }, params, body, from: at.from, to: this.want(";").to };
  }
  // TRLC-LINKS: REQ-SND-966
  private definitions(...ends: string[]): Definition[] {
    const out: Definition[] = [];
    while (!ends.some((e) => this.is(e))) {
      while (PRECISION.has(this.now.text)) this.take();
      out.push(this.definition());
    }
    return out;
  }
  // TRLC-LINKS: REQ-SND-966
  private inside<T>(open: string, read: () => T): T {
    this.want(open);
    const x = read();
    this.want(ENDS[open]);
    return x;
  }

  // --- expressions ---
  /** Definitions behind a row belong to all of it, and the row may go on behind them. */
  // TRLC-LINKS: REQ-SND-966
  expression(): Tree {
    let a = this.joined(1, true);
    for (;;) {
      if (this.is("with") || this.is("letrec")) a = this.withDefinitions(a);
      else if (this.now.kind === "sign" && JOINS[this.now.text]) a = this.goOn(a, 1, true);
      else return a;
    }
  }
  // TRLC-LINKS: REQ-SND-966
  private withDefinitions(a: Tree): Tree {
    const rec = this.take().text === "letrec";
    this.want("{");
    const again: Definition[] = [];
    while (rec && this.is("'")) {
      this.take();
      again.push(this.definition());
    }
    if (rec && this.is("where")) this.take();
    const defs = this.definitions("}");
    this.want("}");
    return this.made(a.from, { t: "with", a, again, defs });
  }
  /** In a list of values the comma ends a value. */
  // TRLC-LINKS: REQ-SND-966
  private joined(least: number, comma: boolean): Tree {
    return this.goOn(this.infix(LAST_JOIN + 1), least, comma);
  }
  // TRLC-LINKS: REQ-SND-966
  private nextJoin(comma: boolean): (typeof JOINS)[string] | undefined {
    const { text, kind } = this.now;
    return kind === "sign" && (comma || text !== ",") ? JOINS[text] : undefined;
  }
  // TRLC-LINKS: REQ-SND-966
  private goOn(first: Tree, least: number, comma: boolean): Tree {
    let a = first;
    for (;;) {
      const { text } = this.now;
      const j = this.nextJoin(comma);
      if (!j || j.power < least) return a;
      this.take();
      const b = this.joined(j.right ? j.power : j.power + 1, comma);
      a = this.made(a.from, { t: "join", op: (text === "+>" ? ":>" : text) as Join, a, b });
    }
  }
  // TRLC-LINKS: REQ-SND-966
  private infix(least: number): Tree {
    let a = this.applied();
    for (;;) {
      const op = this.now.text;
      const power = this.now.kind === "string" ? undefined : INFIX.get(op);
      if (!power || power < least) return a;
      this.take();
      a = this.made(a.from, { t: "infix", op, a, b: this.infix(power + 1) });
    }
  }
  // TRLC-LINKS: REQ-SND-966
  private applied(): Tree {
    let a = this.primary();
    for (;;) {
      const { from } = a;
      if (this.is("(")) a = this.made(from, { t: "call", f: a, args: this.listOf() });
      else if (this.is("[")) a = this.changed(a);
      else if (this.is("'")) {
        this.take();
        a = this.made(from, { t: "before", a });
      } else if (this.is(".")) {
        this.take();
        a = this.made(from, { t: "member", a, name: this.wantKind("name").text });
      } else return a;
    }
  }
  // TRLC-LINKS: REQ-SND-966
  private changed(a: Tree): Tree {
    this.want("[");
    const defs = this.definitions("]");
    this.want("]");
    return this.made(a.from, { t: "changed", a, defs });
  }
  // TRLC-LINKS: REQ-SND-966
  private listOf(): Tree[] {
    return this.inside("(", () => this.listed());
  }
  // TRLC-LINKS: REQ-SND-966
  private listed(): Tree[] {
    const out = [this.joined(1, false)];
    while (this.is(",")) {
      this.take();
      out.push(this.joined(1, false));
    }
    return out;
  }

  // --- what stands alone ---
  // TRLC-LINKS: REQ-SND-966
  private primary(): Tree {
    const { kind, text, from } = this.now;
    if (kind === "number") return this.made(from, { t: "number", text: this.take().text });
    if (kind === "name") return this.word();
    if (kind !== "sign") this.fail("A part");
    const read = this.opening[text];
    if (read) return read(from);
    if (NOT_ALONE.has(text)) this.fail("A part");
    return this.sign();
  }
  private readonly opening: Record<string, ((from: number) => Tree) | undefined> = {
    "(": (from) => this.made(from, { t: "brackets", a: this.inside("(", () => this.expression()) }),
    "\\": () => this.abstraction(),
    "[": () => this.closed("[", "modulation"),
  };
  // TRLC-LINKS: REQ-SND-966
  private sign(): Tree {
    const { text, from } = this.take();
    const { kind, text: next } = this.now;
    if ("+-".includes(text) && kind === "number")
      return this.made(from, { t: "number", text: text.replace("+", "") + this.take().text });
    const negates = text === "-" && kind === "name" && !isWord(next);
    return negates ? this.minus(from) : this.made(from, { t: "sign", text });
  }
  // TRLC-LINKS: REQ-SND-966
  private minus(from: number): Tree {
    const { text, from: at } = this.take();
    return this.made(from, { t: "minus", a: this.made(at, { t: "name", text }) });
  }
  // TRLC-LINKS: REQ-SND-966
  private abstraction(): Tree {
    const { from } = this.take();
    const params = this.inside("(", () => this.listed()).map((x) => (x.t === "name" ? x.text : ""));
    this.want(".");
    const body = this.inside("(", () => this.expression());
    return this.made(from, { t: "function", params, body });
  }
  // TRLC-LINKS: REQ-SND-966
  private word(): Tree {
    const { text, from } = this.take();
    const read = this.wordForms.find(([is]) => is(text))?.[1];
    return read ? read(from, text) : this.made(from, { t: "name", text });
  }
  /** The words of the language, and how each goes on. */
  private readonly wordForms: [is: (word: string) => boolean, read: (from: number, word: string) => Tree][] = [
    [(w) => REPEATS.has(w), (from, w) => this.repeat(from, w)],
    [(w) => w in CONTROLS, (from, w) => this.control(from, w)],
    [(w) => GROUPS.has(w), (from, w) => this.group(from, w)],
    [(w) => w in CLOSED, (from, w) => this.closed(CLOSED[w], w, from)],
    [
      (w) => COUNTS.has(w),
      (from, kind) => this.made(from, { t: "count", kind, a: this.inside("(", () => this.expression()) }),
    ],
    [(w) => w === "case", (from) => this.made(from, { t: "cases", rules: this.inside("{", () => this.rules()) })],
    [
      (w) => w === "environment",
      (from) => this.made(from, { t: "environment", body: this.inside("{", () => this.statements("}")) }),
    ],
  ];
  // TRLC-LINKS: REQ-SND-966
  private rules(): Rule[] {
    const out: Rule[] = [];
    while (!this.is("}")) {
      const { from } = this.now;
      const args = this.listOf();
      this.want("=>");
      const body = this.expression();
      out.push({ args, body, from, to: this.want(";").to });
    }
    return out;
  }
  // TRLC-LINKS: REQ-SND-966
  private repeat(from: number, kind: string): Tree {
    return this.bracketed(from, () => {
      const v = this.wantKind("name").text;
      this.want(",");
      const n = this.joined(1, false);
      this.want(",");
      return { t: "repeat", kind, v, n, body: this.expression() };
    });
  }
  // TRLC-LINKS: REQ-SND-966
  private bracketed(from: number, read: () => Form): Tree {
    const form = this.inside("(", read);
    return this.made(from, form);
  }
  // TRLC-LINKS: REQ-SND-966
  private control(from: number, kind: string): Tree {
    return this.bracketed(from, () => {
      const label = this.wantKind("string").text.slice(1, -1);
      const args = Array.from({ length: CONTROLS[kind] }, () => this.nextValue());
      return { t: "control", kind, label, args };
    });
  }
  // TRLC-LINKS: REQ-SND-966
  private nextValue(): Tree {
    this.want(",");
    return this.joined(1, false);
  }
  // TRLC-LINKS: REQ-SND-966
  private group(from: number, kind: string): Tree {
    return this.bracketed(from, () => {
      const label = this.wantKind("string").text.slice(1, -1);
      this.want(",");
      return { t: "group", kind, label, a: this.expression() };
    });
  }
  /** Everything up to the bracket that closes it, taken as it is. */
  // TRLC-LINKS: REQ-SND-966
  private closed(open: string, kind: string, from = this.now.from): Tree {
    this.want(open);
    for (let depth = 1; depth > 0; ) {
      if (this.now.kind === "end") this.fail(ENDS[open]);
      const { text, kind: k } = this.take();
      if (k === "sign" && text in ENDS) depth++;
      if (k === "sign" && Object.values(ENDS).includes(text)) depth--;
    }
    return this.made(from, { t: "closed", kind });
  }
}
const WORDS = new Set([...REPEATS, ...GROUPS, ...COUNTS, ...Object.keys(CONTROLS), ...Object.keys(CLOSED)]);
/** Words with a meaning of their own: a minus in front of them is a part and not a sign. */
// TRLC-LINKS: REQ-SND-966
function isWord(text: string): boolean {
  return WORDS.has(text);
}
// TRLC-LINKS: REQ-SND-966
export function parse(text: string): Program {
  return { text, body: new Reader(text).statements("") };
}
// TRLC-LINKS: REQ-SND-966
export function parseExpression(text: string): Tree {
  const { body } = parse(`x = ${text}\n;`);
  return (body[0] as Definition).body;
}
