// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Worker for HX Stomp 3.80.0 stock-firmware unpacking and in-page RAM-run patching.
// Runs with network access closed (closed.ts) so stock firmware never leaves the computer.
import { closeNetwork, refusedAddress } from "./closed.ts";
import { type Diagnostic, messageOf } from "./diagnostics.ts";
import type { RamRunPlan } from "./ramrun.ts";
import type { BuildRequest, Progress } from "./unitbuild.ts";

export interface StompStockResult {
  ok: boolean;
  error?: string;
  md5?: string;
  unit?: string;
  cache?: Uint8Array;
}

export interface StompRamResult {
  ok: boolean;
  error?: string;
  unit?: string;
  displayName?: string;
  category?: string;
  presetId?: number;
  dspCost?: number;
  e2Bytes?: number;
  e3Bytes?: number;
  overlaySectors?: number;
  totalBytes?: number;
  plan?: RamRunPlan;
}

export interface StompSourceBuildResult {
  ok: boolean;
  diagnostics: Diagnostic[];
  ohx?: Uint8Array;
  stomp?: StompRamResult;
  error?: string;
}

export type StompWorkerJob =
  | { kind: "stock"; url: string; stockHxf: Uint8Array }
  | { kind: "patch"; url: string; cache: Uint8Array; ohx: Uint8Array; allowStereoFold: boolean }
  | { kind: "source"; url: string; cache: Uint8Array; req: BuildRequest; allowStereoFold: boolean };

export type StompWorkerReply =
  | { t: "progress"; stage: string; done: number | null }
  | { t: "stock"; result: StompStockResult }
  | { t: "patch"; result: StompRamResult }
  | { t: "source"; result: StompSourceBuildResult }
  | { t: "error"; error: string };

interface BuilderMod {
  loadStompStock(stockHxf: Uint8Array, on: Progress): Promise<StompStockResult>;
  buildStompRam(
    input: { cache: Uint8Array; ohx: Uint8Array; opts: { allowStereoFold: boolean } },
    on: Progress,
  ): Promise<StompRamResult>;
  buildStompFromSource(
    input: { cache: Uint8Array; req: BuildRequest; opts: { allowStereoFold: boolean } },
    on: Progress,
  ): Promise<StompSourceBuildResult>;
}

function reply(r: StompWorkerReply, transfer: Transferable[] = []): void {
  (globalThis as unknown as { postMessage(msg: unknown, transfer: Transferable[]): void }).postMessage(r, transfer);
}

function assertNetworkClean(): void {
  const away = refusedAddress();
  if (away) throw new Error(away);
}

function planTransfers(plan?: RamRunPlan): Transferable[] {
  return plan ? plan.regions.map((r) => r.bytes.buffer) : [];
}

async function runJob(tool: BuilderMod, data: StompWorkerJob, on: Progress): Promise<void> {
  if (data.kind === "stock") {
    const result = await tool.loadStompStock(data.stockHxf, on);
    assertNetworkClean();
    reply({ t: "stock", result }, result.cache ? [result.cache.buffer] : []);
    return;
  }
  if (data.kind === "patch") {
    const result = await tool.buildStompRam(
      { cache: data.cache, ohx: data.ohx, opts: { allowStereoFold: data.allowStereoFold } },
      on,
    );
    assertNetworkClean();
    reply({ t: "patch", result }, planTransfers(result.plan));
    return;
  }
  const result = await tool.buildStompFromSource(
    { cache: data.cache, req: data.req, opts: { allowStereoFold: data.allowStereoFold } },
    on,
  );
  assertNetworkClean();
  const transfers: Transferable[] = [...(result.ohx ? [result.ohx.buffer] : []), ...planTransfers(result.stomp?.plan)];
  reply({ t: "source", result }, transfers);
}

closeNetwork();
globalThis.onmessage = async ({ data }: MessageEvent<StompWorkerJob>) => {
  try {
    const tool = (await import(/* @vite-ignore */ data.url)) as BuilderMod;
    const on: Progress = (stage, done) => reply({ t: "progress", stage, done });
    await runJob(tool, data, on);
  } catch (e) {
    reply({ t: "error", error: messageOf(e) });
  }
};
