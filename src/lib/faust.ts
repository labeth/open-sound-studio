// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page's side of the Faust worker.

import { type Diagnostic, errorOf } from "./diagnostics.ts";
import type { Began, Boot, Compiled, CompileJob, CompileReply, Dead } from "./faust.worker.ts";
import faustWorker from "./faust.worker.ts?worker&url";
import { startWorker } from "./startworker.ts";

export type { Diagnostic } from "./diagnostics.ts";
export type { Compiled } from "./faust.worker.ts";

export class CompileError extends Error {
  readonly diagnostics: Diagnostic[];
  // TRLC-LINKS: REQ-SND-702
  constructor(d: Diagnostic[]) {
    super(d[0]?.message ?? "Superseded by a newer version.");
    this.diagnostics = d;
  }
}

/** After this time the player is told that it takes long, and can stop it. */
const LONG_MS = 3_000;
/** A program that somebody else wrote can keep the compiler busy for ever. The library's largest needs about 2 s. */
export const LIMIT_MS = 30_000;
const TOO_LONG = "The compiler gave up: this code takes too long. A loop in it may never end, or it makes too much.";
const STOPPED = "The compiling was stopped. Change the code to compile again.";

interface Waiting {
  job: CompileJob;
  ok: (c: Compiled) => void;
  no: (e: Error) => void;
}
/** Told that a compile takes long, with the way to stop it; null when it has ended. */
let onLong: (stop: (() => void) | null) => void = () => {};
// TRLC-LINKS: REQ-SND-692
export function watchLong(f: typeof onLong): void {
  onLong = f;
}

// TRLC-LINKS: REQ-SND-700
function abs(p: string) {
  return new URL(p, document.baseURI).href;
}
const NOT_LOADED = "The Faust compiler could not be loaded. Check the connection to the internet, and try again.";
/** One worker with what it has to do. */
class Compiler {
  private readonly worker: Worker;
  private readonly waiting = new Map<number, Waiting>();
  private running = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  // TRLC-LINKS: REQ-SND-701
  constructor() {
    this.worker = startWorker(faustWorker);
    this.worker.onmessage = (e: MessageEvent<CompileReply | Began | Dead>) => this.hear(e.data);
    this.worker.onerror = (e) => this.fail(e.message || NOT_LOADED); // (no message: its file did not come)
    void libs.then((names) =>
      this.worker.postMessage({
        faust: abs("faust/faust.mjs"),
        libs: names.map((name) => ({ name, url: abs(`library/lib/${name}`) })),
      } satisfies Boot),
    );
  }
  // TRLC-LINKS: REQ-SND-692, REQ-SND-701
  private hear(m: CompileReply | Began | Dead): void {
    if ("dead" in m) this.fail(NOT_LOADED);
    else if ("began" in m) this.began(m.began);
    else this.settle(m);
  }
  /** Nothing comes from this worker any more; the next compile starts a new one. */
  // TRLC-LINKS: REQ-SND-701
  private fail(message: string): void {
    for (const w of this.end()) w.no(new Error(message));
  }
  // TRLC-LINKS: REQ-SND-701
  add(w: Waiting): void {
    this.waiting.set(w.job.id, w);
    void libs.then(() => this.worker.postMessage(w.job));
  }
  // TRLC-LINKS: REQ-SND-692
  private began(id: number): void {
    this.running = id;
    this.timers = [
      setTimeout(() => onLong(() => this.giveUp(STOPPED)), LONG_MS),
      setTimeout(() => this.giveUp(TOO_LONG), LIMIT_MS),
    ];
  }
  // TRLC-LINKS: REQ-SND-692
  private rest(): void {
    this.running = 0;
    for (const t of this.timers) clearTimeout(t);
    onLong(null);
  }
  // TRLC-LINKS: REQ-SND-692, REQ-SND-701
  private settle(r: CompileReply): void {
    if (r.id === this.running) this.rest();
    const p = this.waiting.get(r.id);
    this.waiting.delete(r.id);
    if (r.ok) p?.ok(r.result);
    else p?.no(new CompileError(r.diagnostics));
  }
  /** Ends the worker, which nothing else can stop, and gives back what it still had to do. */
  // TRLC-LINKS: REQ-SND-692
  private end(): Waiting[] {
    this.worker.terminate();
    this.rest();
    if (compiler === this) compiler = null;
    const left = [...this.waiting.values()];
    this.waiting.clear();
    return left;
  }
  /** The compile that runs fails; a new worker goes on with the others. */
  // TRLC-LINKS: REQ-SND-692
  private giveUp(message: string): void {
    const { running } = this;
    for (const w of this.end()) {
      if (w.job.id === running) w.no(new CompileError([errorOf(message)]));
      else theCompiler().add(w);
    }
  }
}
let compiler: Compiler | null = null;
// TRLC-LINKS: REQ-SND-701
function theCompiler(): Compiler {
  compiler ??= new Compiler();
  return compiler;
}

let next = 1;
/** Told when the library has been read, or could not be: nothing is compiled before. */
let tell: (names: string[]) => void;
/** The names of the shared Faust files, which sounds may import. */
let libs = new Promise<string[]>((done) => {
  tell = done;
});
let told = false;

// TRLC-LINKS: REQ-SND-701, REQ-SND-797
export function setLibraries(names: string[]): void {
  tell(names);
  libs = Promise.resolve(names);
  if (told) compiler = null; // it began without them, and ends what it has to do
  told = true;
}

/** Compile for the live preview. Rejects with CompileError; empty diagnostics mean "superseded". */
// TRLC-LINKS: REQ-SND-701
export function compileFaust(source: string, key: string): Promise<Compiled> {
  const job: CompileJob = { id: next++, key, source };
  return new Promise((ok, no) => theCompiler().add({ job, ok, no }));
}
