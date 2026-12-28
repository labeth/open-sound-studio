// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// While a sound is heard, a borrowed part is put in, taken out, turned, moved, and put side by side or around again:
// none of it may click.
import { describe, expect, test } from "vitest";
import { Chain, ModuleNode } from "../../src/audio/dsp.ts";
import { BLOCK } from "../../src/audio/instance.ts";
import { Mixer } from "../../src/audio/mixer.ts";
import { type Stereo, stereo } from "../../src/audio/voices.ts";
import { borrowed, endOf, goesAt } from "../../src/workshop/borrow.ts";
import { above, changed, setNumber } from "../../src/workshop/edit.ts";
import { type Movable, moversFor, moves, ofNumber } from "../../src/workshop/movers.ts";
import { offeredIn } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import type { Kind } from "../../src/workshop/shelf.ts";
import { GROUPS } from "../../src/workshop/shelfwords.ts";
import { fromSlider } from "../../src/workshop/slider.ts";
import { definitionsOf, everyPart } from "../../src/workshop/tree.ts";
import { type Shape, shaped } from "../../src/workshop/twoways.ts";
import { goodWithLibrary, placesIn, withWay } from "./helpers.ts";
import { EVERYWHERE, partText, tried } from "./shelfparts.ts";

const PLAIN = 'import("stdfaust.lib");\nprocess = _;';
const SECOND = 3000; // blocks
const TONE = (2 * Math.PI * 110) / 48000;
// TRLC-LINKS: REQ-SND-701
async function chainOf(text: string): Promise<Chain> {
  return new Chain([new ModuleNode((await goodWithLibrary(text)).spec, 48000)]);
}
/** What nobody hears: a fade of 10 ms begins with a corner, too. */
const HEARD = 0.01; // of the highest sample
/** What is done at the beginning of a block, and the loudness of the tone that comes in. */
interface Doing {
  at: (b: number, m: Mixer) => void;
  loud?: (b: number) => number;
}
/** How sharply the sound bends at its sharpest, in each of five seconds: a click is a corner. Without what nobody
 * hears. */
// TRLC-LINKS: REQ-SND-701
function corners(from: Chain, { at, loud = () => 0.2 }: Doing): number[] {
  const m = new Mixer([from, new Chain([])]);
  const [input, out]: Stereo[] = [stereo(), stereo()];
  const most = [0, 0, 0, 0, 0];
  let [top, a, z] = [0, 0, 0];
  for (let b = 0; b < 5 * SECOND; b++) {
    at(b, m);
    const [k, next] = [loud(b), loud(b + 1)];
    for (let i = 0; i < BLOCK; i++)
      input.l[i] = input.r[i] = (k + ((next - k) * i) / BLOCK) * Math.sin(TONE * (b * BLOCK + i));
    m.block(input, out);
    const second = Math.floor(b / SECOND);
    for (const x of out.l) {
      top = Math.max(top, Math.abs(x));
      most[second] = Math.max(most[second], Math.abs(x - 2 * a + z));
      [a, z] = [x, a];
    }
  }
  return most.map((x) => Math.max(x, HEARD * top));
}
const CHANGE = 2 * SECOND + 7;
/** How much sharper the change is than the sounds before and after it. */
// TRLC-LINKS: REQ-SND-701
async function sharper(from: string, to: string): Promise<number> {
  const next = await chainOf(to);
  const [, was, change, after, is] = corners(await chainOf(from), {
    at: (b, m) => b === CHANGE && m.replace(0, next),
  });
  return Math.max(change, after) / Math.max(was, is, 1e-6);
}
/** The same while a key is held; the new sound gets a key of its own a second later. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-709
async function sharperWithKeys(from: string, to: string): Promise<number> {
  const next = await chainOf(to);
  const [, was, change, , is] = corners(await chainOf(from), {
    at: (b, m) => {
      if (b === CHANGE) m.replace(0, next);
      if (b === 0 || b === 3 * SECOND) m.event({ t: "on", note: 45, vel: 0.8 });
    },
  });
  return change / Math.max(was, is, 1e-6);
}
// TRLC-LINKS: REQ-SND-980
function withPart(k: Kind): string {
  return `import("stdfaust.lib");\n${partText(k)}\nprocess = borrowed;`;
}
/** The part with one of its sliders at this place between its ends. */
// TRLC-LINKS: REQ-SND-983
function turned(text: string, nth: number, to: number): string | null {
  const all = allDefinitions(parse(text));
  const outer = all.find((d) => d.name === "borrowed")!;
  const n = offeredIn(outer.body, { text, all, outer })[nth];
  return n?.t === "number" && n.take ? changed(text, setNumber(n.x, fromSlider(to, n.take))) : null;
}
// TRLC-LINKS: REQ-SND-985
function shapedAs(k: Shape, text: string): string {
  const program = parse(text);
  const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
  const at = everyPart(outer.body).find((x) => x.t === "name" && x.text === "borrowed")!;
  return withWay(text, shaped(k, { program, all: allDefinitions(program), outer, at })!);
}
const MOST_SLIDERS = 12;
/** (each part takes some seconds) */
const few = EVERYWHERE ? tried : tried.filter((_, n) => n % 6 === 0);
type Change = [what: string, from: string, to: string];
/** The part is put in and taken out, and gets a second way or a way back. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-985
function taken(k: Kind): Change[] {
  const part = withPart(k);
  const both: Change[] = [
    ["put in", PLAIN, part],
    ["taken out", part, PLAIN],
  ];
  if (k.nIn !== 1 || k.nOut !== 1) return both;
  return [...both, ["side by side", part, shapedAs("beside", part)], ["around again", part, shapedAs("around", part)]];
}
/** Its sliders go up and down. */
// TRLC-LINKS: REQ-SND-983
function turnings(part: string): Change[] {
  return Array.from({ length: EVERYWHERE ? MOST_SLIDERS : 1 }, (_, n) => n).flatMap((n): Change[] => {
    const [low, high] = [turned(part, n, 300), turned(part, n, 700)];
    if (!low || !high) return [];
    return [
      [`slider ${n} up`, low, high],
      [`slider ${n} down`, high, low],
    ];
  });
}
describe.skipIf(!tried.length)("a part from the shelf", () => {
  // TRLC-LINKS: REQ-SND-980, REQ-SND-985
  async function doesNotClick(k: Kind): Promise<void> {
    const steps = [...taken(k), ...turnings(withPart(k))];
    const got: string[] = [];
    for (const [what, a, b] of steps) got.push(`${what} ${(await sharper(a, b)).toFixed(1)}`);
    expect(got.filter((g) => Number(g.split(" ").at(-1)) > 2)).toEqual([]);
  }
  test.each(few.map(({ k }) => [k.id, k] as const))("%s", (_, k) => doesNotClick(k), 120_000);
});

