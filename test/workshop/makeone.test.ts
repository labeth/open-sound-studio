// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Neighbours that become one part sound as they did, keep their knobs, and have the sliders that were chosen.
import { beforeAll, describe, expect, test } from "vitest";
import { alone } from "../../src/lib/partfile.ts";
import { borrowed } from "../../src/workshop/borrow.ts";
import { kept } from "../../src/workshop/keeping.ts";
import { choicesIn, type Making, makesOne } from "../../src/workshop/makeone.ts";
import { measure } from "../../src/workshop/measure.ts";
import { offeredIn, type Turned } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { standOf } from "../../src/workshop/rows.ts";
import type { Kind } from "../../src/workshop/shelf.ts";
import { definitionsOf } from "../../src/workshop/tree.ts";
import { compile, good } from "../helpers.ts";
import { type Beginning, beginning, goodWithLibrary, libraryFile, PLAYED, placesIn, withWay } from "./helpers.ts";
import { kinds, partText, tried } from "./shelfparts.ts";

const BEGINNINGS: Beginning[] = ["guitar", "keys"];
// TRLC-LINKS: REQ-SND-987
async function wave(text: string, which: Beginning): Promise<Float32Array> {
  const { info, spec } = await good(text);
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: PLAYED[which] })[0].wave;
}
/** The row of a sound, and what is needed to make one part of some of it. */
// TRLC-LINKS: REQ-SND-987
async function rowOfSound(text: string) {
  const program = parse(text);
  const outer = definitionsOf(program.body).find((d) => d.name === "process")!;
  const at = (await placesIn(text)).at(-1)!.behind!;
  const stand = standOf(at, outer)!;
  const { params } = (await good(text)).info;
  const values = Object.fromEntries(params.map((p) => [p.label, p.def]));
  return { program, outer, stand, files: libraryFile, values };
}
const ids = (
  text: string,
  m: Pick<Making, "from" | "to">,
  row: Awaited<ReturnType<typeof rowOfSound>>["stand"]["row"],
) => choicesIn(row.slice(m.from, m.to + 1), parse(text), allDefinitions(parse(text))).map((c) => c.id);

describe.each(BEGINNINGS)("in the first sound for the %s", (which) => {
  const text = beginning(which);
  // TRLC-LINKS: REQ-SND-987
  async function soundsAsBefore(): Promise<void> {
    const p = await rowOfSound(text);
    const was = await wave(text, which);
    const knobs = (await good(text)).info.params.map((x) => x.label).sort();
    const n = p.stand.row.length;
    for (let from = 0; from < n; from++)
      for (let to = from; to < n; to++) {
        const chosen = new Set(ids(text, { from, to }, p.stand.row));
        const now = withWay(text, makesOne(p, { title: "My own", says: "Made here.", from, to, chosen }));
        const out = await wave(now, which);
        const apart = out.reduce((m, x, i) => Math.max(m, Math.abs(x - was[i])), 0);
        expect.soft(apart, `${from} to ${to}`).toBeLessThan(1e-4);
        expect.soft((await good(now)).info.params.map((x) => x.label).sort(), `${from} to ${to}`).toEqual(knobs);
      }
  }
  test("any neighbours can become one, and nothing is heard of it", soundsAsBefore, 60_000);
});
// TRLC-LINKS: REQ-SND-987
async function hasOnlyTheChosen(): Promise<void> {
  const text = beginning("guitar");
  const p = await rowOfSound(text);
  const [from, to] = [1, 2];
  const all = ids(text, { from, to }, p.stand.row);
  const chosen = new Set(all.filter((id) => id.startsWith("number")));
  expect(chosen.size).toBeGreaterThan(0);
  expect(all.length).toBeGreaterThan(chosen.size);
  const now = withWay(text, makesOne(p, { title: "My own", says: "Made here.", from, to, chosen }));
  const program = parse(now);
  const definitions = allDefinitions(program);
  const one = definitions.find((d) => d.name === "my_own")!;
  const offered = offeredIn(one.body, { text: now, all: definitions, outer: one });
  // each says still what is heard at its ends
  const ends = { low: expect.stringMatching(/./), high: expect.stringMatching(/./) };
  expect(offered.map((n) => n.take)).toEqual([...chosen].map(() => expect.objectContaining(ends)));
  expect(offered.map((n) => n.t)).toEqual([...chosen].map(() => "number"));
  // the knobs that were not chosen are numbers now, and what was only used there is gone from the text
  expect((await good(now)).info.params).toEqual([]);
  expect(now).not.toContain("\nmake_it_rough = ");
}
test("it has the sliders that were chosen, and no others", hasOnlyTheChosen);
// TRLC-LINKS: REQ-SND-987
async function refusesAnotherRow(): Promise<void> {
  const p = await rowOfSound(beginning("guitar"));
  const stand = { ...p.stand, row: [...p.stand.row, p.stand.row[0]] };
  const m = { title: "My own", says: "Made here.", from: 0, to: 1, chosen: new Set<string>() };
  expect(() => makesOne({ ...p, stand }, m)).toThrow("The row of parts is not the same any more.");
}
test("a row that has changed meanwhile is refused", refusesAnotherRow);

