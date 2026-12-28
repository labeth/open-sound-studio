// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What the author of a library says of a function: the names of what it is handed, and the comment above it.
import { signal } from "@preact/signals";
import { fail } from "../state/app.ts";
import { sharedFile } from "../state/library.ts";
import { saidOf } from "./comment.ts";
import { parse } from "./parse.ts";
import { definitionsOf, type Program } from "./tree.ts";

export interface Said {
  takes: string[];
  text: string;
}
/** The names of what a function is handed, from a line like `lowpass(N,fc) : _`. */
// TRLC-LINKS: REQ-SND-968
export function takesOf(name: string, use: string): string[] {
  const list = new RegExp(`\\b${name}\\(([^()]*)\\)`).exec(use)?.[1];
  return list ? list.split(",").map((x) => x.trim()) : [];
}
/** Every function of a file of a library. */
// TRLC-LINKS: REQ-SND-968
export function saidIn(text: string): Map<string, Said> {
  const all = definitionsOf(parse(text).body).map((d): [string, Said] => {
    const takes = d.params.map((p) => (p.t === "name" ? p.text : text.slice(p.from, p.to)));
    return [d.name, { takes, text: saidOf(text, d) }];
  });
  return new Map(all);
}
/** The files behind the short names of a program: `gl = library("guitar.lib")`. */
// TRLC-LINKS: REQ-SND-968
export function filesOf(p: Program): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of definitionsOf(p.body)) {
    const file = /library\("([\w.]+)"\)/.exec(p.text.slice(d.body.from, d.body.to))?.[1];
    if (file) out.set(d.name, file);
  }
  return out;
}

type Fn = [name: string, use: string, text: string];
const files = signal<Map<string, Map<string, Said>>>(new Map());
const standard = signal<Map<string, Said> | null>(null);
const asked = new Set<string>();
/** True the first time that a name is given. */
// TRLC-LINKS: REQ-SND-968
function first(name: string): boolean {
  return !asked.has(name) && !!asked.add(name);
}
/** Only a file of our own library is asked for: some servers answer an unknown name with the start page. */
// TRLC-LINKS: REQ-SND-968
async function readFile(file: string): Promise<void> {
  if (!first(file)) return;
  const text = await sharedFile(file);
  if (text === null)
    asked.delete(file); // (the library may still be on its way)
  else files.value = new Map(files.value).set(file, saidIn(text));
}
// TRLC-LINKS: REQ-SND-968
async function readStandard(): Promise<void> {
  if (!first("functions.json")) return;
  const r = await fetch("library/functions.json");
  const l = r.ok ? ((await r.json()) as Fn[]) : null;
  if (l) standard.value = new Map(l.map(([name, use, text]) => [name, { takes: takesOf(name.slice(3), use), text }]));
}
/** Fetches what the authors say of the libraries that a program uses. */
// TRLC-LINKS: REQ-SND-968
export function readAuthors(p: Program): void {
  readStandard().catch(fail);
  for (const file of filesOf(p).values()) readFile(file).catch(fail);
}
// TRLC-LINKS: REQ-SND-968
export function authorOf(p: Program, code: string): Said | null {
  const [lib, name] = code.split(".");
  if (!name) return null;
  const file = files.value.get(filesOf(p).get(lib) ?? "");
  return file?.get(name) ?? standard.value?.get(code) ?? null;
}
