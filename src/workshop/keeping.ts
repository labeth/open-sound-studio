// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// A part of the open sound as the player keeps it, with all that it needs, so that it can stand in any other sound.
import type { SourceFile } from "../lib/bundle.ts";
import { MOST, type Texts } from "../lib/partfile.ts";
import { saidOf, titleOf } from "./comment.ts";
import { above, type Change, changed, written } from "./edit.ts";
import { labelOf } from "./figure.ts";
import { type Files, lift, sourceOf } from "./lift.ts";
import { parse } from "./parse.ts";
import { allDefinitions } from "./probe.ts";
import { BORROWED } from "./shelf.ts";
import { type Definition, definitionsOf, everyPart, type Program } from "./tree.ts";

/** What is said of the open sound at its head. */
export interface Of {
  title: string;
  author: string;
  license: string;
}
export interface Keeping {
  program: Program;
  files: Files;
  /** The files that the open sound brings with it. */
  own: SourceFile[];
  /** How its knobs stand, by their names. */
  values: Record<string, number>;
  of: Of;
}
/** The program with each knob beginning where it stands now. */
// TRLC-LINKS: REQ-SND-987
function asItStands({ program, values }: Keeping): Program {
  const controls = definitionsOf(program.body)
    .flatMap((d) => everyPart(d.body))
    .flatMap((x) => (x.t === "control" ? [x] : []));
  const list = controls.flatMap((c): Change[] => {
    const [def, v] = [c.args[0], values[labelOf(c.label)]];
    return def && v !== undefined ? [{ from: def.from, to: def.to, insert: written(v) }] : [];
  });
  return list.length ? parse(changed(program.text, list)) : program;
}
const FROM = /^ *\/\/ From “/m;
const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
/** The files of the sound that a text names, and those that these name. */
// TRLC-LINKS: REQ-SND-992
function filesFor(text: string, own: SourceFile[]): SourceFile[] {
  const found = new Set<SourceFile>();
  const follow = (t: string): void => {
    for (const f of own.filter((x) => t.includes(`"${x.name}"`) && !found.has(x))) {
      found.add(f);
      follow(f.text);
    }
  };
  follow(text);
  return [...found];
}
/** What is kept of a definition. Its knobs become numbers; a part that was borrowed keeps the name of its origin. */
// TRLC-LINKS: REQ-SND-987, REQ-SND-990
export function kept(name: string, k: Keeping): Texts {
  const p = asItStands(k);
  const all = allDefinitions(p);
  const d = all.find((x) => x.name === name)!;
  const title = cut(titleOf(name, { text: p.text, definitions: all }), MOST.title);
  const origin = p.text
    .slice(above(p.text, d), d.from)
    .split("\n")
    .find((l) => FROM.test(l));
  const says = saidOf(p.text, d).replace(/ ?From “.*$/s, "");
  const { code } = lift(d, sourceOf(p, k.files), { name: BORROWED, lanes: null });
  const from =
    origin?.trim() ?? `// From “${k.of.title}” by ${k.of.author || "somebody"}, ${k.of.license || "no licence"}.`;
  const text = `// "${title}": ${says}\n${from}\n${code}\n`;
  return {
    ...{ title, says: cut(says, MOST.says), text, files: filesFor(text, k.own) },
    ...{ author: cut(k.of.author, MOST.author), license: cut(k.of.license, MOST.license) },
  };
}
/** Whether a definition can be kept: a function that is handed something is no part of its own. */
export const canKeep = (d: Definition) => !d.params.length;
/** The text of a part from a file says where it is from, also when its maker has left that out. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-991
export function withOrigin({
  text,
  title,
  author,
  license,
}: Pick<Texts, "text" | "title" | "author" | "license">): string {
  if (FROM.test(text)) return text;
  const { from } = definitionsOf(parse(text).body)[0];
  const starts = !from || text[from - 1] === "\n";
  const line = `${starts ? "" : "\n"}// From “${title}” by ${author || "somebody"}, ${license || "no licence"}.\n`;
  return `${text.slice(0, from)}${line}${text.slice(from)}`;
}
