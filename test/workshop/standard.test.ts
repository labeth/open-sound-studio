// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// "What should change?" in every sound of the library: these name only the files of Faust that they use themselves, so
// that a new part has to bring the names of its own.
import { expect, test } from "vitest";
import { evened } from "../../src/workshop/balance.ts";
import { changed } from "../../src/workshop/edit.ts";
import { parse } from "../../src/workshop/parse.ts";
import { WISHES } from "../../src/workshop/pieces.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { withLibraries } from "../../src/workshop/standard.ts";
import { definitionsOf } from "../../src/workshop/tree.ts";
import { rowOf, type Spot, type Wish, waysTo } from "../../src/workshop/ways.ts";
import { beginning, goodWithLibrary, librarySounds, withWay } from "./helpers.ts";

/** What goes in, and how many signals the last part of the row gives: of one, what follows all keys can make two. */
interface Ends {
  nIn: number;
  width: number;
  out: number;
}
// TRLC-LINKS: REQ-SND-953
async function endsOf(text: string): Promise<Ends> {
  const { nIn, nOut: out } = (await goodWithLibrary(text)).info;
  const effect = definitionsOf(parse(text).body).find((d) => d.name === "effect");
  if (!effect) return { nIn, out, width: out };
  const voice = text.slice(0, effect.from) + text.slice(effect.to);
  return { nIn, out, width: (await goodWithLibrary(voice)).info.nOut };
}
/** The end of a sound, where a change goes that is asked for without a choice of a place. */
// TRLC-LINKS: REQ-SND-953
function endOf(text: string, { nIn, width, out }: Ends): Spot {
  const program = parse(text);
  const shown = definitionsOf(program.body).find((d) => d.name === "process")!;
  const all = allDefinitions(program);
  return { program, all, shown, behind: rowOf(shown), width, out, instrument: nIn === 0, knobs: [] };
}
/** Puts one way in, at the place where it goes now: what was put in before has moved it. */
// TRLC-LINKS: REQ-SND-953
function withOne(text: string, name: string, at: { w: Wish; ends: Ends }): string | null {
  const way = waysTo(at.w, endOf(text, at.ends)).find((x) => x.name === name);
  return way?.changes.length ? withWay(text, way) : null;
}
/** Every way of every word that suits the sound, one put in after another. */
// TRLC-LINKS: REQ-SND-953
function withAll(text: string, ends: Ends): { now: string; taken: string[] } {
  const kind = ends.nIn ? "effect" : "instrument";
  const words = WISHES.filter((w) => !w.for || w.for === kind);
  const all = words.flatMap((w) => waysTo(w, endOf(text, ends)).map(({ name }) => ({ w, name })));
  const taken: string[] = [];
  let now = text;
  for (const { w, name } of all) {
    const next = withOne(now, name, { w, ends });
    if (!next) continue;
    now = next;
    taken.push(name);
  }
  return { now, taken };
}
/** A phaser of many stages takes the compiler some twenty seconds, three times in this test. */
const LONG = 400_000;
interface Sound {
  name: string;
  text: string;
}
/** The shortest sound of each class, with and without a part behind all keys, and of those that name what goes in; and
 * the second beginning, where a key gives one signal. No sound of the library names the libraries of Faust, so that they
 * do not differ in that. */
// TRLC-LINKS: REQ-SND-953
function oneOfEach(all: Sound[]): Sound[] {
  const kindOf = ({ text }: Sound) =>
    [/declare helix_class "\w+"/, /^effect\s*=/m, /^process\(/m].map((r) => r.exec(text)?.[0]).join(" ");
  const short = new Map<string, Sound>();
  for (const s of all.toSorted((a, b) => b.text.length - a.text.length)) short.set(kindOf(s), s);
  return [...short.values(), { name: "the beginning for the keys", text: beginning("keys") }];
}
/** Every sound takes half an hour: for the queue, and before a release. */
const EVERY = !!process.env.LIBRARY_EVERY;
const SOUNDS = (EVERY ? librarySounds() : oneOfEach(librarySounds())).map(({ name, text }) => [name, text] as const);
// TRLC-LINKS: REQ-SND-953
async function areAllShapes(): Promise<void> {
  const shapes = new Set<string>();
  for (const [, text] of SOUNDS) {
    const { nIn, width, out } = await endsOf(text);
    shapes.add(`${nIn} ${width} ${out}${/^effect\s*=/m.test(text) ? " after all keys" : ""}`);
  }
  expect([...shapes].toSorted().join(", ")).toEqual("0 1 1, 0 2 2, 0 2 2 after all keys, 1 1 1, 1 2 2, 2 2 2");
}
test("the sounds that are tried have all the ends that a sound of the library has", areAllShapes, 300_000);
// TRLC-LINKS: REQ-SND-953
async function takesEveryWay(text: string): Promise<void> {
  const ends = await endsOf(text);
  const { now, taken } = withAll(text, ends);
  expect(taken.length).toBeGreaterThan(15);
  const back = evened(endOf(now, ends), 0.5)!;
  const { spec } = await goodWithLibrary(changed(now, back.changes));
  // what follows all keys takes as many signals as a key gives
  expect(spec.effect?.nIn ?? ends.width).toBe(ends.width);
}
test.each(SOUNDS)("every way of every word can be taken in %s", (_, text) => takesEveryWay(text), LONG);
// TRLC-LINKS: REQ-SND-953
function namesWhatIsNew(): void {
  const lines = (text: string, insert: string) =>
    withLibraries(parse(text), [{ from: 0, to: 0, insert }]).map((c) => c.insert);
  expect(lines("process = _;", "a = fi.lowpass(1, 9) : ma.tanh;")).toEqual([
    'fi = library("filters.lib");\nma = library("maths.lib");\n',
    "a = fi.lowpass(1, 9) : ma.tanh;",
  ]);
  expect(lines('fi = library("filters.lib");\nprocess = _;', "a = fi.pole(0.5);")).toHaveLength(1);
  expect(lines('import("stdfaust.lib");\nprocess = _;', "a = fi.pole(0.5);")).toHaveLength(1);
  expect(lines("process = _;", '// os. in words\na = "os.x";')).toHaveLength(1);
}
test("a new part brings the names of the libraries that the sound does not have", namesWhatIsNew);
