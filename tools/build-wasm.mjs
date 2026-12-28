// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds the parts of the page that are Rust: the unit's own renderer (open-helixlt-firmware,
// host/crates/ohfw-screen; OHFW_SCREEN names another checkout of that crate) as
// public/screen/screen.wasm, the file converter as public/tools/convert.wasm, and the unit's builder
// as public/unit/builder.wasm with its script. Then the licence texts of all that is in the page (notices.mjs).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { mustNameNoFolder, withoutPaths } from "./nopaths.mjs";
import { writeNotices } from "./notices.mjs";

const root = join(import.meta.dirname, "..");

// TRLC-LINKS: REQ-SND-641, REQ-SND-707, REQ-SND-728
function build(crate, product, to) {
  const target = process.env.CARGO_TARGET_DIR ?? join(root, ".cache/target");
  const manifest = join(crate, "Cargo.toml");
  execFileSync("cargo", ["build", "--release", "--target", "wasm32-unknown-unknown", "--manifest-path", manifest], {
    stdio: "inherit",
    env: { ...withoutPaths(), CARGO_TARGET_DIR: target },
  });
  mkdirSync(dirname(join(root, to)), { recursive: true });
  const made = join(target, "wasm32-unknown-unknown/release", product);
  mustNameNoFolder(made);
  cpSync(made, join(root, to));
  console.log(`built ${to}`);
}

// TRLC-LINKS: REQ-SND-707
function buildScreen() {
  const renderer = resolve(
    process.env.OHFW_SCREEN ?? join(root, "../../open-helixlt-firmware/host/crates/ohfw-screen"),
  );
  if (!existsSync(join(renderer, "Cargo.toml"))) {
    console.log(`unit screen: ${renderer} is missing; the page will say that it has no unit screen`);
    return;
  }
  const work = join(root, ".cache/screen");
  mkdirSync(work, { recursive: true });
  cpSync(join(root, "screen/src"), join(work, "src"), { recursive: true });
  const manifest = readFileSync(join(root, "screen/Cargo.toml"), "utf8");
  writeFileSync(join(work, "Cargo.toml"), manifest.replace(/path = "[^"]*"/, `path = "${renderer}"`));
  build(work, "studio_screen.wasm", "public/screen/screen.wasm");
}

buildScreen();
build(join(root, "convert"), "studio_convert.wasm", "public/tools/convert.wasm");
build(join(root, "builder"), "studio_builder.wasm", "public/unit/builder.wasm");
cpSync(join(root, "builder/builder.mjs"), join(root, "public/unit/builder.mjs"));
writeNotices("page");
