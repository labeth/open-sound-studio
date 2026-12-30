// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Client wrapper for running the in-page HX Stomp firmware patcher in a dedicated worker.
import { forThePlayer } from "./diagnostics.ts";
import { startWorker } from "./startworker.ts";
import type {
  StompRamResult,
  StompSourceBuildResult,
  StompStockResult,
  StompWorkerJob,
  StompWorkerReply,
} from "./stompbuild.worker.ts";
import stompWorkerUrl from "./stompbuild.worker.ts?worker&url";
import type { BuildRequest, Watch } from "./unitbuild.ts";

function builderUrl(): string {
  return new URL("unit/builder.mjs", document.baseURI).href;
}

interface WorkerRunSpec {
  job: StompWorkerJob;
  expected: "stock" | "patch" | "source";
  transfer?: Transferable[];
}

function runWorker<T>(spec: WorkerRunSpec, { on, stop }: Watch): Promise<T> {
  const w = startWorker(stompWorkerUrl);
  const done = new Promise<T>((ok, no) => {
    w.onmessage = ({ data }: MessageEvent<StompWorkerReply>) => {
      if (data.t === "progress") on(data.stage, data.done);
      else if (data.t === spec.expected) ok(data.result as T);
      else if (data.t === "error") no(new Error(data.error));
    };
    w.onerror = () => no(new Error("The HX Stomp firmware builder stopped."));
    stop.addEventListener("abort", () => no(new DOMException("Stopped", "AbortError")), { once: true });
  });
  w.postMessage(spec.job, spec.transfer ?? []);
  return done.finally(() => w.terminate());
}

/** Validate and unpack the owner's stock HX Stomp 3.80.0 .hxf into a compact local cache. */
export async function unpackStompStock(stockHxf: Uint8Array, watch: Watch): Promise<StompStockResult> {
  const copy = stockHxf.slice();
  return runWorker<StompStockResult>(
    {
      job: { kind: "stock", url: builderUrl(), stockHxf: copy },
      expected: "stock",
      transfer: [copy.buffer],
    },
    watch,
  );
}

export interface StompPatchParams {
  cache: Uint8Array;
  ohx: Uint8Array;
  allowStereoFold: boolean;
}

/** Patch cached stock firmware for an already-compiled .ohx and build its RAM-run plan. */
export async function patchStompOhx(params: StompPatchParams, watch: Watch): Promise<StompRamResult> {
  const cacheCopy = params.cache.slice();
  const ohxCopy = params.ohx.slice();
  return runWorker<StompRamResult>(
    {
      job: {
        kind: "patch",
        url: builderUrl(),
        cache: cacheCopy,
        ohx: ohxCopy,
        allowStereoFold: params.allowStereoFold,
      },
      expected: "patch",
      transfer: [cacheCopy.buffer, ohxCopy.buffer],
    },
    watch,
  );
}

export interface StompSourceParams {
  cache: Uint8Array;
  req: BuildRequest;
  allowStereoFold: boolean;
}

/** Compile a 16-sample .ohx from source AND patch cached stock firmware in one worker pass. */
export async function buildStompFromSourceInWorker(
  params: StompSourceParams,
  watch: Watch,
): Promise<StompSourceBuildResult> {
  const cacheCopy = params.cache.slice();
  const res = await runWorker<StompSourceBuildResult>(
    {
      job: {
        kind: "source",
        url: builderUrl(),
        cache: cacheCopy,
        req: params.req,
        allowStereoFold: params.allowStereoFold,
      },
      expected: "source",
      transfer: [cacheCopy.buffer],
    },
    watch,
  );
  const own = `${params.req.name}.${params.req.lang === "c" ? "c" : "dsp"}`;
  return {
    ...res,
    diagnostics: (res.diagnostics ?? []).map((d) => forThePlayer(d, own)),
  };
}
