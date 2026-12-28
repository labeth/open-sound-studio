// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Every borrowed part is put into every echo that the page can build. One that does not die away any more is found and
// fades with what the page offers; and until then nothing leaves the page above its limit.
import { appendFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CEILING, Guard } from "../../src/audio/guard.ts";
import { BLOCK } from "../../src/audio/instance.ts";
import type { Phrase } from "../../src/audio/messages.ts";
import { stereo } from "../../src/audio/voices.ts";
import { asLoud, borrowed, goesAt } from "../../src/workshop/borrow.ts";
import { type Change, changed } from "../../src/workshop/edit.ts";
import { briefly, calmed, cureOf, goesOn, hasLoop } from "../../src/workshop/fading.ts";
import { type Measured, measure } from "../../src/workshop/measure.ts";
import { parse } from "../../src/workshop/parse.ts";
import { PIECES } from "../../src/workshop/pieces.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { type Definition, definitionsOf, everyPart, type Tree } from "../../src/workshop/tree.ts";
import { evenedOut, shaped, throughQuietly } from "../../src/workshop/twoways.ts";
import { putIn, type Spot } from "../../src/workshop/ways.ts";
import { type Beginning, beginning, goodWithLibrary, PLAYED, placesIn, withWay } from "./helpers.ts";
import { EVERYWHERE, type kinds, partText, tried } from "./shelfparts.ts";

// TRLC-LINKS: REQ-SND-988
async function played(text: string, phrase: Phrase): Promise<Measured> {
  const { info, spec } = await goodWithLibrary(text);
  return measure({ spec, values: info.params.map((p) => p.def), taps: { main: [], effect: [] }, phrase })[0];
}
const after = async (text: string, which: Beginning) => (await played(text, briefly(PLAYED[which]))).wave;
const read = (text: string) => ({ text, all: allDefinitions(parse(text)) });
/** Whether it goes on with a change in it, as the page asks. */
const goesWith = (text: string, which: Beginning) => async (list: Change[]) =>
  goesOn(await after(changed(text, list), which));
/** The highest sample that leaves the page. */
// TRLC-LINKS: REQ-SND-716
function leaves(wave: Float32Array): number {
  const guard = new Guard();
  const x = stereo();
  let top = 0;
  for (let at = 0; at + BLOCK <= wave.length; at += BLOCK) {
    x.l.set(wave.subarray(at, at + BLOCK));
    x.r.set(x.l);
    guard.block(x);
    for (const v of x.l) top = Number.isFinite(v) ? Math.max(top, Math.abs(v)) : Number.POSITIVE_INFINITY;
  }
  return top;
}

