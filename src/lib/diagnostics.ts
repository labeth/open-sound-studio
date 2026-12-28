// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a compiler has to say about a source.
export interface Diagnostic {
  severity: "error" | "warning" | "info";
  /** From 1; 0 when the compiler gives no place. */
  line: number;
  col: number;
  message: string;
  /** The file of the bundle it is in; not given for the program itself. */
  file?: string;
}
// TRLC-LINKS: REQ-SND-702
export function errorOf(e: unknown): Diagnostic {
  return { severity: "error", line: 0, col: 0, message: messageOf(e) };
}
// TRLC-LINKS: REQ-SND-755
export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
// TRLC-LINKS: REQ-SND-702
export function hasErrors(l: Diagnostic[]): boolean {
  return l.some((d) => d.severity === "error");
}
/** The builder's words for a sound over a limit (soundc, limits), or null for anything else. */
// TRLC-LINKS: REQ-SND-729
export function overLimit(l: Diagnostic[]): string | null {
  return l.find((d) => d.severity === "error" && /: the limit is \d+/.test(d.message))?.message ?? null;
}
const STOPS =
  "The unit would stop for good at this sound, so it was not made. The fault is in the builder and not in your source: keep the source, and build it again with the next version of the studio.";
const GAVE_UP =
  "The check of its memory was not finished, because the sound is too long for it. It found no fault, but the sound may still use memory that is not its own.";
const LEAVES =
  "This line may go past the end of its array, into other data of the sound. Make sure that the index stays inside the array.";
/** What the builder's words mean for a player. */
const MEANS: [says: RegExp, words: string][] = [
  [/the compiler made code that stops the DSP/, STOPS],
  [/the check of its memory accesses gave up/, GAVE_UP],
  [/^may leave its array/, LEAVES],
];
/** `FILE:LINE:COL: ` in front of a message that has a place. */
const PLACE = /^[^:]*:\d+:(\d+:)? */;
/** The message without the place that is shown beside it; the program itself, `own`, is no file of the bundle. */
// TRLC-LINKS: REQ-SND-652, REQ-SND-702
function placed(d: Diagnostic, own: string): Diagnostic {
  if (!d.line) return d;
  const { file, ...rest } = { ...d, message: d.message.replace(PLACE, "") };
  return file && file !== own ? { ...rest, file } : rest;
}
/** What the builder says of the program in the file `own`, in words for the player. */
// TRLC-LINKS: REQ-SND-652, REQ-SND-729
export function forThePlayer(said: Diagnostic, own: string): Diagnostic {
  const d = placed(said, own);
  const known = MEANS.find(([says]) => says.test(d.message));
  return known ? { ...d, message: known[1] } : d;
}
