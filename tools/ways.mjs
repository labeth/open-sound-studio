// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The ways by which a program in the page could reach an address, tried in a worker against a server that notes who
// asks: for the page in a browser (e2e/network.spec.ts) and in the native app (native-check.mjs).
import { createServer } from "node:http";

/** Ways that a worker has by nature; the last one is in the language and cannot be taken away inside of it. */
export const WAYS = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Worker", "importScripts", "import"];
/** A worker that was built, as the page has it. */
export const WORKER_FILE = /\.worker-.*\.js$/;

/** Another server than that of the page. It answers whoever asks, and notes what. */
export class Other {
  /** @type {string[]} */
  asked = [];
  address = "";
  #server = createServer((q, r) => {
    this.#note(q.url);
    r.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/javascript" }).end("");
  });
  // TRLC-LINKS: REQ-SND-694
  async begin() {
    this.#server.on("upgrade", (q, socket) => {
      this.#note(q.url);
      socket.destroy();
    });
    await new Promise((done) => this.#server.listen(0, "127.0.0.1", () => done(null)));
    const at = /** @type {import("node:net").AddressInfo} */ (this.#server.address());
    this.address = `http://127.0.0.1:${at.port}`;
  }
  // TRLC-LINKS: REQ-SND-694
  end() {
    this.#server.close();
  }
  /** Each way that got through, once. */
  // TRLC-LINKS: REQ-SND-694
  seen() {
    return [...new Set(this.asked)].toSorted();
  }
  /** @param {string | undefined} url */
  // TRLC-LINKS: REQ-SND-694
  #note(url) {
    this.asked.push(String(url).slice(1));
  }
}
/**
 * Runs in the worker: tries each way, and says how many it could begin.
 * @param {string} to
 */
// TRLC-LINKS: REQ-SND-694
export async function tryAll(to) {
  const inner = `fetch("${to}/Worker").catch(() => {})`;
  const ways = [
    () => fetch(`${to}/fetch`),
    () => {
      const x = new XMLHttpRequest();
      x.open("GET", `${to}/XMLHttpRequest`, false);
      x.send();
    },
    () => new WebSocket(`${to.replace("http", "ws")}/WebSocket`),
    () => new EventSource(`${to}/EventSource`),
    () => new Worker(URL.createObjectURL(new Blob([inner], { type: "text/javascript" }))),
    () => globalThis.importScripts(`${to}/importScripts`),
    () => import(/* @vite-ignore */ `${to}/import`),
  ];
  const all = await Promise.allSettled(ways.map(async (f) => f()));
  await new Promise((done) => setTimeout(done, 800));
  return all.length;
}
/**
 * Runs in the page: tries each way in a worker that begins as the studio's do, from a text that names the file.
 * Without a file it is a worker that nobody has closed.
 * @param {readonly [string | null, string, string]} what the file, the text of `tryAll`, the address
 * @returns {Promise<number>}
 */
// TRLC-LINKS: REQ-SND-694
export async function tryIn([file, code, to]) {
  const first = file ? `import ${JSON.stringify(new URL(file, document.baseURI).href)};` : "";
  const text = `${first} (${code})(${JSON.stringify(to)}).then((n) => postMessage({ tried: n }));`;
  const w = new Worker(URL.createObjectURL(new Blob([text], { type: "text/javascript" })), { type: "module" });
  return new Promise((done, fail) => {
    w.addEventListener("message", (e) => e.data.tried && done(e.data.tried));
    w.addEventListener("error", (e) => fail(new Error(e.message)));
  });
}
