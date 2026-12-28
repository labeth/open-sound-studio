// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Files of parts: one that is right comes back whole; one that is broken, or made to do harm, is refused in words.
import { describe, expect, test, vi } from "vitest";
import { LIBRARIES } from "../../src/lib/faustmodule.ts";
import { FAUST_FILES } from "../../src/lib/faustnames.ts";
import type { OwnPart } from "../../src/workshop/ownpart.ts";
import { faust } from "../helpers.ts";

vi.mock("../../src/lib/faust.ts", () => import("../faustmock.ts"));
const { clashes, filesNamed, keysOf, MOST, partFile, readPart, textsOf, Unfit } = await import(
  "../../src/lib/partfile.ts"
);

const SHARED = new Set(["guitar.lib"]);
const PART: OwnPart = {
  id: "part:mine",
  title: "Soft edge",
  says: "Rounds off the loudest places.",
  author: "Ada",
  license: "GPL-3.0-or-later",
  text: '// "Soft edge": rounds off.\nborrowed = *(amount) : sh.soft\nwith {\n    amount = 3;\n    sh = library("shape.lib");\n};\n',
  files: [{ name: "shape.lib", text: 'import("stdfaust.lib");\nsoft = ma.tanh;\n' }],
  nIn: 1,
  nOut: 1,
  keys: [],
  made: 5,
};
type Fields = Record<string, unknown>;
// TRLC-LINKS: REQ-SND-991
async function bytesOf(p: OwnPart, change: Fields = {}): Promise<Uint8Array> {
  const it = JSON.parse(await partFile(p).text()) as Fields;
  return new TextEncoder().encode(JSON.stringify({ ...it, ...change }));
}
// TRLC-LINKS: REQ-SND-991
async function readAgain(change: Fields = {}) {
  return readPart(await bytesOf(PART, change), SHARED);
}
const one = (body: string) => `borrowed = ${body};\n`;
const file = (name: string, text = "soft = _;") => [{ name, text }];

