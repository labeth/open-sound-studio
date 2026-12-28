// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A source with the files it needs, in one text, as soundc writes it into a module: the program,
// then each file after a line `//@file NAME`. The standard Faust libraries are not part of it.

const MARK = "//@file ";
export interface SourceFile {
  name: string;
  text: string;
}
export interface Bundle {
  text: string;
  files: SourceFile[];
}
/** A bundle may come from anybody, so a name cannot point out of its place. */
const PLAIN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
// TRLC-LINKS: REQ-SND-727
export function parseBundle(bundle: string): Bundle {
  const [text, ...rest] = bundle.split(/^\/\/@file /m);
  const files = rest.map((part): SourceFile => {
    const end = part.indexOf("\n");
    const name = (end < 0 ? part : part.slice(0, end)).trim();
    if (!PLAIN.test(name)) throw new Error(`"${name}" is not the name of a file in a source.`);
    return { name, text: end < 0 ? "" : part.slice(end + 1) };
  });
  return { text, files };
}
// TRLC-LINKS: REQ-SND-727
export function writeBundle(b: Bundle): string {
  return b.files.reduce((s, f) => `${s}${s.endsWith("\n") ? "" : "\n"}${MARK}${f.name}\n${f.text}`, b.text);
}
/** One text of a bundle; the empty name is the program. */
// TRLC-LINKS: REQ-SND-727
export function fileOf(source: string, name: string): string {
  const b = parseBundle(source);
  return b.files.find((f) => f.name === name)?.text ?? b.text;
}
// TRLC-LINKS: REQ-SND-727
export function withFile(source: string, name: string, text: string): string {
  const b = parseBundle(source);
  return writeBundle(
    name ? { ...b, files: b.files.map((f) => (f.name === name ? { name, text } : f)) } : { ...b, text },
  );
}

/** The source with more files; one that is there already under that name stays. */
// TRLC-LINKS: REQ-SND-992
export function addFiles(source: string, files: readonly SourceFile[]): string {
  const b = parseBundle(source);
  const more = files.filter((f) => !b.files.some((x) => x.name === f.name));
  return more.length ? writeBundle({ ...b, files: [...b.files, ...more] }) : source;
}

/** The files a text names. */
// TRLC-LINKS: REQ-SND-726
function references(text: string): string[] {
  return [...text.matchAll(/(?:\b(?:import|library|component)\("|#include ")([^"]+)"/g)]
    .map((m) => m[1])
    .filter((n) => PLAIN.test(n));
}
/** Adds every file that is named and that `find` knows. */
// TRLC-LINKS: REQ-SND-726
export async function collect(source: string, find: (name: string) => Promise<string | null>): Promise<string> {
  const b = parseBundle(source);
  const open = [b.text, ...b.files.map((f) => f.text)].flatMap(references);
  const seen = new Set(b.files.map((f) => f.name));
  for (const name of open) {
    if (seen.has(name)) continue;
    seen.add(name);
    const text = await find(name);
    if (text === null) continue;
    b.files.push({ name, text });
    open.push(...references(text));
  }
  return writeBundle(b);
}
