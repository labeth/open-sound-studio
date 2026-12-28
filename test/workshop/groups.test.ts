// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A sound of many parts is drawn as few groups, and all that it is made of is found behind them.
import { describe, expect, test } from "vitest";
import { cablesIn, middleOf } from "../../src/workshop/cables.ts";
import { saidOf } from "../../src/workshop/comment.ts";
import { drawn, LOOKS, type Wire } from "../../src/workshop/figure.ts";
import { type Grouping, grouped, groupIn } from "../../src/workshop/groups.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { givesKnobs } from "../../src/workshop/says.ts";
import { bare, type Definition, everyPart, type Place, type Tree } from "../../src/workshop/tree.ts";
import { librarySounds } from "./helpers.ts";

const ROOM = 5;
interface Read {
  g: Grouping;
  process: Definition;
}
// TRLC-LINKS: REQ-SND-966
function read(text: string): Read {
  const definitions = allDefinitions(parse(text));
  const process = definitions.find((d) => d.name === "process")!;
  const arity = () => undefined;
  const boxes = (x: Tree) =>
    drawn({ ...process, body: x }, { text, definitions, arity, look: LOOKS.lying }).boxes.map((b) => b.title);
  return { g: { text, definitions, boxes }, process };
}
const groupsOf = (d: Definition) => everyPart(d.body).flatMap((x) => (x.t === "bundle" ? [x] : []));
// TRLC-LINKS: REQ-SND-966
function placeOf(parts: Tree[]): Place {
  const [first] = parts;
  const { from, to } = parts.length > 1 ? { from: first.from, to: parts.at(-1)!.to } : bare(first);
  return { from, to };
}
/** Opens every group in turn, and gives the boxes that are no groups. */
// TRLC-LINKS: REQ-SND-966
function opened(d: Definition, { g }: Read, depth = 0): string[] {
  expect(depth).toBeLessThan(6);
  const now = grouped(d, ROOM, g);
  const groups = groupsOf(now);
  const names = groups.map((x) => bare(x).t === "bundle" && x.name.split("#")[0]);
  expect(new Set(names).size).toBe(groups.length);
  const own = g.boxes(now.body).filter((t) => !names.includes(t));
  return [
    ...own,
    ...groups.flatMap((x) => {
      const inside = groupIn(d, x.name)!;
      const { from, to } = bare(inside.body);
      expect({ from, to }).toEqual(placeOf(x.parts));
      return opened(inside, { g, process: d }, depth + 1);
    }),
  ];
}
describe("a sound of many parts", () => {
  // TRLC-LINKS: REQ-SND-966
  function theWholeLibrary(): void {
    const crowded: string[] = [];
    for (const { name, text } of librarySounds()) {
      const r = read(text);
      const all = r.g.boxes(r.process.body);
      const few = r.g.boxes(grouped(r.process, ROOM, r.g).body);
      if (few.length > ROOM) crowded.push(`${name}: ${few.length} of ${all.length}`);
      expect(opened(r.process, r).sort(), name).toEqual(all.sort());
    }
    expect(crowded).toEqual([]);
  }
  test("has at most five boxes, and nothing is lost behind them", theWholeLibrary, 60_000);
  // TRLC-LINKS: REQ-SND-966
  function sameWork(): void {
    const filters = Array.from({ length: 5 }, (_, i) => `fi.${i % 2 ? "low" : "high"}pass(1, ${i + 1}000)`).join(" : ");
    const r = read(`process = *(2) : ${filters} : @(9000) : ma.tanh : *(0.5);`);
    const d = grouped(r.process, ROOM, r.g);
    expect(groupsOf(d).every((x) => x.name.startsWith("Shape the tone"))).toBe(true);
    expect(r.g.boxes(d.body)).toEqual(expect.arrayContaining(["Set the strength", "Delay"]));
  }
  test("has parts of one kind under one name", sameWork);
  // TRLC-LINKS: REQ-SND-966
  function stays(): void {
    const row = (l: string) => read(`process = ma.tanh : ${l} : @(9);`).process;
    const inside = groupIn(row("sin : cos"), "x#1-1.")!;
    expect(inside.before).toMatchObject({ from: 10, to: 17 });
    const more = groupIn(row("sin : abs : cos"), "x#1-1.")!;
    expect(everyPart(more.body).filter((x) => x.t === "name")).toHaveLength(3);
    expect(groupIn(row("sin"), "x#1-2.")).toBeNull();
  }
  test("keeps a group open when a part is put into it", stays);
});