// --- the echoes ---
/** An echo in the first sound, and the place in its loop where the player points. */
interface Echo {
  text: string;
  spot: Spot;
}
// TRLC-LINKS: REQ-SND-988
async function placeIn(text: string, isIt: (x: Tree, d: Definition) => boolean): Promise<Echo> {
  const [any] = await placesIn(text);
  for (const d of any.all) {
    const at = everyPart(d.body).find((x) => isIt(x, d));
    if (at) return { text, spot: { ...any, shown: d, behind: at, width: 1 } };
  }
  throw new Error(`No such place in ${text}`);
}
const inPiece = (k: "echo" | "farEcho") => async (which: Beginning) => {
  const end = (await placesIn(beginning(which))).at(-1)!;
  const [way] = putIn(PIECES[k], end);
  const text = withWay(beginning(which), way);
  return placeIn(text, (x, d) => d.name === way.mark && /^@\(\d+\)$/.test(text.slice(x.from, x.to)));
};
// TRLC-LINKS: REQ-SND-988
async function inAround(which: Beginning): Promise<Echo> {
  const text = beginning(which);
  const program = parse(text);
  const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
  const at = (await placesIn(text)).at(-1)!.behind!;
  const w = shaped("around", { program, all: allDefinitions(program), outer, at })!;
  return placeIn(withWay(text, w), (x, d) => d.name === "process" && x.t === "name" && x.text === w.mark);
}
const ECHOES: Record<string, (which: Beginning) => Promise<Echo>> = {
  "echoes that fade": inPiece("echo"),
  "echoes that get darker": inPiece("farEcho"),
  "what goes around again": inAround,
};
type One = (typeof kinds)[number];
/** The sound with the part in the loop, as loud as it was, as the page makes it. */
// TRLC-LINKS: REQ-SND-982, REQ-SND-988
async function withPart({ b, k }: One, { text, spot }: Echo, which: Beginning): Promise<string | null> {
  const at = goesAt(k, b.group, { s: spot, end: null });
  if (at?.where !== "here") return null;
  const was = (await played(text, PLAYED[which])).loud;
  const got = await asLoud(partText(k), was, async (part) => {
    const now = withWay(text, borrowed(k, part, at));
    return { now, m: await played(now, PLAYED[which]) };
  });
  return got.now;
}
/** The part at the end of the sound, and what comes out of it goes in again. */
// TRLC-LINKS: REQ-SND-986, REQ-SND-988
async function aroundIt({ k }: One): Promise<string | null> {
  if (k.nIn !== 1 || k.nOut !== 1) return null;
  const end = (await placesIn(beginning("guitar"))).at(-1)!;
  const w = borrowed(k, partText(k), { where: "here", spot: end });
  const text = withWay(beginning("guitar"), w);
  const program = parse(text);
  const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
  const at = everyPart(outer.body).find((x) => x.t === "name" && x.text === w.mark)!;
  const [a, c] = throughQuietly({ program, at }).map((list) => played(changed(text, list), PLAYED.guitar));
  const gain = 10 ** (((await c).loud - (await a).loud) / 20);
  return withWay(text, evenedOut(shaped("around", { program, all: allDefinitions(program), outer, at })!, gain));
}
/** What the page says of a sound, and that its cure works: "fades", "cured" or "itself". */
// TRLC-LINKS: REQ-SND-988
async function told(text: string, which: Beginning): Promise<string> {
  const wave = await after(text, which);
  expect(leaves(wave), "the highest sample that leaves the page").toBeLessThanOrEqual(CEILING + 1e-6);
  if (!goesOn(wave)) return "fades";
  const goes = goesWith(text, which);
  const cure = await cureOf(read(text), goes);
  expect(cure, `nothing makes this fade:\n${text}`).not.toBeNull();
  if (cure === "itself") return "itself";
  const { list } = await calmed(read(text), cure!.by, goes);
  expect(goesOn(await after(changed(text, list), which)), "it goes on after “Let it fade”").toBe(false);
  return "cured";
}
// TRLC-LINKS: REQ-SND-988
function keep(line: string): void {
  if (process.env.FADES_TO) appendFileSync(process.env.FADES_TO, `${line}\n`);
}
/** All ways in the long run, else each part in one of them. */
const some = <T>(all: T[], nth: number): T[] => (EVERYWHERE ? all : [all[nth % all.length]]);
describe.skipIf(!tried.length)("a borrowed part in an echo", () => {
  const ways = (["guitar", "keys"] as const).flatMap((which) =>
    Object.keys(ECHOES).map((name) => ({ which, name, echo: ECHOES[name](which) })),
  );
  // TRLC-LINKS: REQ-SND-986, REQ-SND-988
  async function alwaysFades(x: One, nth: number): Promise<void> {
    for (const { which, name, echo } of some(ways, nth)) {
      const text = await withPart(x, await echo, which);
      if (text) keep(`${await told(text, which)}: ${x.k.id} in ${name}, ${which}`);
    }
    const text = EVERYWHERE || nth % 4 === 0 ? await aroundIt(x) : null;
    if (text) keep(`${await told(text, "guitar")}: around ${x.k.id}`);
  }
  test.each(tried.map((x, n) => [x.k.id, x, n] as const))(
    "%s fades, or can be made to",
    (_, x, n) => alwaysFades(x, n),
    600_000,
  );
});
describe("an echo", () => {
  // TRLC-LINKS: REQ-SND-988
  async function isToldRightly(which: Beginning): Promise<void> {
    expect(await told(beginning(which), which)).toBe("fades");
    for (const make of Object.values(ECHOES)) expect(await told((await make(which)).text, which)).toBe("fades");
  }
  test.each(["guitar", "keys"] as const)("as the page builds it fades (%s)", isToldRightly, 60_000);
  const LOOPS: [string, string, string][] = [
    ["that a distortion keeps alive", "+ ~ (@(16000) : *(4) : ma.tanh : *(0.45))", "cured"],
    ["that grows until it is no number any more", "+ ~ (@(4800) : *(30))", "cured"],
    ["without a number", "+ ~ (@(16000) : ma.tanh : /(0.5))", "cured"],
    ["beside a tone that sounds by itself", "+ ~ (@(16000) : *(0.4)) : +(os.osc(220) * 0.1)", "itself"],
  ];
  // TRLC-LINKS: REQ-SND-988
  async function isCured(_: string, code: string, is: string): Promise<void> {
    expect(await told(`import("stdfaust.lib");\nprocess = ${code};`, "guitar")).toBe(is);
  }
  test.each(LOOPS)("%s: %s is %s", isCured, 60_000);
  // TRLC-LINKS: REQ-SND-988
  function aRowHasNoLoop(): void {
    expect(hasLoop(allDefinitions(parse(beginning("guitar"))))).toBe(false);
  }
  test("is not looked for in a sound without a loop", aRowHasNoLoop);
});
