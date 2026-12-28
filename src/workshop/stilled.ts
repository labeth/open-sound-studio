// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What moves a number is taken away again: the number, or the knob, stands where it stood before.
import { commentAbove } from "./comment.ts";
import { above, type Change, nameFor } from "./edit.ts";
import { WAYS } from "./movers.ts";
import { knobIn } from "./numbers.ts";
import { allDefinitions } from "./probe.ts";
import { type Definition, everyPart, type Place, type Program, type Tree } from "./tree.ts";

const STOOD = /It stood at (-?[\d.]*\d)/;
const MOVES = /moves “([^”]+)”/;
/** The name of what is moved. */
// TRLC-LINKS: REQ-SND-961
export function movedName(text: string, d: Definition): string {
  return MOVES.exec(commentAbove(text, d.from))?.[1] ?? "this";
}
interface Scope {
  text: string;
  all: Definition[];
}
/** Where the text names the definition, each with what it is handed. */
// TRLC-LINKS: REQ-SND-961
function usesOf(d: Definition, all: Definition[]): Place[] {
  const parts = all.filter((x) => x !== d).flatMap((x) => everyPart(x.body));
  const calls = parts.filter((x) => x.t === "call" && x.f.t === "name" && x.f.text === d.name);
  const names = parts.filter((x) => x.t === "name" && x.text === d.name);
  const alone = names.filter((n) => !calls.some((c) => c.from <= n.from && n.to <= c.to));
  return [...new Map([...calls, ...alone].map((x) => [x.from, x])).values()];
}
/** Whether the first bracket of a text is closed by its last one. */
// TRLC-LINKS: REQ-SND-961
function isWrapped(code: string): boolean {
  if (!code.startsWith("(")) return false;
  let open = 0;
  const end = [...code].findIndex((c) => {
    open += Number(c === "(") - Number(c === ")");
    return open === 0;
  });
  return end === code.length - 1;
}
const rowIn = (d: Definition): Tree => (d.body.t === "with" ? d.body.a : d.body);
const FED = "sound : ";
/** Whether a part uses what comes into it only for this, but for the beginning of its row. */
// TRLC-LINKS: REQ-SND-961
function isOnlyFor(uses: Place[], part: Definition): boolean {
  const named = everyPart(part.body).filter((x) => x.t === "name" && x.text === "sound");
  const others = named.filter((x) => !uses.some((u) => holds(u, x)));
  return new Set(others.map((x) => x.from)).size === 1;
}
const TOLD = "(sound)";
/** A part that was told what comes into it only for this is as it was: `part(sound) = sound : …;` is `part = …;`. */
// TRLC-LINKS: REQ-SND-961
function untold(uses: Place[], { text, all }: Scope): Change[] {
  const nameEnd = (d: Definition) => d.from + d.name.length;
  const part = all.find((d) => text.startsWith(TOLD, nameEnd(d)) && uses.every((u) => holds(d, u)));
  if (!part || !isOnlyFor(uses, part)) return [];
  const row = rowIn(part);
  if (!text.startsWith(FED, row.from)) return [];
  const start = row.from + FED.length;
  const bracket = Number(isWrapped(text.slice(start, row.to)));
  return [
    { from: nameEnd(part), to: nameEnd(part) + TOLD.length, insert: "" },
    { from: row.from, to: start + bracket, insert: "" },
    { from: row.to - bracket, to: row.to, insert: "" },
  ];
}
const holds = (d: Place, u: Place) => d.from <= u.from && u.to <= d.to;
interface Rest {
  /** What stands in the place of the mover. */
  use: string;
  /** The knob in a line of its own, when it has none any more. */
  line: string;
  /** Where it stands again, when it is a number. */
  at: string | null;
}
/** What was there before: the number that the comment remembers, or the knob that set one of the two ends. */
// TRLC-LINKS: REQ-SND-961
function restOf(d: Definition, { text, all }: Scope): Rest | null {
  const low = d.body.t === "with" && d.body.defs.find((x) => x.name === "low_end");
  if (!low) return null;
  const code = text.slice(low.body.from, low.body.to);
  if (!knobIn(low.body)) {
    const at = STOOD.exec(commentAbove(text, d.from))?.[1] ?? code;
    return { use: at, line: "", at };
  }
  const row = rowIn(d);
  const way = text.slice(row.from, row.to);
  const knob = WAYS.flatMap((w) => [`(${w})`, w]).reduce((t, w) => t.replace(w, () => code), way);
  const there = all.find((x) => !holds(d, x) && text.slice(x.body.from, x.body.to) === knob);
  if (there) return { use: there.name, line: "", at: null };
  const use = nameFor(movedName(text, d), all);
  return { use, line: `// A knob on the unit.\n${use} = ${knob};\n\n`, at: null };
}
export interface Stilled {
  changes: Change[];
  says: string;
}
/** The program without a definition that moves a number; null when it does not look as this page writes it. */
// TRLC-LINKS: REQ-SND-961
export function stilled(d: Definition, program: Program): Stilled | null {
  const { text } = program;
  const s = { text, all: allDefinitions(program) };
  const rest = restOf(d, s);
  if (!rest) return null;
  const uses = usesOf(d, s.all);
  const gap = /^;?[ \t]*(\n\n?)?/.exec(text.slice(d.to))![0].length;
  const name = movedName(text, d);
  return {
    changes: [
      { from: above(text, d), to: d.to + gap, insert: rest.line },
      ...uses.map((u) => ({ from: u.from, to: u.to, insert: rest.use })),
      ...untold(uses, s),
    ],
    says: rest.at
      ? `“${name}” stands still again, at ${rest.at}.`
      : `“${name}” is moved by nothing but its knob again.`,
  };
}
