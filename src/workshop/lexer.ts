// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The words of a Faust text, each with its place, so that a picture of it can mark and change the text.
export type Kind = "name" | "number" | "string" | "sign" | "end";
export interface Token {
  kind: Kind;
  text: string;
  from: number;
  to: number;
}
/** The text cannot be read; `at` is where. */
export class SyntaxFault extends Error {
  readonly at: number;
  // TRLC-LINKS: REQ-SND-966
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}
// (a comment ends where it ends for Faust, at an old line end too: what stands behind it is a part of the program)
const SPACE = /(?:\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|<mdoc>[\s\S]*?<\/mdoc>)*/y;
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?f?/y;
const NAME = /(?:::)?_*[A-Za-z]\w*(?:::_*[A-Za-z]\w*)*/y;
const STRING = /"[^"]*"/y;
const SIGN = /<:|:>|\+>|<<|>>|<=|>=|==|!=|=>|->|[-+*/%^@'&|<>=:,~_!;(){}[\]\\.]/y;
const WORDS: [Kind, RegExp][] = [
  ["number", NUMBER],
  ["name", NAME],
  ["string", STRING],
  ["sign", SIGN],
];
// TRLC-LINKS: REQ-SND-966
function match(r: RegExp, text: string, at: number): string | null {
  r.lastIndex = at;
  return r.exec(text)?.[0] ?? null;
}
// TRLC-LINKS: REQ-SND-966
function next(text: string, from: number): Token {
  if (from >= text.length) return { kind: "end", text: "", from, to: from };
  for (const [kind, r] of WORDS) {
    const word = match(r, text, from);
    if (word) return { kind, text: word, from, to: from + word.length };
  }
  throw new SyntaxFault(`Faust does not know the sign ${text[from]}.`, from);
}
// TRLC-LINKS: REQ-SND-966
export function lex(text: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  do {
    at += match(SPACE, text, at)!.length;
    out.push(next(text, at));
    at = out.at(-1)!.to;
  } while (out.at(-1)!.kind !== "end");
  return out;
}
