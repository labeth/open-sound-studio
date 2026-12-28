// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The Faust compiler in a worker: compiling must not stop the screen or the sound.
import { closeNetwork, refusedAddress } from "./closed.ts";
import { type Diagnostic, errorOf } from "./diagnostics.ts";
import { type CompileResult, compileSound, type FaustCompiler, LIBRARIES } from "./faustmodule.ts";

export type Compiled = Extract<CompileResult, { ok: true }> & { ms: number };
export type CompileReply =
  { id: number; ok: true; result: Compiled } | { id: number; ok: false; diagnostics: Diagnostic[] };
/** The job of this number runs now; nothing is answered before it has ended. */
export interface Began {
  began: number;
}
/** The compiler could not be loaded: this worker is of no use any more. */
export interface Dead {
  dead: true;
}
export interface CompileJob {
  id: number;
  key: string;
  source: string;
}
export interface Boot {
  /** URL of faust.mjs; its other files lie beside it. */
  faust: string;
  /** Shared files of the library, which sounds may import by name. */
  libs: { name: string; url: string }[];
}

let ready: Promise<FaustCompiler>;
let queue: CompileJob[] = [];
let busy = false;
closeNetwork();

// TRLC-LINKS: REQ-SND-701
async function boot(b: Boot): Promise<FaustCompiler> {
  const { Faust } = (await import(/* @vite-ignore */ b.faust)) as { Faust: { load(): Promise<FaustCompiler> } };
  const faust = await Faust.load();
  for (const l of b.libs) {
    const r = await fetch(l.url);
    if (r.status >= 500) throw new Error(`${l.name}: ${r.status}`);
    if (r.ok) faust.module.FS.writeFile(`${LIBRARIES}/${l.name}`, await r.text());
  }
  return faust;
}
// TRLC-LINKS: REQ-SND-692, REQ-SND-701, REQ-SND-702
async function answer(j: CompileJob): Promise<CompileReply> {
  try {
    const faust = await ready;
    postMessage({ began: j.id } satisfies Began);
    const t0 = performance.now();
    const r = compileSound(faust, j.source, j.key);
    const away = refusedAddress();
    if (away) throw new Error(away);
    return r.ok
      ? { id: j.id, ok: true, result: { ...r, ms: performance.now() - t0 } }
      : { id: j.id, ok: false, diagnostics: r.diagnostics };
  } catch (e) {
    return { id: j.id, ok: false, diagnostics: [errorOf(e)] };
  }
}
// TRLC-LINKS: REQ-SND-701
async function pump(): Promise<void> {
  if (busy) return;
  busy = true;
  for (let j = queue.shift(); j; j = queue.shift()) postMessage(await answer(j));
  busy = false;
}
/** Only the newest text of a sound is worth compiling. */
// TRLC-LINKS: REQ-SND-701
function enqueue(job: CompileJob): void {
  for (const old of queue.filter((q) => q.key === job.key))
    postMessage({ id: old.id, ok: false, diagnostics: [] } satisfies CompileReply);
  queue = [...queue.filter((q) => q.key !== job.key), job];
  void pump();
}
globalThis.onmessage = (e: MessageEvent<Boot | CompileJob>) => {
  if (!("faust" in e.data)) return enqueue(e.data);
  ready = boot(e.data);
  ready.catch(() => postMessage({ dead: true } satisfies Dead));
};
