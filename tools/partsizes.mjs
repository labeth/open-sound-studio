// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What each part of the shelf adds to a sound on the unit: it is built as a sound of its own, less a sound that only has
// the same ends. What was measured already, with this text, is not built again.
//
//   SOUNDC=soundc node tools/partsizes.mjs SHELF OUT.json [ID...]
//
// SHELF holds shelf.json and shelf/ID.dsp (npm run index); the files that the parts name are found in library/lib.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "./texts.mjs";

const { measuredOf, readModule } = await import("../src/lib/ohx.ts");

const HEAD = `declare name "Part";
declare author "open-helixlt contributors";
declare license "GPL-3.0-or-later";
declare helix_module "org.openhelix.part";
declare helix_class "utility";
declare helix_size "large";
import("stdfaust.lib");
`;
const PLAIN = { "1-1": "_", "1-2": "_ <: _,_", "2-1": "_,_ :> _", "2-2": "_,_" };
const LIB = join(import.meta.dirname, "../../open-sharc-sounds/library/lib");
const soundc = process.env.SOUNDC ?? "soundc";
const FIELDS = ["cycles", "code", "state", "data"];

// TRLC-LINKS: REQ-SND-993
export function wholePart(text) {
  return `${HEAD}${text}\nprocess = borrowed;\n`;
}
/** Nothing adds less than nothing: a part that lets the compiler leave something out counts as 0. */
// TRLC-LINKS: REQ-SND-993
export function added(part, plain) {
  return Object.fromEntries(FIELDS.map((k) => [k, Math.max(0, part[k] - plain[k])]));
}
/** Large, so that no part is refused for its size. */
// TRLC-LINKS: REQ-SND-993
class Bench {
  // TRLC-LINKS: REQ-SND-993
  constructor() {
    this.dir = mkdtempSync(join(tmpdir(), "parts-"));
    this.plain = new Map();
  }
  // TRLC-LINKS: REQ-SND-993
  async size(source) {
    const [from, to] = ["dsp", "ohx"].map((e) => join(this.dir, `part.${e}`));
    writeFileSync(from, source);
    execFileSync(soundc, ["build", from, "-o", to, "-I", LIB], { stdio: ["ignore", "ignore", "pipe"] });
    return measuredOf(await readModule(new Uint8Array(readFileSync(to))));
  }
  /** Of a sound that only has these ends. */
  // TRLC-LINKS: REQ-SND-993
  async bare(ends) {
    if (!this.plain.has(ends)) this.plain.set(ends, await this.size(`${HEAD}process = ${PLAIN[ends]};\n`));
    return this.plain.get(ends);
  }
}
/** The sizes of the parts that still have the text that was measured, without its digest: for the page. */
// TRLC-LINKS: REQ-SND-993
export function stillTrue(sizes, digestOf) {
  const right = Object.entries(sizes).filter(([id, { of }]) => of === digestOf(id));
  return Object.fromEntries(right.map(([id, { of: _, ...size }]) => [id, size]));
}
/** What says which text of a part was measured. */
// TRLC-LINKS: REQ-SND-993
export function digest(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
/** The parts that have no size yet, or had another text when they were measured. */
// TRLC-LINKS: REQ-SND-993
export function unmeasured(kinds, sizes, digestOf) {
  return kinds.filter(({ id }) => sizes[id]?.of !== digestOf(id));
}
/** Takes the place of the file at once, so that a run that is stopped leaves a whole one. */
// TRLC-LINKS: REQ-SND-993
function keep(out, sizes) {
  const sorted = Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(`${out}.new`, `${JSON.stringify(sorted, null, 1)}\n`);
  renameSync(`${out}.new`, out);
}
/** Undefined for a part that the compiler refuses; its words are told. */
// TRLC-LINKS: REQ-SND-993
async function sizeOfPart(bench, text, { id, nIn, nOut }) {
  try {
    return { of: digest(text), ...added(await bench.size(wholePart(text)), await bench.bare(`${nIn}-${nOut}`)) };
  } catch (e) {
    const words = String(e.stderr ?? e.message).trim();
    console.log(`${id}: not built: ${words.split("\n").slice(0, 2).join(" | ")}`);
  }
}
/** The sizes in the file, of the parts that the shelf still has. */
// TRLC-LINKS: REQ-SND-993
function sizesIn(out, kinds) {
  const all = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
  return Object.fromEntries(kinds.filter(({ id }) => all[id]).map(({ id }) => [id, all[id]]));
}
// TRLC-LINKS: REQ-SND-993
async function measureAll(shelf, out, asked) {
  const kinds = JSON.parse(readFileSync(join(shelf, "shelf.json"), "utf8")).flatMap((x) => x.kinds);
  const texts = new Map(kinds.map(({ id }) => [id, readFileSync(join(shelf, "shelf", `${id}.dsp`), "utf8")]));
  const sizes = sizesIn(out, kinds);
  const wanted = asked.length ? kinds.filter(({ id }) => asked.includes(id)) : kinds;
  const todo = unmeasured(wanted, sizes, (id) => digest(texts.get(id)));
  const bench = new Bench();
  try {
    for (const kind of todo) {
      sizes[kind.id] = await sizeOfPart(bench, texts.get(kind.id), kind);
      keep(out, sizes);
    }
  } finally {
    rmSync(bench.dir, { recursive: true, force: true });
  }
  const refused = todo.filter(({ id }) => !sizes[id]).length;
  const there = Object.values(sizes).filter(Boolean).length;
  console.log(`${there} of ${kinds.length} parts have a size, ${refused} were not built`);
}
if (process.argv[1] === import.meta.filename) {
  const [shelf, out, ...asked] = process.argv.slice(2);
  if (!out) throw new Error("Which folder with the shelf, and which file for the sizes?");
  await measureAll(shelf, out, asked);
}
