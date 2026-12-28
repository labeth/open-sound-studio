// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the Faust compiler says, in the words of someone who makes sounds.

type Words = [says: RegExp, words: (m: string[]) => string];
/** The names that the compiler's own grammar gives to signs and words; most words are called as they are written. */
const WRITTEN: Record<string, string> = {
  ...{ ENDDEF: ";", DEF: "=", PAR: ",", SEQ: ":", SPLIT: "<:", MIX: ":>", REC: "~", WIRE: "_", CUT: "!", DOT: "." },
  ...{ LPAR: "(", RPAR: ")", LBRAQ: "{", RBRAQ: "}", LCROC: "[", RCROC: "]", LAMBDA: "\\", ARROW: "=>", LAPPLY: "->" },
  ...{ ADD: "+", SUB: "-", MUL: "*", DIV: "/", MOD: "%", POWOP: "^", POWFUN: "pow", FDELAY: "@", DELAY1: "'" },
  ...{ LT: "<", LE: "<=", GT: ">", GE: ">=", EQ: "==", NE: "!=", AND: "&", OR: "|", LSH: "<<", RSH: ">>" },
  ...{ ISEQ: "seq", IPAR: "par", ISUM: "sum", IPROD: "prod", INTCAST: "int", FLOATCAST: "float", NOTYPECAST: "any" },
  ...{ RDTBL: "rdtable", RWTBL: "rwtable" },
};
const TOKENS: Record<string, string> = {
  IDENT: "A name",
  STRING: "A text",
  INT: "A number",
  FLOAT: "A number",
  EXTRA: "A sign that Faust does not know",
  $end: "The end of the code",
};
// TRLC-LINKS: REQ-SND-702
function written(token: string): string {
  return TOKENS[token] ?? `“${WRITTEN[token] ?? token.toLowerCase()}”`;
}
// TRLC-LINKS: REQ-SND-702
function signals(n: string): string {
  return n === "1" ? "1 signal" : `${n} signals`;
}
const COUNTS = String.raw`[\s\S]*?outputs \[(\d+)\][\s\S]*?inputs \[(\d+)\]`;
const WORDS: Words[] = [
  [
    /^undefined symbol : process$/,
    () => "process is not defined. Every sound needs a line that starts with process = and ends with a semicolon.",
  ],
  [
    /^undefined symbol : (\w+)/,
    ([, name]) =>
      `${name} is not defined. Check the spelling, or the prefix of the library (fi. for filters, os. for oscillators).`,
  ],
  [
    new RegExp(`^sequential composition${COUNTS}`),
    ([, a, b]) => `The left side of “:” gives ${signals(a)}, and the right side takes ${b}. The two have to be equal.`,
  ],
  [
    new RegExp(`^split composition${COUNTS}`),
    ([, a, b]) =>
      `The left side of “<:” gives ${signals(a)}, and the right side takes ${b}, which has to be a multiple of it.`,
  ],
  [
    new RegExp(`^merge composition${COUNTS}`),
    ([, a, b]) =>
      `The left side of “:>” gives ${signals(a)}, which has to be a multiple of the ${b} that the right side takes.`,
  ],
  [
    new RegExp(`^recursive composition${COUNTS}`),
    ([, a, b]) =>
      `The feedback after “~” takes ${signals(b)}, and the left side gives only ${a}. It must not give back more than the left side takes.`,
  ],
  [/^unable to open file (\S+)/, ([, file]) => `There is no library ${file}.`],
  [/^(?:division|%) by 0 in (.*)/, () => "Division by zero: what stands after “/” or “%” is 0 here."],
  [
    /^possible negative values of/,
    () => "The time of a delay (@) could become negative. Keep it at 0 or above with max(0).",
  ],
  [
    /^init = (\S+) outside of \[(\S+) (\S+)\] range in '\w+\("([^"]*)"/,
    ([, at, lo, hi, name]) =>
      `The control “${name}” starts at ${at}, which is outside of its range from ${lo} to ${hi}.`,
  ],
  [
    /^not a constant expression/,
    () => "A number is needed here that is known before the sound runs, such as the count of par, seq or sum.",
  ],
  [/endless evaluation cycle/, () => "A definition uses itself without an end. For feedback write “~”."],
  [
    /^syntax error, unexpected ([^\s,]+)/,
    ([, token]) => `${written(token)} does not fit here. Something may be missing before it.`,
  ],
];
/** The message in plain words, or as it is when nobody has met it yet. */
// TRLC-LINKS: REQ-SND-702
export function inWords(message: string): string {
  const said = message.replace(/^\?+, line 0: /, "");
  for (const [says, words] of WORDS) {
    const m = says.exec(said);
    if (m) return words(m);
  }
  return said;
}
/** Lines without comments, so that only code is looked at. */
// TRLC-LINKS: REQ-SND-702
function codeLines(source: string): string[] {
  const blank = (c: string) => c.replace(/[^\n]/g, "");
  return source
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, blank)
    .split("\n")
    .map((l) => l.trimEnd());
}
/** The line whose end lacks a semicolon, when that is why the next one, or the end, came as a surprise. */
// TRLC-LINKS: REQ-SND-702
export function unfinishedLine(source: string, line: number, message: string): number | null {
  if (!/unexpected (IDENT|\$end)/.test(message)) return null;
  const before = codeLines(source).slice(0, line - 1);
  const last = before.findLastIndex((l) => l !== "");
  return last < 0 || before[last].endsWith(";") ? null : last + 1;
}
/** The line that imports a library that is not there. */
// TRLC-LINKS: REQ-SND-702
export function importLine(source: string, message: string): number | null {
  const file = /^unable to open file (\S+)/.exec(message)?.[1];
  const at = file ? source.split("\n").findIndex((l) => l.includes(`"${file}"`)) : -1;
  return at < 0 ? null : at + 1;
}
export interface Definition {
  name: string;
  line: number;
  text: string;
}
/** The definitions of a source; each reaches to the next. */
// TRLC-LINKS: REQ-SND-702
export function definitions(source: string): Definition[] {
  const lines = codeLines(source);
  const starts = lines.flatMap((l, i) => {
    const name = /^([A-Za-z_]\w*)\s*(\([^)]*\))?\s*=/.exec(l)?.[1];
    return name ? [{ name, line: i + 1 }] : [];
  });
  return starts.map((s, i) => ({
    ...s,
    text: lines.slice(s.line - 1, (starts[i + 1]?.line ?? Infinity) - 1).join("\n"),
  }));
}
/** The definition with the fault: it has it, and none of those that it uses has. */
// TRLC-LINKS: REQ-SND-702
export function origin(all: Definition[], hasFault: (name: string) => boolean): Definition | undefined {
  const faulty = all.filter((d) => hasFault(d.name));
  const uses = (d: Definition, x: Definition) => x !== d && new RegExp(`\\b${x.name}\\b`).test(d.text);
  return faulty.find((d) => !faulty.some((x) => uses(d, x)));
}
