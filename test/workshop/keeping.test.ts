// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A part that the player keeps from one sound stands in another one and does there what it did.
import { describe, expect, test } from "vitest";
import type { SourceFile } from "../../src/lib/bundle.ts";
import { addFiles, parseBundle } from "../../src/lib/bundle.ts";
import { alone, keysOf, type Texts, textsOf } from "../../src/lib/partfile.ts";
import { borrowed, endOf, goesAt } from "../../src/workshop/borrow.ts";
import { changed } from "../../src/workshop/edit.ts";
import { type Keeping, kept, withOrigin } from "../../src/workshop/keeping.ts";
import { offeredIn } from "../../src/workshop/numbers.ts";
import { isDeaf } from "../../src/workshop/ownshelf.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import type { Kind } from "../../src/workshop/shelf.ts";
import {
  type Beginning,
  beginning,
  goodWithLibrary,
  heard,
  libraryFile,
  PLAYED,
  placesIn,
  withWay,
} from "./helpers.ts";
import { boxes, partText } from "./shelfparts.ts";

const OF = { title: "My rough one", author: "Ada", license: "MIT" };
const keeping = (text: string, more: Partial<Keeping> = {}): Keeping => ({
  ...{ program: parse(text), files: libraryFile, own: [], values: {}, of: OF },
  ...more,
});
const kindOf = (t: Texts): Kind => ({
  ...{ id: "part:1", from: "your own parts", title: t.title, says: t.says, tags: [], bright: 0, nIn: 1, nOut: 1 },
});
/** Another sound with the part behind its last one. */
// TRLC-LINKS: REQ-SND-990
async function inAnother(t: Texts, which: Beginning): Promise<string> {
  const spot = (await placesIn(beginning(which))).at(-1)!;
  const goes = goesAt(kindOf(t), "Tone", { s: spot, end: endOf(spot, 1) })!;
  expect(goes.where).toBe("here");
  return withWay(beginning(which), borrowed(kindOf(t), withOrigin(t), goes));
}

