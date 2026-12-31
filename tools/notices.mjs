// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Writes the licence texts and copyright lines of everything that others made and that is inside the page or the
// native program. They are taken from the packages themselves, at the versions of the lock files, and a part without
// a text stops the build.
//
//   node tools/notices.mjs page    public/THIRD-PARTY.txt, after the parts in Rust are built (build-wasm.mjs)
//   node tools/notices.mjs app     dist/THIRD-PARTY-APP.txt, for the system that the program is built on
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const root = join(import.meta.dirname, "..");
// TRLC-LINKS: REQ-SND-1003
function read(...path) {
  return readFileSync(join(...path), "utf8");
}
// TRLC-LINKS: REQ-SND-1003
function run(command, args, cwd = root) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "inherit"],
  });
}

/** Packages without a licence file of their own, and the package from the same hands or under the same text that has
 * one. The text of the MPL holds no copyright line, so that of cssparser is the one of selectors, too. */
const LIKE = {
  selectors: "cssparser",
  "alloc-stdlib": "alloc-no-stdlib",
  "libappindicator-sys": "libappindicator",
};
/** Packages without a licence file whose repository has one: licences/ holds it as it is there. */
const FETCHED = [
  [
    /^dlopen2(_derive)?$/,
    "dlopen2.txt",
    "https://github.com/OpenByteDev/dlopen2, commit cc80e4a0a90d499b677fdf7743699b4b3a43a989",
  ],
  [
    /^webview2-com(-sys|-macros)?$/,
    "webview2-com.txt",
    "https://github.com/wravery/webview2-rs, commit edc2caf886175ccaebe86078c9cfe1ae2a187328",
  ],
  [
    /^(objc2(-.+)?|block2|dispatch2)$/,
    "objc2.txt",
    "https://github.com/madsmtm/objc2, commit 7ae07cf7fd238026137ace8e62f94a43cab4870a",
  ],
];

