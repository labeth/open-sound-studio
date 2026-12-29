// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Building a module for the unit. There is one builder, the WebAssembly build of soundc, in the web page and in the
// native app; a page without its files says that it has none. A source can name any file for the compiler to read, and
// Faust also fetches from the network: this builder has no files but its own, and no network. A program that runs with
// the rights of the player would find both.

import { type Diagnostic, forThePlayer } from "./diagnostics.ts";
import { startWorker } from "./startworker.ts";
import buildWorker from "./unitbuild.worker.ts?worker&url";

export interface BuildRequest {
  source: string;
  lang: "faust" | "c";
  name: string;
  /** Control panel of a C module, as JSON; Faust programs carry their own. */
  ui: string | null;
  /** As in the PRES chunk (moduletext.ts, presetsText). */
  presets: string | null;
  experimental: boolean;
  /** Samples per process() block (32 by default; 16 for 16-sample targets such as hxtra). */
  blockSize?: 16 | 32;
}
export interface BuildResult {
  ok: boolean;
  /** The module, not signed: keys stay in the studio. */
  ohx?: Uint8Array;
  diagnostics: Diagnostic[];
}
/** A stage of the work, and how much of it is done, 0..1; null when nobody can tell. */
export type Progress = (stage: string, done: number | null) => void;
/** What the caller of a build sees of it, and its way to stop it. */
export interface Watch {
  on: Progress;
  /** Told in words how long a build takes; empty when it is over. */
  usual?: (words: string) => void;
  stop: AbortSignal;
}
export interface UnitBuilder {
  id: "web" | "none";
  name: string;
  build(r: BuildRequest, w: Watch): Promise<BuildResult>;
}
// TRLC-LINKS: REQ-SND-730
function stopped(): DOMException {
  return new DOMException("Stopped", "AbortError");
}

export type BuildReply =
  | { t: "progress"; stage: string; done: number | null }
  | { t: "result"; result: BuildResult }
  | { t: "error"; error: string };
export interface BuildJob {
  url: string;
  req: BuildRequest;
}
/** One build in a worker of its own, which goes away with its memory afterwards. */
// TRLC-LINKS: REQ-SND-729, REQ-SND-730
function buildInWorker(job: BuildJob, { on, stop }: Watch): Promise<BuildResult> {
  const w = startWorker(buildWorker);
  const done = new Promise<BuildResult>((ok, no) => {
    w.onmessage = ({ data }: MessageEvent<BuildReply>) => {
      if (data.t === "progress") on(data.stage, data.done);
      else if (data.t === "result") ok(data.result);
      else no(new Error(data.error));
    };
    w.onerror = () => no(new Error("The unit builder stopped."));
    stop.addEventListener("abort", () => no(stopped()), { once: true });
  });
  w.postMessage(job);
  return done.finally(() => w.terminate());
}
// TRLC-LINKS: REQ-SND-729
function inWords(b: UnitBuilder): UnitBuilder {
  // TRLC-LINKS: REQ-SND-729
  async function build(r: BuildRequest, w: Watch): Promise<BuildResult> {
    const result = await b.build(r, w);
    const own = `${r.name}.${r.lang === "c" ? "c" : "dsp"}`;
    return { ...result, diagnostics: result.diagnostics.map((d) => forThePlayer(d, own)) };
  }
  return { ...b, build };
}
/** The builder made of the open toolchain, if its files were put beside the page. */
// TRLC-LINKS: REQ-SND-729
async function web(): Promise<UnitBuilder | null> {
  const url = new URL("unit/builder.mjs", document.baseURI).href;
  const r = await fetch(url, { method: "HEAD" });
  if (!r.ok || !/javascript/.test(r.headers.get("content-type") ?? "")) return null;
  return { id: "web", name: "Built in this page", build: (req, w) => buildInWorker({ url, req }, w) };
}
const NO_BUILDER =
  "This version of the studio has no unit builder, so it cannot make the sound for a unit. Save its source and build it with soundc.";
const none: UnitBuilder = {
  id: "none",
  name: "No unit builder",
  build: () => Promise.reject(new Error(NO_BUILDER)),
};

let found: Promise<UnitBuilder> | null = null;
// ENGMODEL-LINKS: IF-SND-BUILD-API, DO-SND-MODULE-REPORT
// TRLC-LINKS: REQ-SND-695, REQ-SND-729
export function builder(): Promise<UnitBuilder> {
  return (found ??= web()
    .catch(() => null)
    .then((b) => inWords(b ?? none)));
}
