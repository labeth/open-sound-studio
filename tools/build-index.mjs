// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds public/library from ../open-sharc-sounds/library: every sound compiled for the preview, its control panel, its
// presets and its print (what it does to the test phrase of its kind).
//   STUDIO_LIBRARY  library folders that go before ../open-sharc-sounds/library, separated by ':'
//   FAUST_WASM      folder of the Faust compiler (tools/copy-faust.mjs)
//   PATH            with emcc of Emscripten on it, the sounds in C can be heard too
//   SOUNDC          the unit's builder; with it each sound also gets its unit file and its size, and the library is
//                   meant to be complete: then sounds in C need emcc
//   UNIT_MINUTES    starts no more unit files after this time; the next run goes on where it stopped
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { DEFAULT_SOURCE, phrase } from "../src/audio/phrases.ts";
import { renderPrint } from "../src/audio/print.ts";
import { collect } from "../src/lib/bundle.ts";
import { READY } from "../src/lib/ready.ts";
import { copyFaust, loadFaust } from "./copy-faust.mjs";
import { compileC, cRules, hasEmcc } from "./csound.mjs";
import "./texts.mjs";

const { compileSound, LIBRARIES, specOf: moduleSpec } = await import("../src/lib/faustmodule.ts");
const { infoFromC } = await import("../src/lib/source.ts");
const { allFunctions } = await import("./functions.mjs");
const { digest, stillTrue } = await import("./partsizes.mjs");
const { buildShelf } = await import("./shelf.mjs");
const { builderHash, isUnproven, unitFile } = await import("./unitfiles.mjs");

const root = join(import.meta.dirname, "..");
const shipped = join(root, "public/library");
/** Written beside it and put in its place at the end, so that a stopped build leaves the old library. */
const out = join(root, ".cache/library");
const cache = join(root, ".cache/index");
const NOT_SOUNDS = ["test", "tests", "target"];
/** Builds of the unit file that run at once. */
const JOBS = 2;

// --- what there is ---
// TRLC-LINKS: REQ-SND-718
function filesOf(dir) {
  const all = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
  return all
    .filter(
      (p) =>
        !relative(dir, p)
          .split("/")
          .some((part) => NOT_SOUNDS.includes(part)),
    )
    .sort()
    .map((path) => ({ path, rel: relative(dir, path) }));
}
/** The files of all folders; a file of an earlier folder hides one of the same name in a later one. */
// TRLC-LINKS: REQ-SND-718
function library() {
  const dirs = [...(process.env.STUDIO_LIBRARY ?? "").split(":"), join(root, "../open-sharc-sounds/library")].filter(
    (d) => d && existsSync(d),
  );
  const first = new Map();
  for (const f of dirs.flatMap(filesOf)) if (!first.has(f.rel)) first.set(f.rel, f);
  return [...first.values()];
}
// TRLC-LINKS: REQ-SND-718
const beside = (path, ext) => path.replace(/\.(dsp|c)$/, ext);
// TRLC-LINKS: REQ-SND-718
const isSound = ({ path }) => path.endsWith(".dsp") || (path.endsWith(".c") && existsSync(beside(path, ".ui.json")));
const READY_SOUNDS = new Set(READY.flatMap((r) => r.chain.map(([module]) => module)));
// TRLC-LINKS: REQ-SND-777
const inReady = ({ rel }) => READY_SOUNDS.has(beside(rel, "").replaceAll("/", "."));
// TRLC-LINKS: REQ-SND-718
const hashOf = (...parts) =>
  parts
    .reduce((h, p) => h.update(p), createHash("sha256"))
    .digest("hex")
    .slice(0, 24);