describe("a part that is kept", () => {
  // TRLC-LINKS: REQ-SND-987, REQ-SND-990
  async function doesWhatItDid(): Promise<void> {
    const text = beginning("guitar");
    const t = kept("make_it_rough", keeping(text, { values: { Rough: 35 } }));
    expect(t).toMatchObject({ title: "Make it rough", author: "Ada", license: "MIT", files: [] });
    expect(t.says).toMatch(/^Pushes the guitar against a soft ceiling/);
    expect(t.text).toContain("// From “My rough one” by Ada, MIT.");
    expect(textsOf(t, new Set())).toMatchObject({ title: "Make it rough" });
    // the knob is a number now, and stands where the knob stood
    const all = allDefinitions(parse(t.text));
    const [n] = offeredIn(all[0].body, { text: t.text, all, outer: all[0] });
    expect(n).toMatchObject({ t: "number", take: { name: "Rough", lo: 0, hi: 40 }, x: { text: "35" } });
    const was = await heard(changed(text, []).replace(/^process.*$/m, "process = make_it_rough;"), PLAYED.guitar, {
      Rough: 35,
    });
    const now = await heard(alone(t), PLAYED.guitar);
    const apart = was.wave.reduce((m, x, i) => Math.max(m, Math.abs(x - now.wave[i])), 0);
    expect(apart).toBeLessThan(0.001);
  }
  test("has its knobs as numbers and gives the same sound", doesWhatItDid);
  // TRLC-LINKS: REQ-SND-990
  async function standsInAnother(which: Beginning): Promise<void> {
    const t = kept("make_it_rough", keeping(beginning("guitar")));
    const text = await inAnother(t, which);
    expect(text).toContain("make_it_rough");
    expect((await heard(text, PLAYED[which])).loud).toBeGreaterThan(-40);
  }
  test.each<Beginning>(["guitar", "keys"])("stands in another sound (%s)", standsInAnother);
  // TRLC-LINKS: REQ-SND-980, REQ-SND-990
  async function keepsItsOrigin(): Promise<void> {
    const { k } = boxes.flatMap((b) => b.kinds.map((x) => ({ k: x }))).find(({ k: x }) => x.nIn === 1 && x.nOut === 1)!;
    const spot = (await placesIn(beginning("guitar"))).at(-1)!;
    const way = borrowed(k, partText(k), { where: "here", spot });
    const t = kept(way.mark, keeping(withWay(beginning("guitar"), way)));
    expect(t.text).toContain(`// From “${k.from}” by`);
    expect(t.text).not.toContain("My rough one");
    expect(t.says).not.toContain("From “");
    await goodWithLibrary(alone(t));
  }
  test.skipIf(!boxes.length)("that was borrowed still names the sound that it is from", keepsItsOrigin);
  // TRLC-LINKS: REQ-SND-992
  async function bringsItsFiles(): Promise<void> {
    const own: SourceFile[] = [
      { name: "mine.lib", text: 'deep = library("deeper.lib").x;\n' },
      { name: "deeper.lib", text: "x = *(2);\n" },
      { name: "other.lib", text: "y = 1;\n" },
    ];
    const text = 'my = library("mine.lib");\npart = my.deep;\nprocess = part;';
    const files = (name: string) => {
      const f = own.find((x) => x.name === name);
      return f && parse(f.text);
    };
    const t = kept("part", keeping(text, { own, files }));
    expect(t.files.map((f) => f.name)).toEqual(["mine.lib", "deeper.lib"]);
    expect(textsOf(t, new Set()).files).toHaveLength(2);
    const source = addFiles("process = _;\n", t.files);
    expect(parseBundle(source).files).toEqual(t.files);
    expect(addFiles(source, [{ name: "mine.lib", text: "z = 1;\n" }]), "what is there stays").toBe(source);
  }
  test("brings the files of its sound that it needs", bringsItsFiles);
  // TRLC-LINKS: REQ-SND-991
  async function saysWhereFrom(): Promise<void> {
    const guitar = await placesIn(beginning("guitar"));
    const t = { title: "Fuzz", author: "", license: "", text: '// "Fuzz": Buzzes.\nborrowed = *(2);\n' };
    expect(withOrigin(t)).toBe('// "Fuzz": Buzzes.\n// From “Fuzz” by somebody, no licence.\nborrowed = *(2);\n');
    // however its maker has written it
    for (const text of [
      "borrowed=*(2);",
      "/* borrowed = 1 */ borrowed\n  = *(2);",
      "// borrowed =\n\nborrowed = *(2);",
    ]) {
      const now = withOrigin({ ...t, text });
      expect(now).toContain("\n// From “Fuzz” by somebody, no licence.\nborrowed".slice(text.startsWith("b") ? 1 : 0));
      const spot = guitar.at(-1)!;
      const taken = withWay(
        beginning("guitar"),
        borrowed(kindOf({ ...t, says: "", files: [] }), now, { where: "here", spot }),
      );
      expect((await heard(taken, PLAYED.guitar)).loud).toBeGreaterThan(-40);
    }
    const named = { ...t, text: "// From “X” by Y, MIT.\nborrowed = *(2);\n" };
    expect(withOrigin(named)).toBe(named.text);
  }
  test("from a file says where it is from", saysWhereFrom);
  // TRLC-LINKS: REQ-SND-982, REQ-SND-990
  async function hearsTheKey(): Promise<void> {
    const t = kept("follow_the_key", keeping(beginning("keys")));
    const keys = keysOf(t.text);
    expect(keys).toEqual(["gate", "gain"]);
    const [guitar, piano] = await Promise.all((["guitar", "keys"] as const).map((w) => placesIn(beginning(w))));
    expect(isDeaf({ keys }, { where: "here", spot: guitar[0] }, guitar[0])).toBe(true);
    expect(isDeaf({ keys }, { where: "here", spot: piano[0] }, piano[0])).toBe(false);
    expect(isDeaf({ keys }, { where: "keys", spot: piano[0] }, piano[0]), "behind all keys").toBe(true);
  }
  test("that listens to the key goes only where there is one", hearsTheKey);
});
