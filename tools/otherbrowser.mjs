// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The browser tests in another browser than Chromium, without a sound from this computer:
//
//   node tools/otherbrowser.mjs firefox|webkit [what playwright test takes...]
import { once } from "node:events";
import { inSilence } from "./silentserver.mjs";

const [browser, ...rest] = process.argv.slice(2);
if (!["firefox", "webkit"].includes(browser)) throw new Error("Which browser? firefox or webkit");
/** Only the ways to a sound output are the server's: the browsers lie in the user's own folder. */
const WAYS = [
  ...["PULSE_SERVER", "PIPEWIRE_RUNTIME_DIR", "PIPEWIRE_REMOTE", "ALSA_CONFIG_PATH"],
  ...["JACK_NO_START_SERVER", "GST_PLUGIN_FEATURE_RANK"],
];
const PLAYWRIGHT = "node_modules/@playwright/test/cli.js";
// TRLC-LINKS: REQ-SND-700
async function runTests(server) {
  const ways = Object.fromEntries(WAYS.map((name) => [name, server.env[name]]));
  Object.assign(server.env, process.env, ways, { STUDIO_BROWSER: browser, STUDIO_SILENT: "1" });
  const [code] = await once(server.run(process.execPath, [PLAYWRIGHT, "test", ...rest], { stdio: "inherit" }), "exit");
  process.exitCode = code ?? 1;
}
await inSilence(runTests);