// --- with the keys, and while something moves a slider ---
const KEYS = `import("stdfaust.lib");
declare nvoices "6";
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");
tone = os.osc(freq) * en.adsr(0.05, 0.1, 0.8, 0.3, gate) * gain * 0.3;
process = tone;`;
/** One part of each group of the shelf, or every part. */
const ofEach = EVERYWHERE ? tried : GROUPS.flatMap((g) => tried.find(({ b }) => b.group === g) ?? []);
// TRLC-LINKS: REQ-SND-982
async function amongKeys({ b, k }: (typeof tried)[number]): Promise<string> {
  const spot = (await placesIn(KEYS)).at(-1)!;
  return withWay(KEYS, borrowed(k, partText(k), goesAt(k, b.group, { s: spot, end: endOf(spot, 1) })!));
}
/** The numbers of the borrowed part that something can move. */
// TRLC-LINKS: REQ-SND-984
function movable(text: string, hears: boolean): Movable[] {
  const program = parse(text);
  const all = allDefinitions(program);
  const part = all.find((d) => /From “/.test(text.slice(above(text, d), d.from)))!;
  return offeredIn(part.body, { text, all, outer: part }).flatMap((n) => {
    const target = n.t === "number" ? ofNumber(n) : null;
    return target ? [{ program, all, target, part, hears, labels: [] }] : [];
  });
}
/** Between loud and soft, twice a second. */
const waving = (b: number) => 0.12 + 0.1 * Math.sin((2 * Math.PI * 2 * b) / SECOND);
describe.skipIf(!tried.length)("a part that is played or moved", () => {
  // TRLC-LINKS: REQ-SND-709, REQ-SND-982
  async function isQuietWithKeys(x: (typeof tried)[number]): Promise<void> {
    const part = await amongKeys(x);
    expect(await sharperWithKeys(KEYS, part), "put in").toBeLessThan(2);
    expect(await sharperWithKeys(part, KEYS), "taken out").toBeLessThan(2);
  }
  test.each(ofEach.map((x) => [x.b.group, x.k.id, x] as const))(
    "%s: %s does not click while a key is held",
    (_, __, x) => isQuietWithKeys(x),
    120_000,
  );
  // TRLC-LINKS: REQ-SND-984
  async function movesWithoutClicks(x: (typeof tried)[number], which: "guitar" | "keys"): Promise<void> {
    const text = which === "keys" ? await amongKeys(x) : withPart(x.k);
    const at = (b: number, m: Mixer) => which === "keys" && b % SECOND === 0 && press(m, b);
    const sharpest = async (t: string) => {
      const s = corners(await chainOf(t), { at, loud: waving });
      return Math.max(s[2], s[3], s[4]);
    };
    const all = movable(text, which === "guitar" && x.k.nIn === 1);
    expect(all.length).toBeGreaterThan(0);
    // (of an echo each one: its time is among them)
    for (const m of all.slice(0, EVERYWHERE || x.b.group === "Echo" ? undefined : 2)) {
      const { at: number, range } = m.target;
      const still = [0, 250, 500, 750, 1000].map((n) => changed(text, setNumber(number, fromSlider(n, range))));
      const before = Math.max(...(await Promise.all(still.map(sharpest))));
      for (const k of moversFor(m)) {
        const now = await sharpest(withWay(text, moves(k, m, m.part)));
        expect.soft(now / before, `“${m.target.name}” moved by ${k}`).toBeLessThan(2);
      }
    }
  }
  const both = ofEach.flatMap((x) =>
    (["guitar", "keys"] as const).map((w) => [`${x.b.group}, ${x.k.id}, ${w}`, x, w] as const),
  );
  test.each(both)(
    "%s: does not click while something moves its sliders",
    (_, x, w) => movesWithoutClicks(x, w),
    600_000,
  );
});
/** The key is let go and pressed again, each time another one. */
// TRLC-LINKS: REQ-SND-709
function press(m: Mixer, b: number): void {
  const n = b / SECOND;
  if (n) m.event({ t: "off", note: 44 + n });
  m.event({ t: "on", note: 45 + n, vel: 0.3 + 0.15 * n });
}
