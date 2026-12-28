// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Which definition each name of a program means, by Faust's own rule: the nearest one around it.
import { type Definition, definitionsOf, type Program, type Tree, within } from "./tree.ts";

export type Meaning =
  | { t: "definition"; d: Definition }
  /** What a definition is handed in brackets. */
  | { t: "handed"; by: Definition; nth: number }
  /** A name inside a function, a rule or a repetition. */
  | { t: "own" };
type Scope = { names: Map<string, Meaning>; up: Scope | null };
export interface Meanings {
  /** What a name means; nothing for one that only the standard libraries know. */
  of: Map<Tree, Meaning>;
  /** The definition around another one; nothing at the top. */
  around: Map<Definition, Definition>;
  /** All that stand beside a definition under the same name: its rules. */
  rules: Map<Definition, Definition[]>;
}
// TRLC-LINKS: REQ-SND-966
function found(name: string, s: Scope | null): Meaning | undefined {
  return s ? (s.names.get(name) ?? found(name, s.up)) : undefined;
}
// TRLC-LINKS: REQ-SND-966
function known(defs: Definition[], up: Scope | null): Scope {
  return { names: new Map(defs.map((d) => [d.name, { t: "definition", d }])), up };
}
// TRLC-LINKS: REQ-SND-966
function own(names: string[], up: Scope): Scope {
  return { names: new Map(names.map((n) => [n, { t: "own" }])), up };
}
const namesIn = (x: Tree): string[] => (x.t === "name" ? [x.text] : within(x).flatMap(namesIn));

class Walk implements Meanings {
  readonly of = new Map<Tree, Meaning>();
  readonly around = new Map<Definition, Definition>();
  readonly rules = new Map<Definition, Definition[]>();
  // TRLC-LINKS: REQ-SND-966
  beside(all: Definition[]): void {
    for (const d of all)
      this.rules.set(
        d,
        all.filter((o) => o.name === d.name),
      );
  }
  // TRLC-LINKS: REQ-SND-966
  definition(d: Definition, s: Scope, owner?: Definition): void {
    if (owner) this.around.set(d, owner);
    const names = d.params.flatMap((p, nth): [string, Meaning][] =>
      p.t === "name" ? [[p.text, { t: "handed", by: d, nth }]] : [],
    );
    this.tree(d.body, { names: new Map(names), up: s }, d);
  }
  // TRLC-LINKS: REQ-SND-966
  private inner(x: Tree, s: Scope, owner: Definition): Scope {
    if (x.t === "with") {
      const all = [...x.again, ...x.defs];
      const mine = known(all, s);
      this.beside(all);
      for (const d of all) this.definition(d, mine, owner);
      return mine;
    }
    if (x.t === "function") return own(x.params, s);
    return x.t === "repeat" ? own([x.v], s) : s;
  }
  // TRLC-LINKS: REQ-SND-966
  tree(x: Tree, s: Scope, owner: Definition): void {
    const mine = this.inner(x, s, owner);
    if (x.t === "name") {
      const m = found(x.text, s);
      if (m) this.of.set(x, m);
    } else if (x.t === "with") this.tree(x.a, mine, owner);
    else if (x.t === "cases") for (const r of x.rules) this.tree(r.body, own(r.args.flatMap(namesIn), s), owner);
    else for (const y of within(x)) this.tree(y, mine, owner);
  }
}
// TRLC-LINKS: REQ-SND-966
export function meaningsOf(p: Program): Meanings {
  const w = new Walk();
  const top = definitionsOf(p.body);
  const s = known(top, null);
  w.beside(top);
  for (const d of top) w.definition(d, s);
  return w;
}