describe("the names in a picture", () => {
  // TRLC-LINKS: REQ-SND-966, REQ-SND-968
  function byAuthor(): void {
    const r = read('// "First valve": warms the tone.\nv1 = ma.tanh;\nv2 = ma.tanh;\nprocess = v1 : v2;');
    expect(r.g.boxes(r.process.body)).toEqual(["First valve", "V2"]);
    const v1 = r.g.definitions.find((d) => d.name === "v1")!;
    expect(saidOf(r.g.text, v1)).toBe("Warms the tone.");
  }
  test("are those that the author wrote in quotes above a part", byAuthor);
  // TRLC-LINKS: REQ-SND-966
  function never(): void {
    for (const { name, text } of librarySounds()) {
      const r = read(text);
      const titles = groupsOf(grouped(r.process, ROOM, r.g)).map((x) => x.name.split("#")[0]);
      expect(new Set(titles).size, `${name}: ${titles}`).toBe(titles.length);
      expect(
        titles.filter((t) => /\d$|More parts|”|once more/.test(t)),
        name,
      ).toEqual([]);
    }
  }
  test("say what a group does, and no two are alike", never, 60_000);
  // TRLC-LINKS: REQ-SND-966, REQ-SND-968
  function ofAVoice(): void {
    const voices = librarySounds().flatMap(({ name, text }) => {
      const { g } = read(text);
      const d = /^(keys|synth)/.test(name) && g.definitions.find((x) => x.name === "voice");
      return d ? [{ name, d, g }] : [];
    });
    expect(voices.length).toBeGreaterThan(20);
    for (const { name, d, g } of voices) {
      const boxes = (x: Tree) =>
        drawn({ ...d, body: x }, { ...g, arity: () => undefined, look: LOOKS.lying }).boxes.map((b) => b.title);
      const titles = boxes(grouped(d, ROOM, { ...g, boxes }).body);
      expect(
        titles.filter((t) => /More parts|Taken as written|”|once more/.test(t)),
        `${name}: ${titles}`,
      ).toEqual([]);
    }
  }
  test("say it inside the voice of an instrument as well", ofAVoice, 60_000);
});
describe("many wires out of one part", () => {
  const wires = (n: number, late = false): Wire[] =>
    Array.from({ length: n }, (_, signal) => ({
      d: `M0,${signal}`,
      x: 5,
      y: signal,
      source: { from: 0, to: 9 },
      signal,
      late,
    }));
  // TRLC-LINKS: REQ-SND-966
  function asOne(): void {
    const { cables, single } = cablesIn([...wires(8), ...wires(8, true)]);
    expect(cables.map((c) => c.wires.length)).toEqual([8, 8]);
    expect(middleOf(cables[0]).signal).toBe(4);
    expect(single).toEqual([]);
  }
  test("are one thick wire, and those that go back another", asOne);
  // TRLC-LINKS: REQ-SND-966
  function few(): void {
    expect(cablesIn(wires(2))).toEqual({ cables: [], single: wires(2) });
  }
  test("stay as they are when they are left and right", few);
});

describe("a box of an instrument", () => {
  const TEXT = `import("inst.lib");
tone = hslider("Bark", 0.5, 0, 1, 0.01), in.syncMenu;
half = hslider("Half", 0.5, 0, 1, 0.01) * loud;
loud = 0.5;
process = tone, in.envelope(0.1, 0.1, 0.5, 0.1), half, in.saw(220);
`;
  // TRLC-LINKS: REQ-SND-967
  function knobsOnly(): void {
    const { g, process } = read(TEXT);
    const arity = () => undefined;
    const { boxes } = drawn(process, { text: TEXT, definitions: g.definitions, arity, look: LOOKS.lying });
    const says = Object.fromEntries(boxes.map((b) => [b.code.split("(")[0], givesKnobs(b, g.definitions)]));
    expect(says).toMatchObject({ tone: true, "in.envelope": true, half: false, "in.saw": false });
  }
  test("is known to give out knobs only when it is made of nothing else", knobsOnly);
});
