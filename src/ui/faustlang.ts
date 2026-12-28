// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Colours for Faust source.
import { HighlightStyle, StreamLanguage, type StringStream } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

const words = (s: string): ReadonlySet<string> => new Set(s.split(" "));
/** Kinds of names; the first set that holds a name decides. */
const NAMES: [ReadonlySet<string>, string][] = [
  [words("_"), "atom"],
  [words("hslider vslider nentry button checkbox hbargraph vbargraph hgroup vgroup tgroup soundfile"), "typeName"],
  [
    words(
      "import declare with letrec library component environment case process effect par seq sum prod waveform route ffunction fconstant fvariable singleprecision doubleprecision where",
    ),
    "keyword",
  ],
  [
    words(
      "mem prefix int float rdtable rwtable select2 select3 attach enable control acos asin atan atan2 cos sin tan exp log log10 pow sqrt abs min max fmod remainder floor ceil rint round inputs outputs xor lowest highest assertbounds",
    ),
    "variableName.standard",
  ],
];
// TRLC-LINKS: REQ-SND-702
function nameKind(s: StringStream): string {
  const known = NAMES.find(([set]) => set.has(s.current()))?.[1];
  if (known) return known;
  if (s.peek() === "." && s.current().length === 2) return "namespace";
  return s.string.slice(0, s.start).trim() === "" ? "variableName.definition" : "variableName";
}
const TOKENS: [RegExp, string | ((s: StringStream) => string)][] = [
  [/^\/\/.*/, "comment"],
  [/^"(?:[^"\\]|\\.)*"?/, "string"],
  [/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?f?/, "number"],
  [/^[A-Za-z_]\w*/, nameKind],
  [/^(?:<:|:>|~|:|,|!|@|'|\\|=>|=)/, "operator"],
];
interface Place {
  /** Inside a comment that goes on over lines. */
  block: boolean;
}
// TRLC-LINKS: REQ-SND-702
function comment(s: StringStream, p: Place): string {
  p.block = !s.skipTo("*/");
  if (p.block) s.skipToEnd();
  else s.match("*/");
  return "comment";
}
// TRLC-LINKS: REQ-SND-702
export function token(s: StringStream, p: Place): string | null {
  if (p.block || s.match("/*")) return comment(s, p);
  if (s.eatSpace()) return null;
  for (const [re, kind] of TOKENS) if (s.match(re)) return typeof kind === "string" ? kind : kind(s);
  s.next();
  return null;
}
export const faust = StreamLanguage.define<Place>({
  name: "faust",
  startState: () => ({ block: false }),
  token,
  languageData: {
    commentTokens: { line: "//", block: { open: "/*", close: "*/" } },
    closeBrackets: { brackets: ["(", "{", "[", '"'] },
  },
});
export const look = HighlightStyle.define([
  { tag: t.comment, color: "var(--ink3)", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.modifier], color: "var(--ink)", fontWeight: "700" },
  { tag: t.typeName, color: "var(--ct)", fontWeight: "600" },
  { tag: t.string, color: "var(--ct)" },
  { tag: [t.number, t.bool], color: "var(--ink)" },
  { tag: t.definition(t.variableName), color: "var(--ink)", fontWeight: "600" },
  { tag: [t.namespace, t.standard(t.variableName)], color: "var(--ink2)" },
  { tag: t.operator, color: "var(--ink2)" },
  { tag: t.atom, color: "var(--ct)", fontWeight: "700" },
]);
