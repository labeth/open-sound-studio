// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Puts the Faust compiler beside the page (public/faust): a separate program, built in WebAssembly by
// open-sharc-toolchain (tools/faust-sir/build-wasm.sh), of the same version as the unit's builder.
// FAUST_WASM names another folder with that build.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = join(import.meta.dirname, "..");
export const faustHome = join(root, "public/faust");
const from = resolve(process.env.FAUST_WASM ?? join(root, "../../open-sharc-toolchain/target/faust-wasm/dist"));
/** Loads the compiler for a tool or a test. */
// TRLC-LINKS: REQ-SND-701
export async function loadFaust() {
  const { Faust } = await import(join(faustHome, "faust.mjs"));
  return Faust.load();
}
/** The packer of the compiler's libraries names the file with the folder in which it was made; the page asks for it by
 * its name alone. */
// TRLC-LINKS: REQ-SND-641
export function withoutFolder(text) {
  return text.replace(/\/[\w./-]*\/(libfaust-wasm\.data)/g, "$1");
}
/** The compiler names its own sources in its messages of a fault, with the folder in which it was built. Each name keeps
 * its length, for the program knows where the next one begins. */
// TRLC-LINKS: REQ-SND-641
export function withoutSourceFolder(program) {
  const text = program.toString("latin1");
  return Buffer.from(
    text.replace(/\/[\w./-]*?\/(?=faust-\d+\.\d+\.\d+\/)/g, (folder) => "/".repeat(folder.length)),
    "latin1",
  );
}
// TRLC-LINKS: REQ-SND-641
function nameNoFolder() {
  const [script, program] = ["mjs", "wasm"].map((kind) => join(faustHome, `libfaust-wasm.${kind}`));
  writeFileSync(script, withoutFolder(readFileSync(script, "utf8")));
  writeFileSync(program, withoutSourceFolder(readFileSync(program)));
}
// TRLC-LINKS: REQ-SND-700, REQ-SND-701
export function copyFaust() {
  if (!existsSync(join(from, "faust.mjs")))
    throw new Error(
      `No Faust build in ${from}. Run tools/faust-sir/build-wasm.sh in open-sharc-toolchain, or set FAUST_WASM.`,
    );
  mkdirSync(faustHome, { recursive: true });
  for (const f of readdirSync(from)) cpSync(join(from, f), join(faustHome, f));
  nameNoFolder();
}
