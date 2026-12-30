// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import preact from "@preact/preset-vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** Whoever gets the page gets the licence with it, and the texts of what others made (tools/notices.mjs). */
const licences: Plugin = {
  name: "licences",
  // TRLC-LINKS: REQ-SND-757, REQ-SND-1003
  generateBundle() {
    const theirs = new URL("public/THIRD-PARTY.txt", import.meta.url);
    if (!existsSync(theirs)) this.error("the licence texts of the parts are missing; run npm run wasm first");
    const ours = readFileSync(new URL("./LICENSE", import.meta.url));
    this.emitFile({ type: "asset", fileName: "LICENSE.txt", source: ours });
  },
};
/** The commit that the page is built from; nothing where git does not know it. */
// TRLC-LINKS: REQ-SND-757
function commit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}
// Relative URLs: the built page runs from any folder of any static host, and inside the native app.
export default defineConfig({
  base: "./",
  plugins: [preact(), licences],
  define: { __COMMIT__: JSON.stringify(commit()) },
  build: { target: "es2022", chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  worker: { format: "es" },
  // (the room on a DSP is a file of the module contract, outside this folder)
  server: {
    port: 5173,
    strictPort: true,
    host: "127.0.0.1",
    fs: { allow: [".", "../open-sharc-sounds/crates/soundpack/abi"] },
  },
  preview: { port: 4173, strictPort: true, host: "127.0.0.1" },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Many tests compile a sound, which takes seconds on a busy computer.
    testTimeout: 60_000,
    globalSetup: ["test/global.ts"],
    setupFiles: ["test/setup.ts"],
  },
});
