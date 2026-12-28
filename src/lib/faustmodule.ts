// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// From Faust source to a sound for the preview. The compiler is a separate program (docs/third-party.md):
// this file only names the few functions of it that the studio calls.
import type { ModuleSpec } from "../audio/dsp.ts";
import type { Meter, Program } from "../audio/instance.ts";
import { parseBundle, type SourceFile } from "./bundle.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { declares, type FaustJson, fromFaust, type ModuleInfo, sizeOf } from "./faustui.ts";
import { definitions, importLine, inWords, origin, unfinishedLine } from "./faustwords.ts";
import { definesEffect } from "./polyphony.ts";

export type FaustAnswer =
  { ok: true; diagnostics: Diagnostic[]; bytes: Uint8Array; json: string } | { ok: false; diagnostics: Diagnostic[] };
export interface FaustCompiler {
  readonly version: string;
  webAssembly(q: { source: string; name: string; args?: string[]; files?: Record<string, string> }): FaustAnswer;
  module: {
    FS: {
      writeFile(path: string, data: string | Uint8Array): void;
      readdir(path: string): string[];
      readFile(path: string, o: { encoding: "utf8" }): string;
    };
  };
}
/** Where the compiler looks for its libraries. */
export const LIBRARIES = "/usr/share/faust";
export type CompileResult = { ok: true; info: ModuleInfo; spec: ModuleSpec } | { ok: false; diagnostics: Diagnostic[] };

/** The program, and the files it brings along by name. */
interface Input {
  text: string;
  files: Record<string, string>;
}
interface Made {
  json: FaustJson;
  program: Program;
}
/** The compiler refused the source; caught in compileSound. */
class Refused extends Error {
  readonly diagnostics: Diagnostic[];
  // TRLC-LINKS: REQ-SND-702
  constructor(d: Diagnostic[]) {
    super("The compiler refused the source.");
    this.diagnostics = d;
  }
}
const NO_CODE = "There is no code yet. Write a line that starts with process =, or begin with a new sound.";
// TRLC-LINKS: REQ-SND-967
function metersOf(ui: FaustJson["ui"]): Meter[] {
  return ui.flatMap((u) => {
    if (u.items) return metersOf(u.items);
    return u.type.endsWith("bargraph") && u.index !== undefined ? [{ label: u.label, index: u.index }] : [];
  });
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-702
function compile(faust: FaustCompiler, { text, files }: Input, process: string): Made {
  const a = faust.webAssembly({ source: text, name: "sound", files, args: ["-pn", process] });
  if (!a.ok) throw new Refused(a.diagnostics);
  // Faust takes a source without a word in it, and then describes nothing.
  if (!a.json) throw new Refused([{ severity: "error", line: 1, col: 1, message: NO_CODE }]);
  const json = JSON.parse(a.json) as FaustJson;
  const { size, inputs: nIn, outputs: nOut } = json;
  return { json, program: { code: a.bytes, size, nIn, nOut, meters: metersOf(json.ui) } };
}
/** One sound, or one half of a whole-unit sound. */
// TRLC-LINKS: REQ-SND-701
function half(faust: FaustCompiler, source: Input, key: string): { info: ModuleInfo; spec: ModuleSpec } {
  const main = compile(faust, source, "process");
  const effect = definesEffect(source.text) ? compile(faust, source, "effect") : null;
  const info = fromFaust(main.json, effect?.json);
  return { info, spec: specOf(info, { key, main: main.program, effect: effect?.program ?? null, second: null }) };
}
/** The unit's builder defines `helix_part` in the same way; behind the text, so that lines keep their numbers. */
// TRLC-LINKS: REQ-SND-701
function partSource({ text, files }: Input, part: 0 | 1): Input {
  return { text: `${text}\nhelix_part = ${part};\n`, files };
}
// TRLC-LINKS: REQ-SND-701
function whole(faust: FaustCompiler, source: Input, key: string): { info: ModuleInfo; spec: ModuleSpec } {
  if (sizeOf(declares(source.text).helix_size ?? "") !== "unit") return half(faust, source, key);
  const [a, b] = ([0, 1] as const).map((n) => half(faust, partSource(source, n), key));
  return { info: { ...a.info, nOut: b.info.nOut }, spec: { ...a.spec, second: b.spec } };
}
/** Some messages carry their place inside the text only: `[file sound.dsp : 23] : message`. */
// TRLC-LINKS: REQ-SND-702
function unwrapped(d: Diagnostic): Diagnostic {
  const m = /^\[file (\S+) : (\d+)\] : (.*)$/s.exec(d.message);
  if (!m) return d;
  const twice = /^multiple definitions of symbol '(\w+)'/.exec(m[3])?.[1];
  return { ...d, file: m[1], line: Number(m[2]), message: twice ? `${twice} is defined twice` : m[3] };
}
const MOST = 40; // definitions that are tried
/** Where a fault is that the compiler gives no place for: each definition is compiled alone. */
// TRLC-LINKS: REQ-SND-702
function located(faust: FaustCompiler, source: Input, d: Diagnostic): Diagnostic {
  if (d.line > 0) {
    const line = d.file && !/sound\.dsp$/.test(d.file) ? null : unfinishedLine(source.text, d.line, d.message);
    return line ? { ...d, line, message: "A semicolon is missing at the end of this line." } : d;
  }
  const asked = importLine(source.text, d.message);
  if (asked) return { ...d, line: asked };
  const all = definitions(source.text).slice(0, MOST);
  const same = (name: string) => {
    const a = faust.webAssembly({ source: source.text, name: "sound", files: source.files, args: ["-pn", name] });
    return !a.ok && a.diagnostics[0]?.message === d.message;
  };
  return { ...d, line: origin(all, same)?.line ?? 0 };
}
/** Names a file only when the source brought it along. */
// TRLC-LINKS: REQ-SND-702
function placed(d: Diagnostic, files: SourceFile[]): Diagnostic {
  const file = files.find((f) => d.file?.split("/").at(-1) === f.name)?.name;
  const elsewhere = !file && !!d.file && !/sound\.dsp$/.test(d.file);
  const { severity, line, col, message } = d;
  return elsewhere
    ? { severity, line: 0, col: 0, message: `${d.file}, line ${line}: ${message}` }
    : { severity, line, col, message, ...(file ? { file } : {}) };
}
// TRLC-LINKS: REQ-SND-702
function inPlainWords(d: Diagnostic): Diagnostic {
  return { ...d, message: inWords(d.message) };
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-702
export function compileSound(faust: FaustCompiler, source: string, key: string): CompileResult {
  const { text, files } = parseBundle(source);
  const input = { text, files: Object.fromEntries(files.map((f) => [f.name, f.text])) };
  try {
    return { ok: true, ...whole(faust, input, key) };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return {
      ok: false,
      diagnostics: e.diagnostics.map((d) => inPlainWords(placed(located(faust, input, unwrapped(d)), files))),
    };
  }
}
/** Only what the engine needs of a module, so that little is posted to the worklet. */
// TRLC-LINKS: REQ-SND-701
export function specOf(info: ModuleInfo, p: Omit<ModuleSpec, "info">): ModuleSpec {
  const { cls, voices, params, slots, meters, drumKeys, voice, controllers } = info;
  return { ...p, info: { cls, voices, params, slots, meters, drumKeys, voice, controllers } };
}