describe("the file of a part", () => {
  // TRLC-LINKS: REQ-SND-990, REQ-SND-991
  async function comesBack(): Promise<void> {
    const r = await readAgain();
    if (!r.ok) throw new Error(r.why);
    const { id, made, stranger, ...it } = r.part;
    const { id: was, made: before, ...mine } = PART;
    expect(it).toEqual(mine);
    expect(stranger).toBe(true);
    expect(id).not.toBe(was);
    expect(made).toBeGreaterThan(before);
  }
  test("comes back whole, as a stranger's with an id of its own", comesBack);
  // TRLC-LINKS: REQ-SND-991
  async function isNotBelieved(): Promise<void> {
    const lies = { nIn: 2, nOut: 2, keys: ["freq"], id: "part:mine", made: 1, stranger: false, more: { a: 1 } };
    const r = await readAgain(lies);
    if (!r.ok) throw new Error(r.why);
    expect(r.part).toMatchObject({ nIn: 1, nOut: 1, keys: [], stranger: true });
    expect(Object.keys(r.part)).not.toContain("more");
    expect([r.part.id, r.part.made]).not.toEqual(["part:mine", 1]);
  }
  test("is asked for its program, and not for what it says of it", isNotBelieved);
  // TRLC-LINKS: REQ-SND-991
  async function takesTheKey(): Promise<void> {
    const text = "borrowed = _*level with { level = gain*gate; f(freq) = freq; };\n";
    expect(keysOf(text)).toEqual(["gate", "gain"]);
    const r = await readAgain({ text, files: [] });
    expect(r).toMatchObject({ ok: true, part: { nIn: 1, nOut: 1, keys: ["gate", "gain"] } });
  }
  test("shows what it takes of the key", takesTheKey);

  // TRLC-LINKS: REQ-SND-991
  async function isRefused(change: Fields, words: string | RegExp): Promise<void> {
    const r = await readAgain(change);
    expect(r.ok, "refused").toBe(false);
    if (!r.ok) expect(r.why).toMatch(words);
  }
  test.each<[string, Fields, string | RegExp]>([
    ["is no part", { kind: "song" }, "This is not the file of a part."],
    ["is of a newer studio", { v: 2 }, "made by a newer studio"],
    ["has no name", { title: " " }, "It has no name."],
    ["has a name that is a number", { title: 7 }, "Its name is missing."],
    ["has a name without an end", { title: "x".repeat(MOST.title + 1) }, "Its name is too long"],
    ["turns the letters of its author round", { author: "Ada\u202egnp" }, "letters that cannot be seen"],
    ["has a licence in two lines", { license: "GPL\nMIT" }, "letters that cannot be seen"],
    ["has a program without an end", { text: `//${"x".repeat(MOST.text)}` }, "Its program is too long"],
    ["has no program", { text: " " }, "Its program is empty."],
    ["defines two things", { text: `${one("_")}process = _;` }, "not one definition"],
    ["defines another thing", { text: "process = _;", files: [] }, "not one definition"],
    ["takes a value in brackets", { text: "borrowed(x) = x;", files: [] }, "not one definition"],
    ["declares something", { text: `declare name "x";\n${one("_")}`, files: [] }, "not one definition"],
    ["cannot be read", { text: "borrowed = (_ ;" }, "Its program cannot be read"],
    ["hides a file in its program", { text: `//@file x.lib\n${one("_")}`, files: [] }, "holds files where none belong"],
    ["uses a function in C", { text: one('ffunction(float f(float), "x.h", "")'), files: [] }, "ffunction"],
    [
      "hides a function in C in wires by number",
      { text: one('route(1,1, ffunction(float f(float), "x.h", ""))'), files: [] },
      "ffunction",
    ],
    ["reads a constant of C", { text: one('fconstant(int n, "x.h")'), files: [] }, "fconstant"],
    ["reads a variable of C", { text: one('fvariable(int n, "x.h")'), files: [] }, "fvariable"],
    ["loads a recording", { text: one("0,0 : soundfile(\"s[url:{'http://x'}]\", 1)"), files: [] }, "soundfile"],
    ["loads from the net", { text: one('library("http://example.com/x.lib").y'), files: [] }, "names a file in a way"],
    ["goes up in the folders", { text: one('component("../../x.dsp")'), files: [] }, "names a file in a way"],
    ["names a file that is not there", { text: one('library("lost.lib").y'), files: [] }, "needs the file lost.lib"],
    ["has a list of files that is none", { files: "x" }, "list of files is missing"],
    ["has too many files", { files: Array(9).fill(PART.files[0]) }, "too many files"],
    ["has one file twice", { files: [PART.files[0], { name: "Shape.lib", text: "a = _;" }] }, "have one name"],
    ["brings a file in a folder", { files: file("a/shape.lib") }, "is not the name of a file"],
    ["brings a file of another kind", { files: file("shape.html") }, "is not the name of a file"],
    ["replaces a file of Faust", { files: file("stdfaust.lib") }, "another stdfaust.lib than the studio has"],
    [
      "replaces a file of Faust in capitals",
      { files: file("STDFAUST.lib") },
      "another STDFAUST.lib than the studio has",
    ],
    ["replaces a file of the library in capitals", { files: file("Guitar.lib") }, "another Guitar.lib than the studio"],
    ["replaces a file of the library", { files: file("guitar.lib") }, "another guitar.lib than the studio has"],
    ["brings a file for nothing", { files: [...PART.files, ...file("idle.lib")] }, "idle.lib and does not use it"],
    ["brings an empty file", { files: file("shape.lib", "") }, "Its file shape.lib is empty."],
    [
      "brings a file that reaches out",
      { files: file("shape.lib", 'soft = ffunction(float f(float), "x.h", "");') },
      "ffunction",
    ],
    [
      "hides a function in C behind a comment that ends with an old line end",
      { files: file("shape.lib", '// soft\rsoft = ffunction(float f(float), "x.h", "");') },
      "ffunction",
    ],
    [
      "hides a file behind such a comment",
      { files: file("shape.lib", '// soft\rimport("../../x.lib");\nsoft = _;') },
      "names a file in a way",
    ],
    [
      "hides a function in C behind a page of notes",
      {
        files: file(
          "shape.lib",
          '<mdoc><equation>component("</mdoc>")</equation></mdoc> soft = ffunction(float f(float), "x.h", ""); // "',
        ),
      },
      "holds notes",
    ],
    ["brings a file that hides files", { files: file("shape.lib", "soft = _;\n//@file b.lib\n") }, "holds files"],
    ["does not compile", { text: one("_ : nothing"), files: [] }, "Its program does not work"],
    ["has three ends", { text: one("_,_,_"), files: [] }, "other ends than one or two signals"],
    ["gives nothing out", { text: one("!"), files: [] }, "Its program does not work"],
  ])("is refused when it %s", (_, change, words) => isRefused(change, words));
  // TRLC-LINKS: REQ-SND-991
  async function noJson(): Promise<void> {
    const why = "This is not the file of a part.";
    for (const bad of ["", "[]", "null", "{", '"x"', "\u0000"])
      expect(await readPart(new TextEncoder().encode(bad), SHARED), bad).toEqual({ ok: false, why });
    expect(await readPart(new Uint8Array([0xff, 0xfe]), SHARED)).toEqual({ ok: false, why });
    const large = await readPart(new Uint8Array(1_000_001), SHARED);
    expect(large).toEqual({ ok: false, why: "The file is too large for a part." });
  }
  test("is refused when it is something else, or larger than any part", noJson);
  // TRLC-LINKS: REQ-SND-991
  function anyFieldWrong(): void {
    const bad = [null, 0, true, [], {}, [null], [{}], { length: 3 }, [{ name: 1, text: 1 }]];
    const fields = ["title", "says", "author", "license", "text", "files"];
    let tried = 0;
    for (const k of fields)
      for (const v of bad.filter((b) => k !== "files" || !(Array.isArray(b) && b.length === 0))) {
        expect(() => textsOf({ ...PART, [k]: v }, SHARED), `${k}: ${JSON.stringify(v)}`).toThrow(/^It/);
        tried++;
      }
    expect(tried).toBe(6 * bad.length - 1);
  }
  test("is refused in words when a field has another type", anyFieldWrong);
});

