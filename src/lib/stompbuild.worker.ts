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
    cache: Uint8Array,
    ohx: Uint8Array,
    opts: { allowStereoFold: boolean },
    on: Progress,
  ): Promise<StompRamResult>;
  buildStompFromSource(
    cache: Uint8Array,
    req: BuildRequest,
    opts: { allowStereoFold: boolean },
    on: Progress,
  ): Promise<StompSourceBuildResult>;
}

function reply(r: StompWorkerReply, transfer: Transferable[] = []): void {
  (globalThis as unknown as { postMessage(msg: unknown, transfer: Transferable[]): void }).postMessage(r, transfer);
}

closeNetwork();
globalThis.onmessage = async ({ data }: MessageEvent<StompWorkerJob>) => {
  try {
    const tool = (await import(/* @vite-ignore */ data.url)) as BuilderMod;
    const on: Progress = (stage, done) => reply({ t: "progress", stage, done });
    if (data.kind === "stock") {
      const result = await tool.loadStompStock(data.stockHxf, on);
      const away = refusedAddress();
      if (away) throw new Error(away);
      reply({ t: "stock", result }, result.cache ? [result.cache.buffer] : []);
    } else if (data.kind === "patch") {
      const result = await tool.buildStompRam(data.cache, data.ohx, { allowStereoFold: data.allowStereoFold }, on);
      const away = refusedAddress();
      if (away) throw new Error(away);
      const transfers = result.plan ? result.plan.regions.map((r) => r.bytes.buffer) : [];
      reply({ t: "patch", result }, transfers);
    } else {
      const result = await tool.buildStompFromSource(
        data.cache,
        data.req,
        { allowStereoFold: data.allowStereoFold },
        on,
      );
      const away = refusedAddress();
      if (away) throw new Error(away);
      const transfers: Transferable[] = [];
      if (result.ohx) transfers.push(result.ohx.buffer);
      if (result.stomp?.plan) {
        for (const r of result.stomp.plan.regions) transfers.push(r.bytes.buffer);
      }
      reply({ t: "source", result }, transfers);
    }
  } catch (e) {
    reply({ t: "error", error: messageOf(e) });
  }
};