// --- one sound ---
/** Compiles a Faust sound: files for the preview, and what the index says of it. */
// TRLC-LINKS: REQ-SND-717, REQ-SND-719
function compile(faust, source) {
  const r = compileSound(faust, source, "");
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.line ? `line ${d.line}: ` : ""}${d.message}`).join("; "));
  const { info, spec } = r;
  const halves = [spec, spec.second].filter(Boolean);
  const files = halves
    .flatMap((h, n) => [
      [`${n}.main.wasm`, h.main],
      [`${n}.effect.wasm`, h.effect],
    ])
    .filter(([, p]) => p);
  const shape = halves.map((h) => ({ main: shapeOf(h.main), effect: h.effect && shapeOf(h.effect) }));
  return {
    files: files.map(([name, p]) => [name, p.code]),
    entry: { info, shape, print: renderPrint(spec, phrase(DEFAULT_SOURCE[info.cls])) },
  };
}
// TRLC-LINKS: REQ-SND-719
const shapeOf = ({ size, nIn, nOut }) => ({ size, nIn, nOut });
/** Notes alone make no sound, so they have no print. */
// TRLC-LINKS: REQ-SND-717
const printOf = (spec, { cls }) => (cls === "midi" ? null : renderPrint(spec, phrase(DEFAULT_SOURCE[cls])));
/** Compiles a sound in C; one for the whole unit is a program for each DSP. */
// TRLC-LINKS: REQ-SND-717, REQ-SND-783
function compileCSound(path, source) {
  const info = infoFromC(source, readFileSync(beside(path, ".ui.json"), "utf8"));
  const halves = (info.size === "unit" ? [0, 1] : [0]).map((n) => compileC(path, n, info));
  const shape = halves.map((h) => h.shape);
  const whole = { ...info, nIn: shape[0].main.nIn, nOut: shape.at(-1).main.nOut };
  const parts = halves.map(({ code, shape: s }) => ({ main: { ...s.main, code }, effect: null }));
  const spec = moduleSpec(whole, {
    key: "",
    ...parts[0],
    second: parts[1] ? moduleSpec(whole, { key: "", ...parts[1], second: null }) : null,
  });
  return {
    files: halves.map((h, n) => [`${n}.main.wasm`, h.code]),
    entry: { info: whole, shape, print: printOf(spec, info) },
  };
}
/** The same, kept until the source, the shared files or the studio's own rules change. */
// TRLC-LINKS: REQ-SND-719
function kept(dir, make) {
  const entryFile = join(dir, "entry.json");
  if (existsSync(entryFile)) return JSON.parse(readFileSync(entryFile, "utf8"));
  const { files, entry } = make();
  mkdirSync(dir, { recursive: true });
  for (const [name, bytes] of files) writeFileSync(join(dir, name), bytes);
  writeFileSync(entryFile, JSON.stringify(entry));
  return entry;
}
// TRLC-LINKS: REQ-SND-717, REQ-SND-718
function preview(ctx, path, dir) {
  const source = readFileSync(path, "utf8");
  if (path.endsWith(".dsp")) return { lang: "faust", ...kept(dir, () => compile(ctx.faust, source)) };
  if (ctx.emcc) return { lang: "c", ...kept(dir, () => compileCSound(path, source)) };
  const info = infoFromC(source, readFileSync(beside(path, ".ui.json"), "utf8"));
  return { lang: "c", info, shape: null, print: null };
}
// TRLC-LINKS: REQ-SND-718
const presetsOf = (path) =>
  existsSync(beside(path, ".presets.json"))
    ? JSON.parse(readFileSync(beside(path, ".presets.json"), "utf8")).presets
    : [];
/** The text of a sound. One in C brings its own headers, as nobody else has them. */
// TRLC-LINKS: REQ-SND-726, REQ-SND-727
function sourceText(path) {
  const text = readFileSync(path, "utf8");
  if (path.endsWith(".dsp")) return text;
  const places = [dirname(path), join(root, "../open-sharc-sounds/library/lib")];
  return collect(text, async (name) => {
    const file = places.map((d) => join(d, name)).find((f) => existsSync(f));
    return file ? readFileSync(file, "utf8") : null;
  });
}
/** The files beside a source, which also go into the unit file. */
// TRLC-LINKS: REQ-SND-731
const besides = (path) =>
  [beside(path, ".ui.json"), beside(path, ".presets.json")].filter((f) => existsSync(f)).map((f) => readFileSync(f));
/** What the entry says of the unit file, with the digest of its bytes: nothing more than that there is none, when it was
 * not built. */
// TRLC-LINKS: REQ-SND-731, REQ-SND-792
function ofUnit(slug, path, unit) {
  const said = isUnproven(path) ? { experimental: true } : {};
  if (!unit) return { ohx: null, ...said };
  const { unitId, measured } = unit;
  return { ohx: `s/${slug}.ohx`, unitId, ...said, measured };
}
/** The entry of a sound; its files are copied to the library folder of the page. */
// TRLC-LINKS: REQ-SND-718, REQ-SND-731
async function entryOf(ctx, { path, rel }) {
  const slug = beside(rel, "").replace(/[^\w-]+/g, "-");
  const rules = extname(path) === ".c" ? [ctx.cBase, ...besides(path)] : [];
  const dir = join(cache, hashOf(ctx.base, readFileSync(path), ...rules));
  const p = preview(ctx, path, dir);
  mkdirSync(dir, { recursive: true });
  const source = await sourceText(path);
  const unitHash = hashOf(ctx.shared, builderHash(), source, ...besides(path));
  const unit = await unitFile(path, join(cache, `${unitHash}.ohx`)).catch(
    (e) => void ctx.failed.push(`${rel}: ${e.message}`),
  );
  // TRLC-LINKS: REQ-SND-718
  const to = (name) => join(out, "s", `${slug}.${name}`);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".wasm"))) cpSync(join(dir, f), to(f));
  writeFileSync(to(extname(path).slice(1)), source);
  if (p.lang === "c") cpSync(beside(path, ".ui.json"), to("ui.json"));
  if (unit) cpSync(unit.file, to("ohx"));
  return { slug, ...p, presets: presetsOf(path), ...ofUnit(slug, path, unit) };
}

// --- all of them ---
/** Shared Faust files, which sounds import by name. */
// TRLC-LINKS: REQ-SND-701
function shareLibraries(faust, files) {
  const libs = files.filter((f) => f.path.endsWith(".lib"));
  for (const { path } of libs) {
    cpSync(path, join(out, "lib", basename(path)));
    faust.module.FS.writeFile(`${LIBRARIES}/${basename(path)}`, readFileSync(path));
  }
  return libs.map((l) => l.path);
}
/** What every compiled preview depends on beside its own source. */
// TRLC-LINKS: REQ-SND-719
function baseHash(faust, shared) {
  const rules = [
    "lib/faustui.ts",
    "lib/faustmodule.ts",
    "audio/dsp.ts",
    "audio/voices.ts",
    "audio/print.ts",
    "audio/phrases.ts",
  ].map((f) => join(root, "src", f));
  return hashOf(faust.version, shared, ...rules.map((f) => readFileSync(f)));
}
// TRLC-LINKS: REQ-SND-718
async function entries(ctx, sounds) {
  const done = [];
  // The unit files of the ready presets come first, in case there is no time for all.
  const queue = sounds.map((s, i) => [s, i]).sort(([a], [b]) => inReady(b) - inReady(a));
  // TRLC-LINKS: REQ-SND-718
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [s, i] = next;
      await entryOf(ctx, s).then(
        (e) => (done[i] = e),
        (e) => ctx.failed.push(`${s.rel}: ${e.message}`),
      );
    }
  };
  await Promise.all(Array.from({ length: JOBS }, work));
  return done.filter(Boolean);
}
/** A library that lacks something is not put in the place of the old one. */
// TRLC-LINKS: REQ-SND-793
function stopAtFailures(failed) {
  if (!failed.length) return;
  for (const x of failed) console.error(`  failed  ${x}`);
  console.error(`library: ${failed.length} failed, and the page keeps the library that it had`);
  process.exit(1);
}
/** A library with unit files is one for people: it is not made when some of its sounds could not be heard. */
// TRLC-LINKS: REQ-SND-793
function needsEmcc(emcc, files) {
  const mute = files.filter((f) => f.path.endsWith(".c")).map((f) => f.rel);
  if (emcc || !mute.length) return;
  if (process.env.SOUNDC) stopAtFailures(mute.map((rel) => `${rel}: it cannot be heard without emcc of Emscripten`));
  console.log("  emcc is missing: the sounds in C cannot be heard in this page");
}
/** The sizes of the parts whose text is still the one that was measured, for the page. */
// TRLC-LINKS: REQ-SND-993
function shareSizes() {
  const file = join(root, "../open-sharc-sounds/library/partsizes.json");
  const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  // TRLC-LINKS: REQ-SND-993
  const textOf = (id) => join(out, "shelf", `${id}.dsp`);
  const there = Object.fromEntries(Object.entries(all).filter(([id]) => existsSync(textOf(id))));
  const sizes = stillTrue(there, (id) => digest(readFileSync(textOf(id), "utf8")));
  writeFileSync(join(out, "partsizes.json"), JSON.stringify(sizes));
}
/** The parts that the sounds in Faust lend to others, kept until a sound or a rule of the shelf changes. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-981
function shelfOf({ faust, base }, sounds, libs) {
  const own = ["change", "comment", "edit", "keys", "lexer", "lift", "measure", "parse", "probe", "scopes"];
  const files = [...own, "shelf", "shelfwords", "tree"].map((f) => join(root, `src/workshop/${f}.ts`));
  const rules = [...files, join(root, "tools/shelf.mjs")];
  const hash = hashOf(base, ...rules.map((f) => readFileSync(f)));
  const all = sounds
    .filter((s) => s.lang === "faust")
    .map(({ slug, info }) => ({ slug, info, source: readFileSync(join(out, "s", `${slug}.dsp`), "utf8") }));
  // TRLC-LINKS: REQ-SND-981
  const kept = async (s, make) => {
    const file = join(cache, `${hashOf(hash, s.slug, s.source)}.shelf.json`);
    if (!existsSync(file)) writeFileSync(file, JSON.stringify(await make()));
    return JSON.parse(readFileSync(file, "utf8"));
  };
  return buildShelf(faust, all, { out, libraries: libs.map((f) => [f, readFileSync(f, "utf8")]), kept });
}
// TRLC-LINKS: REQ-SND-718
async function main() {
  const files = library();
  const emcc = hasEmcc();
  needsEmcc(emcc, files.filter(isSound));
  copyFaust();
  rmSync(out, { recursive: true, force: true });
  for (const d of ["s", "lib"]) mkdirSync(join(out, d), { recursive: true });
  const faust = await loadFaust();
  const libs = shareLibraries(faust, files);
  const shared = hashOf(...libs.map((f) => readFileSync(f)));
  const cBase = hashOf(String(emcc), ...cRules());
  const ctx = { faust, shared, base: baseHash(faust, shared), emcc, cBase, failed: [] };
  const sounds = await entries(ctx, files.filter(isSound));
  stopAtFailures(ctx.failed);
  writeFileSync(join(out, "index.json"), JSON.stringify({ libs: libs.map((l) => basename(l)), sounds }));
  writeFileSync(join(out, "functions.json"), JSON.stringify(allFunctions(faust)));
  const shelf = await shelfOf(ctx, sounds, libs);
  shareSizes();
  rmSync(shipped, { recursive: true, force: true });
  renameSync(out, shipped);
  const built = sounds.filter((s) => s.ohx).length;
  console.log(`library: ${sounds.length} sounds, ${built} with a unit file, ${libs.length} shared files`);
  console.log(`shelf: ${shelf.parts} parts of sounds in ${shelf.boxes} boxes`);
}
await main();