// --- with a borrowed part ---
const nameOf = (n: Turned) => (n.t === "knob" ? n.label : n.take!.name);
const standsAt = (n: Turned) => (n.t === "number" ? n.x.text : "");
/** What the player can turn on a part of this text. */
// TRLC-LINKS: REQ-SND-987
function turnedOn(text: string, name: string): string[] {
  const all = allDefinitions(parse(text));
  const outer = all.find((d) => d.name === name)!;
  return offeredIn(outer.body, { text, all, outer })
    .map((n) => `${nameOf(n)} ${standsAt(n)}`)
    .sort();
}
/** A borrowed part behind the first sound for the guitar, and its place in the row. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-987
async function withBorrowed(k: Kind): Promise<string> {
  const spot = (await placesIn(beginning("guitar"))).at(-1)!;
  return withWay(beginning("guitar"), borrowed(k, partText(k), { where: "here", spot }));
}
const furthest = (a: Float32Array, b: Float32Array) => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);
const plain = tried.filter(({ k }) => k.nIn === 1 && k.nOut === 1);
describe.skipIf(!plain.length)("a borrowed part and the one before it", () => {
  beforeAll(async () => void (await goodWithLibrary("process = _;")));
  // TRLC-LINKS: REQ-SND-987, REQ-SND-990
  async function becomeOne(k: Kind): Promise<void> {
    const text = await withBorrowed(k);
    const p = await rowOfSound(text);
    const to = p.stand.row.length - 1;
    const from = to - 1;
    const choices = choicesIn(p.stand.row.slice(from), p.program, allDefinitions(p.program));
    const chosen = new Set(choices.map((c) => c.id));
    const name = p.program.text.slice(p.stand.row[to].from, p.stand.row[to].to);
    const now = withWay(text, makesOne(p, { title: "My own", says: "Made here.", from, to, chosen }));
    expect(furthest(await wave(now, "guitar"), await wave(text, "guitar"))).toBeLessThan(1e-4);
    const names = choices.map((c) => `${c.name} ${standsAt(c.n)}`).sort();
    expect(names.length).toBeGreaterThan(1);
    expect(turnedOn(now, "my_own")).toEqual(names);
    // the part itself has the same sliders as before, and no other numbers
    const [inside, before] = [
      [now, name],
      [text, name],
    ].map(([t, n]) => turnedOn(t, n));
    expect(inside).toEqual(before);
    // and all of it is kept
    const of = { title: "One", author: "Ada", license: "MIT" };
    const t = kept("my_own", { program: parse(now), files: libraryFile, own: [], values: {}, of });
    expect(turnedOn(t.text, "borrowed")).toEqual(names);
    expect((await compile(alone(t))).ok).toBe(true);
  }
  test.each(plain.map(({ b, k }) => [`${b.group}: ${b.name}`, k] as const))(
    "become one, with all sliders: %s",
    (_, k) => becomeOne(k),
    60_000,
  );
});
// TRLC-LINKS: REQ-SND-987, REQ-SND-990
async function keepsTheKnobs(): Promise<void> {
  const text = beginning("guitar");
  const p = await rowOfSound(text);
  const chosen = new Set(ids(text, { from: 1, to: 2 }, p.stand.row));
  const now = withWay(text, makesOne(p, { title: "Warm push", says: "Made here.", from: 1, to: 2, chosen }));
  const of = { title: "One", author: "Ada", license: "MIT" };
  const t = kept("warm_push", { program: parse(now), files: libraryFile, own: [], values: {}, of });
  expect(turnedOn(t.text, "borrowed")).toEqual(["Edge 3000", "How sharp the limit is 2", "Rough 20"]);
}
test("a part that is kept has its knobs and its other sliders", keepsTheKnobs);
// TRLC-LINKS: REQ-SND-966, REQ-SND-987
async function hasAnyTitle(): Promise<void> {
  const text = beginning("guitar");
  const p = await rowOfSound(text);
  const chosen = new Set(ids(text, { from: 1, to: 2 }, p.stand.row));
  for (const title of ["8 bit", "Process", "Process 2", "ma", "Fi", "Par", "Gate", "Control", "!", "Größe", "音"]) {
    const now = withWay(text, makesOne(p, { title, says: "Made here.", from: 1, to: 2, chosen }));
    expect((await compile(now)).ok, title).toBe(true);
  }
}
test("a part can have any title", hasAnyTitle);

// --- what the sliders of the new part say and reach ---
/** The sliders of one part made of a row. */
// TRLC-LINKS: REQ-SND-987
async function slidersOf(text: string, [from, to]: [number, number]) {
  const p = await rowOfSound(text);
  const chosen = new Set(ids(text, { from, to }, p.stand.row));
  const now = withWay(text, makesOne(p, { title: "My own", says: "Made here.", from, to, chosen }));
  const all = allDefinitions(parse(now));
  const outer = all.find((d) => d.name === "my_own")!;
  return offeredIn(outer.body, { text: now, all, outer }).flatMap((n) => (n.t === "number" ? [n] : []));
}
// TRLC-LINKS: REQ-SND-987
async function reachesWhatIsOfUse(): Promise<void> {
  const text = 'import("stdfaust.lib");\na = *(0.3);\nb = *(20);\nprocess = a : b;\n';
  const takes = (await slidersOf(text, [0, 1])).map((n) => n.take!);
  expect(takes.map(({ lo, hi }) => [lo, hi]).sort(([x], [y]) => x - y)).toEqual([
    [0.03, 1.2],
    [2, 80],
  ]);
  for (const t of takes) expect(t).toMatchObject({ low: "a tenth as strong", high: "four times as strong", log: true });
}
test("a strength goes from a tenth to four times of what it is", reachesWhatIsOfUse);
describe.skipIf(!plain.length)("a borrowed part with a switch and a list", () => {
  beforeAll(async () => void (await goodWithLibrary("process = _;")));
  // TRLC-LINKS: REQ-SND-963
  async function saysWhatTheyAre(): Promise<void> {
    const { k } = kinds.find((x) => x.b.name === "Moving notches" && x.k.from === "Four Stage Phaser")!;
    const text = await withBorrowed(k);
    const n = (await rowOfSound(text)).stand.row.length;
    const takes = (await slidersOf(text, [n - 2, n - 1])).map((x) => x.take!);
    const of = (name: string) => takes.find((t) => t.name === name);
    expect(of("Resonant")).toMatchObject({ about: "On, it sweeps more sharply, as if it sang", steps: ["Off", "On"] });
    expect(of("Sync")!.about).toMatch(/^Keeps in step with the song: /);
    expect(of("Sync")!.steps).toHaveLength(16);
    expect([of("Sync")!.steps![0], of("Sync")!.steps![15]]).toEqual(["Off", "1/1"]);
  }
  test("its sliders say what they are for, and name their steps", saysWhatTheyAre);
});