// TRLC-LINKS: REQ-SND-1003
function textsIn(folder) {
  const files = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile());
  return files
    .map((f) => f.name)
    .filter((name) => /^(un)?licen[cs]e|^copy(ing|right)|^notice/i.test(name))
    .sort()
    .map((name) => read(folder, name));
}
/** The texts of a package from its own files, or from where LIKE and FETCHED say. */
// TRLC-LINKS: REQ-SND-1003
export function textsOf(part, all) {
  const own = textsIn(part.folder);
  if (own.length) return { texts: own };
  const like = all.find((p) => p.name === LIKE[part.name]);
  if (like) return { texts: textsIn(like.folder), from: `the package has no text; this is that of ${like.name}` };
  const [, file, where] = FETCHED.find(([names]) => names.test(part.name)) ?? [];
  if (file) return { texts: [read(root, "licences", file)], from: `the package has no text; this is from ${where}` };
  return { texts: [] };
}
// TRLC-LINKS: REQ-SND-1003
function linked({ deps }) {
  return deps.filter((d) => d.dep_kinds.some((k) => k.kind === null)).map((d) => d.pkg);
}
/** Everything that is linked into what a Cargo.toml builds: what only helps to build it is not in it. */
// TRLC-LINKS: REQ-SND-1003
function crates(folder, target) {
  const args = ["metadata", "--format-version", "1", "--filter-platform", target];
  if (process.env.CARGO_NET_OFFLINE === "true") args.push("--offline");
  const { packages, resolve } = JSON.parse(run("cargo", args, join(root, folder)));
  const nodes = new Map(resolve.nodes.map((n) => [n.id, linked(n)]));
  const inside = new Set([resolve.root]);
  for (const id of inside) for (const next of nodes.get(id)) inside.add(next); // (it grows on the way)
  return packages
    .filter((p) => inside.has(p.id))
    .map(({ name, version, license, source, manifest_path }) => ({
      name,
      version,
      licence: license,
      ours: !source,
      folder: dirname(manifest_path),
    }));
}
// TRLC-LINKS: REQ-SND-1003
export function npmPackages() {
  const { packages } = JSON.parse(read(root, "package-lock.json"));
  return Object.entries(packages)
    .filter(([path, p]) => path && !p.dev && !p.optional)
    .map(([path, p]) => ({
      name: path.replace(/^.*node_modules\//, ""),
      version: p.version,
      licence: p.license,
      folder: join(root, path),
    }));
}
/** What Vite writes into the page itself. Its file also names what it uses to build, which is not in the page. */
// TRLC-LINKS: REQ-SND-1003
function vite() {
  const folder = join(root, "node_modules/vite");
  const [text] = read(folder, "LICENSE.md").split(/^# Licenses of bundled dependencies/m);
  return {
    name: "vite (the page's loader)",
    version: JSON.parse(read(folder, "package.json")).version,
    licence: "MIT",
    texts: [text],
  };
}
/** The parts of our own repositories that are under another licence than the GPL, or hold something of others. */
// TRLC-LINKS: REQ-SND-1003
export function inOurs(ours) {
  const parts = [];
  const rt = ours.find((p) => p.name === "libsharc-rt");
  if (rt)
    parts.push({
      ...rt,
      name: "libsharc-rt (in the unit's builder and in the sounds that it builds)",
      texts: [read(rt.folder, "../../LICENSES/MIT.txt")],
    });
  const letters = ours.find((p) => p.name === "ohfw-gfx");
  if (letters)
    parts.push({
      name: "Open Sans Semibold and Bold (the letters of the unit's screen, drawn at fixed sizes)",
      version: "1.10",
      licence: "Apache-2.0",
      texts: [
        "Digitized data copyright (c) 2010-2011, Google Corporation.\n",
        read(letters.folder, "fonts/LICENSE-Apache-2.0"),
      ],
    });
  parts.push({
    name: "hxtra (HX Stomp RAM runner, WebUSB runner, and 3.80.0 patching layout)",
    version: "1.2.1",
    licence: "GPL-3.0-or-later",
    texts: [read(root, "licences/hxtra.txt"), read(root, "LICENSE")],
  });
  return parts;
}
/** Of Rust's standard library: the notice that comes with the compiler, without its tags. */
// TRLC-LINKS: REQ-SND-1003
function rustLibrary() {
  const sysroot = run("rustc", ["--print", "sysroot"]).trim();
  const page = read(sysroot, "share/doc/rust/COPYRIGHT-library.html");
  const signs = { lt: "<", gt: ">", quot: '"', amp: "&", "#39": "'", "#x27": "'" };
  const text = page
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&(lt|gt|quot|amp|#39|#x27);/g, (_, s) => signs[s])
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  return {
    name: "Rust's standard library",
    version: run("rustc", ["--version"]).split(" ")[1],
    licence: "MIT OR Apache-2.0",
    texts: [text],
  };
}
/** Parse one header line of a cached Emscripten/LLVM notice block if it matches a wanted name. */
function parseEmscriptenHeader(line, wanted, body) {
  const name = wanted.find((w) => line.startsWith(`${w} `));
  if (!name) return null;
  const rest = line.slice(name.length + 1);
  const colon = rest.indexOf(": ");
  const version = colon >= 0 ? rest.slice(0, colon) : "4.0.23";
  const licence = colon >= 0 ? rest.slice(colon + 2) : "MIT";
  return { name, version, licence, texts: [body] };
}
function collectEmscriptenBlock(headerBlock, body, wanted) {
  const hits = [];
  for (const hl of headerBlock.trim().split("\n")) {
    const parsed = parseEmscriptenHeader(hl, wanted, body);
    if (parsed) hits.push(parsed);
  }
  return hits;
}
/** Extract previously generated Emscripten/musl/LLVM sections when em-config is not installed (reusing prebuilt WASM). */
function emscriptenFromExisting(file) {
  if (!existsSync(file)) return null;
  const blocks = read(file).split(`\n${LINE}\n`);
  const wanted = [
    "Emscripten's runtime (in what Emscripten builds)",
    "musl, the C library (in what Emscripten builds)",
    "compiler-rt of LLVM (in what Emscripten builds)",
    "libc++ of LLVM (in what Emscripten builds)",
    "libc++abi of LLVM (in what Emscripten builds)",
    "libunwind of LLVM (in what Emscripten builds)",
    "libc of LLVM (in what Emscripten builds)",
  ];
  const found = [];
  for (let i = 1; i + 1 < blocks.length; i += 2) {
    found.push(...collectEmscriptenBlock(blocks[i], blocks[i + 1].trim(), wanted));
  }
  return found.length === wanted.length ? found : null;
}
function resolveEmscriptenHome() {
  try {
    return run("em-config", ["EMSCRIPTEN_ROOT"]).trim();
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}
/** What Emscripten links into the Faust compiler: its own runtime, the C library and those of LLVM. */
// TRLC-LINKS: REQ-SND-1003
function emscripten() {
  const home = resolveEmscriptenHome();
  if (!home) {
    const cached = emscriptenFromExisting(process.env.EMSCRIPTEN_NOTICES ?? join(root, "public/THIRD-PARTY.txt"));
    if (cached) return cached;
    throw new Error("em-config not found and no cached Emscripten notices available");
  }
  const version = JSON.parse(read(home, "emscripten-version.txt"));
  const lib = join(home, "system/lib");
  const llvm = "Apache-2.0 WITH LLVM-exception";
  return [
    ["Emscripten's runtime (in what Emscripten builds)", "MIT OR NCSA", join(home, "LICENSE")],
    ["musl, the C library (in what Emscripten builds)", "MIT", join(lib, "libc/musl/COPYRIGHT")],
    ["compiler-rt of LLVM (in what Emscripten builds)", llvm, join(lib, "compiler-rt/LICENSE.TXT")],
    ["libc++ of LLVM (in what Emscripten builds)", llvm, join(lib, "libcxx/LICENSE.TXT")],
    ["libc++abi of LLVM (in what Emscripten builds)", llvm, join(lib, "libcxxabi/LICENSE.TXT")],
    ["libunwind of LLVM (in what Emscripten builds)", llvm, join(lib, "libunwind/LICENSE.TXT")],
    ["libc of LLVM (in what Emscripten builds)", llvm, join(lib, "llvm-libc/LICENSE.TXT")],
  ].map(([name, licence, file]) => ({ name, version, licence, texts: [readFileSync(file, "utf8")] }));
}
// TRLC-LINKS: REQ-SND-1003
function git(folder, ...args) {
  return run("git", args, folder).trim();
}
/** The state of each of our repositories that something inside comes from. */
// TRLC-LINKS: REQ-SND-1003
function repositories(ours) {
  const tops = new Map();
  for (const { folder } of [{ folder: root }, ...ours]) {
    const top = realpathSync(git(folder, "rev-parse", "--show-toplevel"));
    const changed = git(top, "status", "--porcelain", "--untracked-files=no") ? ", with changes" : "";
    tops.set(
      basename(top),
      `https://github.com/labeth/${basename(top)}, commit ${git(top, "rev-parse", "HEAD")}${changed}`,
    );
  }
  return [...tops.values()].sort();
}
const LINE = "=".repeat(100);
/** One text for all the parts that have the same one. */
// TRLC-LINKS: REQ-SND-1003
export function written(parts) {
  const same = new Map();
  for (const p of parts) {
    if (!p.texts.some((t) => t.trim()))
      throw new Error(`${p.name} ${p.version} has no licence text (tools/notices.mjs)`);
    const text = p.texts.map((t) => t.replace(/\r/g, "").trimEnd()).join(`\n\n${"-".repeat(40)}\n\n`);
    const line = `${p.name} ${p.version}: ${p.licence}${p.from ? ` (${p.from})` : ""}`;
    same.set(text, [...(same.get(text) ?? []), line]);
  }
  return [...same].map(([text, lines]) => `${heading(lines.join("\n"))}\n${text}\n`).join("\n");
}
/** Each crate once, though several programs use it. */
// TRLC-LINKS: REQ-SND-1003
function once(parts) {
  return [...new Map(parts.map((p) => [`${p.name} ${p.version}`, p])).values()].sort((a, b) =>
    a.name < b.name ? -1 : 1,
  );
}
// TRLC-LINKS: REQ-SND-1003
function heading(text) {
  return `${LINE}\n${text}\n${LINE}\n`;
}
/** The crates of all the programs, those of others with their texts. */
// TRLC-LINKS: REQ-SND-1003
function inside(folders, target) {
  const all = once(folders.flatMap((d) => crates(d, target)));
  const ours = all.filter((p) => p.ours);
  const theirs = all.filter((p) => !p.ours).map((p) => ({ ...p, ...textsOf(p, all) }));
  const source = `Our own parts are under the GNU General Public License, version 3 or later (LICENSE.txt). Their source:
${repositories(ours).join("\n")}`;
  return { source, parts: [...inOurs(ours), ...theirs, rustLibrary()] };
}
// TRLC-LINKS: REQ-SND-1003
function ofThePage() {
  const { source, parts } = inside(["convert", "builder", ".cache/screen"], "wasm32-unknown-unknown");
  const npm = npmPackages().map((p) => ({ ...p, ...textsOf(p, []) }));
  return [
    "What others made in the page of Sound Studio: licences and copyright lines",
    source,
    "Faust is a program of its own beside the page: its licence is faust/COPYING.txt, and faust/SOURCE.txt names its source.",
    written([...npm, vite(), ...emscripten(), ...parts]),
    heading("What each part is used for, and what the sounds are built on"),
    read(root, "docs/third-party.md"),
  ];
}
// TRLC-LINKS: REQ-SND-1003
function ofTheApp() {
  const system = /^host: (.+)$/m.exec(run("rustc", ["-vV"]))[1];
  const { source, parts } = inside(["src-tauri"], system);
  return [
    "What others made in the native program of Sound Studio beside its page (THIRD-PARTY.txt): licences and copyright lines",
    source,
    written(parts),
  ];
}

const WRITES = { page: ["public/THIRD-PARTY.txt", ofThePage], app: ["dist/THIRD-PARTY-APP.txt", ofTheApp] };
// TRLC-LINKS: REQ-SND-1003
export function writeNotices(what) {
  const [to, make] = WRITES[what];
  if (!existsSync(join(root, dirname(to)))) throw new Error(`${dirname(to)} is missing; make the page first`);
  writeFileSync(join(root, to), make().join("\n\n"));
  console.log(`wrote ${to}`);
}

if (process.argv[1] === import.meta.filename) {
  if (!(process.argv[2] in WRITES)) throw new Error("notices.mjs page | app");
  writeNotices(process.argv[2]);
}
