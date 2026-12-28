// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Writes a program again with every bracket in place, so that the compiler can judge how it was read.
import type { Definition, Statement, Tree } from "../../src/workshop/tree.ts";

type As<T extends Tree["t"]> = Tree & { t: T };
class Writer {
  private readonly text: string;
  // TRLC-LINKS: REQ-SND-966
  constructor(text: string) {
    this.text = text;
  }
  // TRLC-LINKS: REQ-SND-966
  private raw(x: { from: number; to: number }): string {
    return this.text.slice(x.from, x.to);
  }
  // TRLC-LINKS: REQ-SND-966
  private definition(d: Definition): string {
    const given = d.params.length ? `(${d.params.map((y) => this.raw(y)).join(", ")})` : "";
    return `${d.name}${given} = ${this.part(d.body)};`;
  }
  // TRLC-LINKS: REQ-SND-966
  private all(l: Definition[], before = ""): string {
    return l.map((d) => before + this.definition(d)).join(" ");
  }
  // TRLC-LINKS: REQ-SND-966
  private with(x: As<"with">): string {
    const again = `${this.all(x.again, "'")}${x.defs.length ? ` where ${this.all(x.defs)}` : ""}`;
    return x.again.length
      ? `(${this.part(x.a)} letrec { ${again} })`
      : `(${this.part(x.a)} with { ${this.all(x.defs)} })`;
  }
  // TRLC-LINKS: REQ-SND-966
  private cases(x: As<"cases">): string {
    const rules = x.rules.map((r) => `(${r.args.map((y) => this.raw(y)).join(", ")}) => ${this.part(r.body)};`);
    return `case { ${rules.join(" ")} }`;
  }
  private readonly forms: { [T in Tree["t"]]: (x: As<T>) => string } = {
    join: (x) => `(${this.part(x.a)} ${x.op} ${this.part(x.b)})`,
    infix: (x) => `(${this.part(x.a)} ${x.op} ${this.part(x.b)})`,
    before: (x) => `(${this.part(x.a)}')`,
    call: (x) => `(${this.part(x.f)}(${x.args.map((y) => this.part(y)).join(", ")}))`,
    member: (x) => `(${this.part(x.a)}.${x.name})`,
    changed: (x) => `(${this.part(x.a)}[${this.all(x.defs)}])`,
    with: (x) => this.with(x),
    name: (x) => x.text,
    sign: (x) => x.text,
    number: (x) => (x.text.startsWith("-") ? `(${x.text})` : x.text),
    minus: (x) => `(-${this.part(x.a)})`,
    function: (x) => `(\\(${x.params.join(", ")}).(${this.part(x.body)}))`,
    cases: (x) => this.cases(x),
    repeat: (x) => `${x.kind}(${x.v}, ${this.part(x.n)}, ${this.part(x.body)})`,
    count: (x) => `${x.kind}(${this.part(x.a)})`,
    control: (x) => `${x.kind}(${[`"${x.label}"`, ...x.args.map((y) => this.part(y))].join(", ")})`,
    group: (x) => `${x.kind}("${x.label}", ${this.part(x.a)})`,
    environment: (x) => `environment { ${this.program(x.body)} }`,
    brackets: (x) => `(${this.part(x.a)})`,
    closed: (x) => this.raw(x),
    bundle: (x) => this.raw(x),
  };
  // TRLC-LINKS: REQ-SND-966
  private part(x: Tree): string {
    return (this.forms[x.t] as (y: Tree) => string)(x);
  }
  // TRLC-LINKS: REQ-SND-966
  program(body: Statement[]): string {
    return body.map((s) => ("body" in s ? this.definition(s) : this.raw(s))).join("\n");
  }
}
// TRLC-LINKS: REQ-SND-966
export function bracketed(text: string, body: Statement[]): string {
  return new Writer(text).program(body);
}
