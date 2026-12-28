// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Starts the native app as a player does and goes the way of a new sound: written, built by the
// app, put on the trial unit and played. The sound goes to a sound server of its own (silentserver.mjs)
// and is recorded there, so nothing is heard. For Linux, where the web view has a WebDriver.
//
//   node tools/native-check.mjs APP [PICTURE.png]
//
// Needs WebKitWebDriver (package webkit2gtk-driver), pulseaudio and a display; xvfb-run gives one.
import { spawnSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { inSilence } from "./silentserver.mjs";
import { Other, tryAll, tryIn, WAYS, WORKER_FILE } from "./ways.mjs";

const PORT = 4445;
const HOST = `http://127.0.0.1:${PORT}`;
const [app, picture] = process.argv.slice(2);
if (!app) throw new Error("usage: node tools/native-check.mjs APP [PICTURE.png]");

// TRLC-LINKS: REQ-SND-700
async function ask(method, path, body) {
  const r = await fetch(HOST + path, { method, body: body && JSON.stringify(body) });
  const { value } = await r.json();
  if (!r.ok) throw new Error(`${path}: ${value.error} ${value.message}`);
  return value;
}
/** Asks again until there is an answer, for so many seconds. */
// TRLC-LINKS: REQ-SND-700
async function until(what, seconds, f) {
  let cause;
  for (const end = Date.now() + 1000 * seconds; Date.now() < end; await sleep(250)) {
    const found = await f().catch((e) => void (cause = e));
    if (found) return found;
  }
  throw new Error(`Not there after ${seconds} s: ${what}`, { cause });
}
/** The window of the app. */
class Window {
  // TRLC-LINKS: REQ-SND-700
  constructor(id) {
    this.at = `/session/${id}`;
  }
  // TRLC-LINKS: REQ-SND-700
  run(script, ...args) {
    return ask("POST", `${this.at}/execute/sync`, { script, args });
  }
  // TRLC-LINKS: REQ-SND-700
  async press(name, seconds = 30) {
    const xpath = `//button[(normalize-space(.)="${name}" or @aria-label="${name}") and not(@disabled)] | //a[normalize-space(.)="${name}"] | //summary[starts-with(normalize-space(.), "${name}")]`;
    const query = { using: "xpath", value: xpath };
    const found = await until(`"${name}"`, seconds, () => ask("POST", `${this.at}/element`, query));
    const [id] = Object.values(found);
    // (the driver scrolls only what lies outside of the window, and not what is under the bar at the bottom)
    await this.run("arguments[0].scrollIntoView({ block: 'center' })", found);
    await ask("POST", `${this.at}/element/${id}/click`, {});
    console.log(`pressed ${name}`);
  }
  // TRLC-LINKS: REQ-SND-700
  async reads(text, seconds) {
    const script = "return document.body.innerText.includes(arguments[0])";
    await until(`"${text}"`, seconds, () => this.run(script, text));
    console.log(`reads ${text}`);
  }
}
// TRLC-LINKS: REQ-SND-700
async function open() {
  const options = { "webkitgtk:browserOptions": { binary: resolve(app) } };
  const body = { capabilities: { alwaysMatch: options } };
  return new Window((await until("the driver", 60, () => ask("POST", "/session", body))).sessionId);
}
/** The loudest sample that leaves the app in two seconds; full scale is 1. */
// TRLC-LINKS: REQ-SND-700
function loudest(env) {
  const record = ["--device=check.monitor", "--format=float32le", "--raw"];
  const { stdout: heard } = spawnSync("parec", record, { env, timeout: 2000 });
  if (!heard?.length) throw new Error("Nothing could be recorded.");
  let peak = 0;
  for (let at = 0; at + 4 <= heard.length; at += 4) peak = Math.max(peak, Math.abs(heard.readFloatLE(at)));
  return peak;
}
/** There are no tabs here: the licence texts are read in the window. */
// TRLC-LINKS: REQ-SND-1003
async function licencesAreRead(w) {
  await w.reads("Trial unit", 60);
  await w.press("the LICENSE file");
  await w.reads("GNU GENERAL PUBLIC LICENSE", 20);
  await w.press("Close");
  await w.press("Those of the native program beside its page");
  await w.reads("Rust's standard library", 60);
  await w.press("Close");
  await w.press("Close");
}
const BUILD_SECONDS = 300;
// TRLC-LINKS: REQ-SND-700, REQ-SND-729
async function newSound(w) {
  await w.reads("Trial unit", 60);
  if (!(await w.run("return '__TAURI_INTERNALS__' in window"))) throw new Error("This is not the native app.");
  await w.press("Create");
  await w.press("Begin with a sound of a certain kind");
  await w.press("Utility");
  await w.press("Code");
  await w.reads("Works. Compiled in", 60);
  await w.press("Add to unit");
  await w.reads("Added New Utility to the unit", BUILD_SECONDS);
  await w.press("Unit");
  await w.reads("1 of 256 places", 10);
}
/** Silence before the button is pressed, and a sound after it. */
// TRLC-LINKS: REQ-SND-700
async function heard(w, env) {
  const before = loudest(env);
  if (before > 0) throw new Error(`The app sounds before it plays: ${before}`);
  await w.press("Play");
  const peak = await until("a sound at the output", 60, async () => loudest(env));
  console.log(`plays, loudest sample ${peak.toFixed(3)}`);
}
const DIST = resolve(import.meta.dirname, "../dist");
/** What got out of a worker of the app; without a file of one that nobody has closed. */
// TRLC-LINKS: REQ-SND-694
async function reached(w, other, file) {
  other.asked = [];
  await w.run(
    `window.tried = null; (${tryIn})([...arguments]).then((n) => (window.tried = n), (e) => (window.tried = e.message));`,
    file,
    tryAll.toString(),
    other.address,
  );
  const tried = await until(`the tries of ${file}`, 30, () => w.run("return window.tried"));
  if (tried !== WAYS.length) throw new Error(`${file}: ${tried}`);
  return other.seen();
}
/** The files of the workers are those of the page that the app was built from. */
// TRLC-LINKS: REQ-SND-694
async function workersAreClosed(w, other) {
  const open = await reached(w, other, null);
  if (!open.length) throw new Error("Not even an open worker reached the other server: nothing was tried.");
  const files = readdirSync(`${DIST}/assets`).filter((f) => WORKER_FILE.test(f));
  if (!files.length) throw new Error("There is no worker to try.");
  for (const file of files) {
    const ways = await reached(w, other, `assets/${file}`);
    if (ways.length) throw new Error(`${file} reached another server: ${ways}`);
  }
  console.log(`${files.length} workers reach no address; an open one did by ${open}`);
}
const DROP = `const [name, text] = arguments;
const e = new Event("drop", { bubbles: true, cancelable: true });
Object.defineProperty(e, "dataTransfer", { value: { files: [new File([text], name)] } });
document.querySelector(".lib").dispatchEvent(e);`;
/** A sound of somebody else that names a library by an address. */
// TRLC-LINKS: REQ-SND-694
async function addressIsRefused(w, other) {
  other.asked = [];
  const names = 'declare name "Peek"; declare license "GPL-3.0-or-later"; declare helix_module "org.other.peek";';
  await w.press("Library");
  await until("the library", 30, () => w.run("return document.querySelector('.lib') !== null"));
  await w.run(DROP, "peek.dsp", `${names}\nprocess = library("${other.address}/outside.lib").soft;`);
  await w.reads("This sound wants a library from the network", 60);
  if (other.asked.length) throw new Error(`The sound made the app ask for ${other.seen()}`);
}
// TRLC-LINKS: REQ-SND-694
async function closed(w) {
  const other = new Other();
  await other.begin();
  await workersAreClosed(w, other);
  await addressIsRefused(w, other);
  other.end();
}
// TRLC-LINKS: REQ-SND-694, REQ-SND-700, REQ-SND-729
async function check(server) {
  // With these the app lets its web view be driven.
  Object.assign(server.env, { TAURI_AUTOMATION: "true", TAURI_WEBVIEW_AUTOMATION: "true" });
  server.run("WebKitWebDriver", [`--port=${PORT}`], { stdio: "inherit" });
  const w = await open();
  await licencesAreRead(w);
  await newSound(w);
  await heard(w, server.env);
  if (picture) writeFileSync(picture, Buffer.from(await ask("GET", `${w.at}/screenshot`), "base64"));
  await closed(w);
  await ask("DELETE", w.at);
  console.log("The native app works.");
}
await inSilence(check);
