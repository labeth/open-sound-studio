// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Reading and changing the `declare` lines of a source, and names made from titles.
import { declares, type FaustItem, fromFaust, type ModuleInfo } from "./faustui.ts";

// TRLC-LINKS: REQ-SND-723
export function slugOf(t: string): string {
  return t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
/** The name that stays the same in every version of a sound. */
// TRLC-LINKS: REQ-SND-723
export function moduleName(maker: string, cls: string, title: string): string {
  return `org.${maker}.${cls}.${slugOf(title) || "sound"}`;
}

/** What may stand before a declare on its line; in C the comment may start there. */
const LEAD = String.raw`^((?:/\*)?[ \t*]*)`;
const STRING = String.raw`"(?:[^"\\]|\\.)*"`;
/** Set `declare` lines; one that is missing goes after the last one. C sources have them in a comment. */
// TRLC-LINKS: REQ-SND-703
export function setDeclares(src: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((s, [k, v]) => setDeclare(s, k, v), src);
}
// TRLC-LINKS: REQ-SND-703
function setDeclare(src: string, key: string, value: string): string {
  const line = `declare ${key} "${value.replace(/["\\]/g, "\\$&").replace(/\n/g, " ")}";`;
  const here = new RegExp(String.raw`${LEAD}declare\s+${key}\s+${STRING}\s*;`, "m");
  if (here.test(src)) return src.replace(here, (_, lead: string) => lead + line);
  const last = [...src.matchAll(new RegExp(String.raw`${LEAD}declare\s+\w+\s+${STRING}\s*;(?:(?!\s*\*/).)*`, "gm"))].at(
    -1,
  );
  if (!last) return `${line}\n${src}`;
  const at = last.index + last[0].length;
  return `${src.slice(0, at)}\n${last[1].replace("/*", " *")}${line}${src.slice(at)}`;
}

/** The control panel description beside a C source (`name.ui.json`). */
interface CPanel {
  inputs: number;
  outputs: number;
  ui: FaustItem[];
}
/** What a C source and its panel description say about the module. */
// TRLC-LINKS: REQ-SND-704
export function infoFromC(source: string, ui: string | null): ModuleInfo {
  const d = { name: "Untitled", inputs: "1", outputs: "1", ...declares(source) };
  // The file holds the list of the controls, or an object around it.
  const file = JSON.parse(ui || "[]") as FaustItem[] | Partial<CPanel>;
  const given = Array.isArray(file) ? { ui: file } : file;
  const p: CPanel = { inputs: Number(d.inputs), outputs: Number(d.outputs), ui: [], ...given };
  const meta = Object.entries(d).map(([k, v]) => ({ [k]: v }));
  const info = fromFaust({ name: d.name, size: 0, inputs: p.inputs, outputs: p.outputs, meta, ui: p.ui });
  // A module in C knows its controls by their order.
  return { ...info, slots: info.params.map((_, index) => [{ part: 0, index }]) };
}

/** Does the licence ask that whoever gets the sound can also get its source? */
// TRLC-LINKS: REQ-SND-756
export function needsSource(spdx: string): boolean {
  return /\b[AL]?GPL-/i.test(spdx);
}
const MARK = String.raw`(?:ENGMODEL-[A-Z-]+|TRLC-LINKS):(?:(?!\*/).)*`;
/** A line with nothing else, and the last words of a comment in C. */
const MARK_LINE = new RegExp(String.raw`^[ \t]*(?://\s*${MARK}|/\*\s*${MARK}\*/[ \t]*|\*\s*${MARK})\n`, "gm");
const MARK_END = new RegExp(String.raw`(?:\n[ \t]*\*)?[ \t]*${MARK}(?=\*/)`, "g");
/** Without the comments that tie a template or a library sound to the project's engineering model. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-727
export function withoutMarkers(src: string): string {
  return src.replace(MARK_LINE, "").replace(MARK_END, " ");
}
