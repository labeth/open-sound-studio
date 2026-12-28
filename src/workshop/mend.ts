// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The mistakes that everybody makes, and for each the smallest change that may mend it. Whether it does is for
// the compiler to say: see mending.ts.
import type { Diagnostic } from "../lib/diagnostics.ts";
import type { Change } from "./edit.ts";
import { SyntaxFault } from "./lexer.ts";
import { parse } from "./parse.ts";

export interface Mend {
  /** What is wrong, in one sentence. */
  wrong: string;
  /** What the button does. */
  does: string;
  changes: Change[];
}
interface Ill {
  text: string;
  /** Where the text cannot be read. */
  at: number | null;
  /** What the compiler says. */
  first: Diagnostic | undefined;
  /** The names of all functions of the libraries. */
  library: string[];
}
// TRLC-LINKS: REQ-SND-956
function faultIn(text: string): number | null {
  try {
    parse(text);
    return null;
  } catch (e) {
    if (e instanceof SyntaxFault) return e.at;
    throw e;
  }
}
const SIGNS: Record<string, string> = {
  "“": '"',
  "”": '"',
  "„": '"',
  "–": "-",
  "—": "-",
  "×": "*",
  "·": "*",
  "÷": "/",
};
/** A sign that a keyboard or a text program puts in place of the plain one. */
// TRLC-LINKS: REQ-SND-956
function wrongSign({ text, at }: Ill): Mend[] {
  const sign = at === null ? "" : text[at];
  const plain = SIGNS[sign];
  if (!plain) return [];
  const all = [...text.matchAll(new RegExp(sign === "“" || sign === "”" || sign === "„" ? "[“”„]" : sign, "g"))];
  return [
    {
      wrong: `Faust does not know the sign ${sign}.`,
      does: `Write ${plain} in its place`,
      changes: all.map(({ index }) => ({ from: index, to: index + 1, insert: plain })),
    },
  ];
}
/** The end of the last word before a place. */
// TRLC-LINKS: REQ-SND-956
function wordBefore(text: string, at: number): number {
  const code = text.slice(0, at).replace(/\/\/[^\n]*/g, (c) => " ".repeat(c.length));
  return code.trimEnd().length;
}
const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;
// TRLC-LINKS: REQ-SND-956
function missingSemicolon({ text, at }: Ill): Mend[] {
  if (at === null) return [];
  const end = wordBefore(text, at);
  if (end === 0 || text[end - 1] === ";") return [];
  const wrong = `Line ${lineOf(text, end)} has no end. Every definition ends with a semicolon.`;
  return [{ wrong, does: "Put the semicolon there", changes: [{ from: end, to: end, insert: ";" }] }];
}
const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
/** The brackets that are open at a place. */
// TRLC-LINKS: REQ-SND-956
function openAt(text: string, to: number): string[] {
  const open: string[] = [];
  const code = text.slice(0, to).replace(/\/\/[^\n]*|"[^"\n]*"/g, "");
  for (const c of code) {
    if (PAIRS[c]) open.push(c);
    else if (c === PAIRS[open.at(-1) ?? ""]) open.pop();
  }
  return open;
}
// TRLC-LINKS: REQ-SND-956
function brackets({ text, at }: Ill): Mend[] {
  if (at === null) return [];
  const missing = openAt(text, at)
    .reverse()
    .map((c) => PAIRS[c])
    .join("");
  const end = wordBefore(text, at);
  const line = lineOf(text, end);
  if (missing) {
    const wrong = `A bracket is opened in line ${line} and not closed.`;
    const close = (insert: string): Mend => ({
      wrong,
      does: `Close it with ${missing}`,
      changes: [{ from: end, to: end, insert }],
    });
    return [close(missing), close(`${missing};`)];
  }
  if (!Object.values(PAIRS).includes(text[at])) return [];
  const wrong = `There is one ${text[at]} too many in line ${line}.`;
  return [{ wrong, does: "Take it away", changes: [{ from: at, to: at + 1, insert: "" }] }];
}
/** 0,5 for a half: in a program the comma stands between two things. */
// TRLC-LINKS: REQ-SND-956
function decimalComma({ text }: Ill): Mend[] {
  return [...text.matchAll(/(?<![\w.,])(\d+),(\d+)(?![\w.,])/g)].map(([was, a, b], i, all) => ({
    wrong: `${was} means two numbers here. A part of one is written with a point.`,
    does: `Write ${a}.${b}`,
    changes: [{ from: all[i].index + a.length, to: all[i].index + a.length + 1, insert: "." }],
  }));
}
/** How many letters have to be changed, added or taken away. */
// TRLC-LINKS: REQ-SND-956
export function lettersApart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}
// TRLC-LINKS: REQ-SND-956
function near(name: string, all: string[]): string[] {
  const most = name.length < 4 ? 1 : 2;
  const by = all.map((x) => ({ x, n: lettersApart(name.toLowerCase(), x.toLowerCase()) }));
  return by
    .filter(({ x, n }) => n <= most && x !== name)
    .sort((a, b) => a.n - b.n)
    .slice(0, 3)
    .map(({ x }) => x);
}
const NAME = /[A-Za-z_]\w*/g;
/** Every place where a word stands that is no part of a longer name. */
// TRLC-LINKS: REQ-SND-956
function placesOf(text: string, name: string): { from: number; to: number }[] {
  const all = [...text.matchAll(new RegExp(`(?<![\\w.])${name.replace(".", "\\.")}(?!\\w)`, "g"))];
  return all.map(({ index }) => ({ from: index, to: index + name.length }));
}
// TRLC-LINKS: REQ-SND-956
function instead(ill: Ill, name: string, by: string): Mend {
  return {
    wrong: `Nothing is called ${name}.`,
    does: `Write ${by}`,
    changes: placesOf(ill.text, name).map((p) => ({ ...p, insert: by })),
  };
}
const IMPORT = 'import("stdfaust.lib");\n';
/** A name that nobody has defined: misspelt, without the letters of its library, or its library is not there. */
// TRLC-LINKS: REQ-SND-956
function unknownName(ill: Ill): Mend[] {
  const name = /^(\w+) is not defined/.exec(ill.first?.message ?? "")?.[1];
  if (!name || name === "process") return [];
  const used = [...ill.text.matchAll(new RegExp(`(?<![\\w.])${name}\\.\\w+`, "g"))].map(([x]) => x);
  if (used.length && !ill.text.includes("stdfaust.lib"))
    return [
      {
        wrong: `${name} is a library, and the program does not fetch the libraries.`,
        does: "Fetch them in the first line",
        changes: [{ from: 0, to: 0, insert: IMPORT }],
      },
    ];
  const own = [...new Set(ill.text.match(NAME))];
  const short = ill.library.filter((f) => f.split(".")[1] === name);
  return [...short, ...near(name, own)].map((by) => instead(ill, name, by));
}
/** fi.lowpas: the library is known, and the name in it is not. */
// TRLC-LINKS: REQ-SND-956
function unknownInLibrary(ill: Ill): Mend[] {
  const known = new Set(ill.library);
  const kinds = new Set(ill.library.map((f) => f.split(".")[0]));
  const used = [...new Set(ill.text.match(/(?<![\w.])[a-z]{2}\.\w+/g))];
  const wrong = used.filter((x) => kinds.has(x.split(".")[0]) && !known.has(x));
  return wrong.flatMap((x) => {
    const same = ill.library.filter((f) => f.startsWith(`${x.split(".")[0]}.`));
    return near(x, same).map((by) => instead(ill, x, by));
  });
}
/** Every sound needs a line that says what comes out. */
// TRLC-LINKS: REQ-SND-956
function noProcess(ill: Ill): Mend[] {
  if (!/^process is not defined/.test(ill.first?.message ?? "")) return [];
  const names = [...ill.text.matchAll(/^([A-Za-z_]\w*)\s*=/gm)].map((m) => m[1]);
  const meant = names.find((n) => lettersApart(n.toLowerCase(), "process") <= 2);
  if (meant) return [{ ...instead(ill, meant, "process"), wrong: `The line ${meant} = … has to be called process.` }];
  const last = names.at(-1);
  const line = `\nprocess = ${last};\n`;
  const end = ill.text.length;
  const wrong = "Nothing says yet what comes out of the sound. That is the line process = …";
  return last ? [{ wrong, does: `Write ${line.trim()}`, changes: [{ from: end, to: end, insert: line }] }] : [];
}
const RULES = [wrongSign, missingSemicolon, brackets, decimalComma, noProcess, unknownName, unknownInLibrary];
const MOST = 12;
/** What might mend a text, the likeliest first. */
// TRLC-LINKS: REQ-SND-956
export function mendsFor(text: string, first: Diagnostic | undefined, library: string[]): Mend[] {
  const ill: Ill = { text, at: faultIn(text), first, library };
  return RULES.flatMap((r) => r(ill)).slice(0, MOST);
}
