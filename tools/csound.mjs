// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The programs of a library sound in C for the page: the source and library/host/page.c, compiled by
// Emscripten's emcc. They look like programs of Faust to the preview engine.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "../../open-sharc-sounds");
const HOST = join(root, "library/host");
const INCLUDED = [HOST, join(root, "library/lib"), join(root, "crates/soundpack/abi")];
const FLAGS = [
  "-O2",
  "-Wall",
  "-Werror",
  "-ffp-contract=off", // the unit rounds each operation
  "-sSTANDALONE_WASM",
  "--no-entry",
  `-sINITIAL_MEMORY=${32 << 20}`, // the longest response, its spectra and the largest state
  "-sALLOW_MEMORY_GROWTH=0",
  ...INCLUDED.map((d) => `-I${d}`),
];
/** What each program depends on beside its own source. */
// TRLC-LINKS: REQ-SND-719, REQ-SND-783
export const cRules = () =>
  INCLUDED.flatMap((d) => readdirSync(d).map((f) => join(d, f)))
    .filter((f) => /\.[ch]$/.test(f))
    .map((f) => readFileSync(f));
/** Is there a compiler for them? */
// TRLC-LINKS: REQ-SND-783
export function hasEmcc() {
  try {
    execFileSync("emcc", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
/** What the engine has to know of a program: it is asked, not guessed from the source. */
// TRLC-LINKS: REQ-SND-783
function shapeOf(code, { params }) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(code)).exports;
  x.init(0, 48000);
  const [nIn, nOut, controls] = [0, 1, 2].map(x.count);
  const same = params.every((p, i) => x.getParamValue(0, i) === Math.fround(p.def));
  if (controls !== params.length || !same) throw new Error("its panel names other controls than its program has");
  return { size: x.channels(), nIn, nOut };
}
/** Compiles one half of a sound. */
// TRLC-LINKS: REQ-SND-783
export function compileC(source, half, info) {
  const to = join(mkdtempSync(join(tmpdir(), "csound-")), "main.wasm");
  try {
    execFileSync("emcc", [...FLAGS, `-Dhelix_part=${half}`, join(HOST, "page.c"), source, "-o", to], { stdio: "pipe" });
    const code = readFileSync(to);
    return { code, shape: { main: shapeOf(code, info), effect: null } };
  } finally {
    rmSync(dirname(to), { recursive: true });
  }
}
