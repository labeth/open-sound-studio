// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the tests of the picture share: the two beginnings, a place in them, and what they sound like.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Phrase } from "../../src/audio/messages.ts";
import { phrase } from "../../src/audio/phrases.ts";
import { LIBRARIES } from "../../src/lib/faustmodule.ts";
import { changed } from "../../src/workshop/edit.ts";
import { type Measured, measure } from "../../src/workshop/measure.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { withLibraries } from "../../src/workshop/standard.ts";
import { bare, definitionsOf, type Place, type Program, type Tree } from "../../src/workshop/tree.ts";
import type { Spot, Way } from "../../src/workshop/ways.ts";
import { faust, good } from "../helpers.ts";

export type Beginning = "guitar" | "keys";
// TRLC-LINKS: REQ-SND-950
export function beginning(which: Beginning): string {
  return readFileSync(join(import.meta.dirname, `../../src/templates/start-${which}.dsp`), "utf8");
}
const LIBRARY = join(import.meta.dirname, "../../../open-sharc-sounds/library");
const LIB = join(LIBRARY, "lib");
/** Every sound of the library in Faust that has a row of its own to draw. */
// TRLC-LINKS: REQ-SND-966
export function librarySounds(): { name: string; text: string }[] {
  const files = readdirSync(LIBRARY, { recursive: true }).map(String);
  const all = files
    .filter((f) => f.endsWith(".dsp"))
    .map((name) => ({ name, text: readFileSync(join(LIBRARY, name), "utf8") }));
  return all.filter(({ text }) => /^process\s*[=(]/m.test(text));
}
const shared = new Map<string, Program>();
/** A shared file of the sound library, as a program. */
// TRLC-LINKS: REQ-SND-980
export function libraryFile(name: string): Program | undefined {
  if (!shared.has(name) && existsSync(join(LIB, name))) shared.set(name, parse(readFileSync(join(LIB, name), "utf8")));
  return shared.get(name);
}
/** Compiles as the page does, with the files of the sound library at hand. */
// TRLC-LINKS: REQ-SND-701
export async function goodWithLibrary(source: string): ReturnType<typeof good> {
  const { FS } = (await faust()).module;
  for (const n of readdirSync(LIB).filter((f) => f.endsWith(".lib")))
    FS.writeFile(`${LIBRARIES}/${n}`, readFileSync(join(LIB, n), "utf8"));
  return good(source);
}
/** The parts of a row, in the order in which the sound goes through them. */
// TRLC-LINKS: REQ-SND-966
function rowParts(x: Tree): Tree[] {
  const y = bare(x);
  return y.t === "join" && y.op === ":" ? [...rowParts(y.a), ...rowParts(y.b)] : [y];
}
/** The places of a program where something can be put: at the start of an effect, and behind each part. */
// TRLC-LINKS: REQ-SND-953
export async function placesIn(text: string): Promise<Spot[]> {
  const program = parse(text);
  const shown = definitionsOf(program.body).find((d) => d.name === "process")!;
  const { info } = await good(text);
  const instrument = info.nIn === 0;
  const knobs = info.params.map(({ label, min, max, def }) => ({ label, min, max, v: def, unit: "" }));
  const behind: (Place | null)[] = [...(instrument ? [] : [null]), ...rowParts(shown.body)];
  return behind.map((at) => ({
    ...{ program, all: allDefinitions(program), shown, behind: at, width: 1, out: info.nOut, instrument, knobs },
  }));
}
/** What comes out of a program when a phrase is played, with some knobs turned. */
// TRLC-LINKS: REQ-SND-953
export async function heard(text: string, played: Phrase, turns: Way["turns"] = {}): Promise<Measured> {
  const { info, spec } = await good(text);
  const values = info.params.map((p) => turns[p.label] ?? p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: played })[0];
}
/** What each beginning is played with. */
export const PLAYED: Record<Beginning, Phrase> = { guitar: phrase("riff")!, keys: phrase("arp")! };
/** The same, but only its first half second, and then silence. */
// TRLC-LINKS: REQ-SND-953
export function short(p: Phrase): Phrase {
  const end = 24000;
  if (p.t !== "audio") {
    const all = p.events.filter((n) => n.at < end);
    // every key is let go
    const off = all.flatMap(({ e }) => (e.t === "on" ? [{ at: end, e: { t: "off" as const, note: e.note } }] : []));
    return { ...p, length: 6 * end, events: [...all, ...off] };
  }
  const cut = (x: Float32Array) => {
    const y = new Float32Array(6 * end);
    y.set(x.subarray(0, end));
    return y;
  };
  return { ...p, left: cut(p.left), right: p.right && cut(p.right) };
}
// TRLC-LINKS: REQ-SND-953
export function withWay(text: string, w: Way): string {
  return changed(text, withLibraries(parse(text), w.changes));
}
