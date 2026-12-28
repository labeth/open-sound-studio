// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The files of the sound library that a program names, read before a part is taken out of it.
import { sharedFile } from "../state/library.ts";
import type { Files } from "./lift.ts";
import { parse } from "./parse.ts";
import type { Program } from "./tree.ts";

const NAMES = /\b(?:library|import)\s*\(\s*"([^"]+)"\s*\)/g;
const read = new Map<string, Promise<Program | null>>();
// TRLC-LINKS: REQ-SND-987
function programOf(name: string): Promise<Program | null> {
  const there = read.get(name) ?? sharedFile(name).then((t) => (t === null ? null : parse(t)));
  read.set(name, there);
  there.catch(() => read.delete(name));
  return there;
}
/** Those that the text names and those that these name; a file of Faust itself is none of them. */
// TRLC-LINKS: REQ-SND-987
export async function filesOf(text: string): Promise<Files> {
  const all = new Map<string, Program>();
  const seen = new Set<string>();
  const follow = async (t: string): Promise<void> => {
    for (const [, name] of t.matchAll(NAMES)) {
      if (seen.has(name)) continue;
      seen.add(name);
      const p = await programOf(name);
      if (!p) continue;
      all.set(name, p);
      await follow(p.text);
    }
  };
  await follow(text);
  return (name) => all.get(name);
}