describe("the files of a part", () => {
  // TRLC-LINKS: REQ-SND-991
  function areFoundInTheProgram(): void {
    const text = 'import("a.lib"); x = library ( "b.lib" ).y; // library("no.lib")\nz = component("c.dsp");';
    expect(filesNamed(text)).toEqual(["a.lib", "b.lib", "c.dsp"]);
  }
  test("are found in its program, but for its comments", areFoundInTheProgram);
  /** Every way in which a program can name a file, with what the page has. */
  const WAYS = ["import", "library", "component"];
  /** (a definition cannot import; a file that the part brings can) */
  const naming = (way: string, name: string) =>
    way === "import"
      ? { text: one('_ with { m = library("mine.lib"); }'), files: file("mine.lib", `import("${name}");\n`) }
      : { text: one(`_ with { x = ${way}("${name}"); }`), files: [] };
  const allowed = (name: string, way: string) => {
    try {
      textsOf({ ...PART, ...naming(way, name) }, SHARED);
      return true;
    } catch (e) {
      expect(e).toBeInstanceOf(Unfit);
      return false;
    }
  };
  // TRLC-LINKS: REQ-SND-991
  function areThoseOfThePage(way: string): void {
    for (const name of [...FAUST_FILES, ...SHARED]) expect(allowed(name, way), name).toBe(true);
    const others = [
      ...[
        "other.lib",
        "other.dsp",
        "STDFAUST.LIB",
        "Stdfaust.lib",
        "Guitar.lib",
        "stdfaust",
        "stdfaust.lib ",
        ".lib",
        "",
      ],
      ...[
        "../stdfaust.lib",
        "./stdfaust.lib",
        "..",
        "lib/../stdfaust.lib",
        "..\\\\stdfaust.lib",
        "/etc/passwd",
        "a/b.lib",
      ],
      ...["http://example.com/stdfaust.lib", "https://example.com/x.lib", "//example.com/x.lib", "file:///x.lib"],
      ...[
        "data:,x.lib",
        "blob:x.lib",
        "stdfaust.lib?x",
        "stdfaust.lib#x",
        "stdfaust.lib%00",
        "stdfaust.ohx",
        "ѕtdfaust.lib",
      ],
    ];
    for (const name of others) expect(allowed(name, way), name).toBe(false);
  }
  test.each(WAYS)("in “%s” are those that come with the page, and no other", areThoseOfThePage);
  // TRLC-LINKS: REQ-SND-991
  async function namesOfFaust(): Promise<void> {
    const { FS } = (await faust()).module;
    const there = FS.readdir(LIBRARIES).filter((n) => n.endsWith(".lib"));
    expect(there.length).toBeGreaterThan(20);
    expect(there.toSorted()).toEqual([...FAUST_FILES].toSorted());
  }
  test("cannot have a name of Faust's own, each of which is known", namesOfFaust);
  // TRLC-LINKS: REQ-SND-992
  function clashWithTheSound(): void {
    const sound = "process = _;\n//@file shape.lib\nround = _;\n//@file same.lib\na = _;\n";
    const files = [...file("shape.lib", "soft = ma.tanh;\n"), ...file("same.lib", "a = _;\n"), ...file("new.lib")];
    expect(clashes(files, sound)).toEqual(["shape.lib"]);
  }
  test("are told when the sound has another one of the name", clashWithTheSound);
});
