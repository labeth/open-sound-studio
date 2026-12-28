// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A sound server of its own for a check that plays: its only output is one that nobody hears. It lives in a
// folder of its own, knows nothing of the user's sound server, and ends with the check.
//
//   node tools/silentserver.mjs     proves that, without any app and without a sound
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** All other ways that a web view has to a sound device. */
const OTHERS = ["alsasink", "jackaudiosink", "openalsink", "pipewiresink", "osssink", "oss4sink"];
/** What the user's session says about its own sound and its bus. */
const OF_THE_USER = ["PULSE_SINK", "PULSE_SOURCE", "PIPEWIRE_NODE", "DBUS_SESSION_BUS_ADDRESS"];

/** Everything that pulseaudio writes or reads by itself goes into this folder. */
// TRLC-LINKS: REQ-SND-700
function homeIn(dir) {
  const env = { ...process.env, HOME: dir, XDG_RUNTIME_DIR: dir, PULSE_RUNTIME_PATH: join(dir, "run") };
  for (const name of OF_THE_USER) delete env[name];
  const own = { XDG_CONFIG_HOME: "config", XDG_STATE_HOME: "state", PULSE_STATE_PATH: "state", PULSE_COOKIE: "cookie" };
  for (const [name, at] of Object.entries(own)) env[name] = join(dir, at);
  return env;
}
/** Leads every program that has it to the server in this folder, and to nothing else. */
// TRLC-LINKS: REQ-SND-700
function waysOut(dir) {
  return {
    PULSE_SERVER: `unix:${dir}/socket`,
    PIPEWIRE_RUNTIME_DIR: dir,
    PIPEWIRE_REMOTE: "none",
    ALSA_CONFIG_PATH: "/dev/null",
    JACK_NO_START_SERVER: "1",
    GST_PLUGIN_FEATURE_RANK: OTHERS.map((name) => `${name}:NONE`).join(","),
  };
}
export class SilentServer {
  // TRLC-LINKS: REQ-SND-700
  constructor() {
    this.dir = mkdtempSync(join(tmpdir(), "silent-"));
    mkdirSync(join(this.dir, "run"), { mode: 0o700 });
    /** For everything that is to play here. */
    this.env = { ...homeIn(this.dir), ...waysOut(this.dir) };
    this.children = [];
  }
  /** Starts a program that ends with the server, together with all that it starts itself. */
  // TRLC-LINKS: REQ-SND-700
  run(command, args, { stdio = "ignore", more = {} } = {}) {
    const child = spawn(command, args, { stdio, env: { ...this.env, ...more }, detached: true });
    child.on("error", (e) => console.log(`${command}: ${e.message}`));
    this.children.push(child);
    return child;
  }
  /** Runs it, and goes on only when it is certain that nothing can be heard. */
  // TRLC-LINKS: REQ-SND-700
  async start() {
    const socket = join(this.dir, "socket");
    const parts = ["module-null-sink sink_name=check", `module-native-protocol-unix socket=${socket}`];
    const args = ["-n", "--daemonize=no", "--exit-idle-time=-1", ...parts.flatMap((m) => ["-L", m])];
    // (one bus takes one sound server: a second one ends as soon as it finds the bus of the screen)
    this.run("pulseaudio", args, { more: { DBUS_SESSION_BUS_ADDRESS: "unix:path=/dev/null" } });
    for (const end = Date.now() + 10_000; !existsSync(socket); await sleep(100))
      if (Date.now() > end) throw new Error("The silent sound server does not start.");
    this.mustBeSilent();
  }
  // TRLC-LINKS: REQ-SND-700
  ask(...args) {
    const { status, stdout } = spawnSync("pactl", args, { env: { ...this.env, LC_ALL: "C" }, encoding: "utf8" });
    if (status !== 0) throw new Error(`The silent sound server does not answer: pactl ${args.join(" ")}`);
    return stdout;
  }
  /** Exactly one output, the one that nobody hears. */
  // TRLC-LINKS: REQ-SND-700
  mustBeSilent() {
    const sinks = this.ask("list", "short", "sinks").trim().split("\n");
    const [, name, module] = sinks[0].split("\t");
    if (sinks.length !== 1 || name !== "check" || module !== "module-null-sink.c")
      throw new Error(`The sound server has another output than the silent one: ${sinks.join("; ")}`);
    if (!this.ask("info").includes("Default Sink: check\n")) throw new Error("The silent output is not the default.");
    console.log(`only output: ${sinks[0]}`);
  }
  /** Ends all that was started, the server last, and says so if something stays. */
  // TRLC-LINKS: REQ-SND-700
  async stop() {
    for (const child of this.children.toReversed()) await ended(child);
    rmSync(this.dir, { recursive: true, force: true });
    console.log(`ended: ${this.children.map((c) => c.spawnfile).join(", ")}`);
  }
}
/** A signal for the program and all that it started; false when nothing of it is left. */
// TRLC-LINKS: REQ-SND-700
function signal({ pid }, name) {
  try {
    return pid !== undefined && process.kill(-pid, name);
  } catch (e) {
    if (e.code === "ESRCH") return false;
    throw e;
  }
}
// TRLC-LINKS: REQ-SND-700
async function ended(child) {
  for (const name of ["SIGTERM", "SIGKILL"]) {
    signal(child, name);
    for (let k = 0; k < 50 && signal(child, 0); k++) await sleep(100);
  }
  if (signal(child, 0)) throw new Error(`${child.spawnfile} (${child.pid}) could not be ended.`);
}
/** Does some work with the server, and ends it in every case, also after a signal. */
// TRLC-LINKS: REQ-SND-700
export async function inSilence(work) {
  const server = new SilentServer();
  const signalled = new Promise((_, reject) => {
    for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(s, () => reject(new Error(`Stopped by ${s}.`)));
  });
  try {
    await Promise.race([server.start().then(() => work(server)), signalled]);
  } finally {
    await server.stop();
  }
}
if (process.argv[1] === import.meta.filename)
  await inSilence(async () => console.log("A program that plays here is not heard."));
