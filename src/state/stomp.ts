// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// State and actions for the one-click "Try on HX Stomp" RAM-run path.
import { signal } from "@preact/signals";
import { checkHxtra, type HxtraReport, type StompFitAdvice, stompReportAdvice } from "../lib/hxtra.ts";
import { presetsText } from "../lib/moduletext.ts";
import { readModule } from "../lib/ohx.ts";
import { type RamRunAskStage, type RamRunPlan, type RamRunStage, runRam, type UsbHostLike } from "../lib/ramrun.ts";
import { buildStompFromSourceInWorker, patchStompOhx, unpackStompStock } from "../lib/stompbuild.ts";
import type { StompRamResult } from "../lib/stompbuild.worker.ts";
import {
  acceptStompSafety,
  clearStoredStompStock,
  hasAcceptedStompSafety,
  loadStoredStompStock,
  type StoredStompStock,
  saveStoredStompStock,
} from "../lib/stompstore.ts";
import type { Watch } from "../lib/unitbuild.ts";
import { wholeSource } from "./build.ts";
import { panelOf, type Sound } from "./library.ts";

/** The sound currently open in the "Try on HX Stomp" dialog. */
export const tryingStomp = signal<Sound | null>(null);
/** Cached stock HX Stomp 3.80.0 firmware kept locally in IndexedDB (never uploaded). */
export const stompStock = signal<StoredStompStock | null>(null);
export const stompStockLoaded = signal(false);
/** Whether the user has already acknowledged the short hardware safety notice. */
export const stompSafetyAccepted = signal(hasAcceptedStompSafety());

export interface StompPrepared {
  soundId: string;
  sourceKey: string;
  ohx: Uint8Array;
  report: HxtraReport;
  advice: StompFitAdvice;
  stomp?: StompRamResult;
  plan?: RamRunPlan;
  buildMs: number;
}

/** Optional test hook on globalThis so muted browser tests can inject a named StompUsbStandIn. */
interface StompTestGlobals {
  __STUDIO_STOMP_USB__?: UsbHostLike;
  __STUDIO_STOMP_LAST_PLAN__?: {
    soundTitle: string;
    displayName?: string;
    category?: string;
    presetId?: number;
    dspCost?: number;
    buildMs: number;
    plan: RamRunPlan;
    ohx: Uint8Array;
  };
}

let cachedOhx: { key: string; bytes: Uint8Array } | null = null;
let cachedLoader: Promise<Uint8Array> | null = null;

export async function initStompStock(): Promise<StoredStompStock | null> {
  if (!stompStockLoaded.value) {
    stompStock.value = await loadStoredStompStock();
    stompStockLoaded.value = true;
  }
  return stompStock.value;
}

export function confirmStompSafety(): void {
  acceptStompSafety();
  stompSafetyAccepted.value = true;
}

export async function forgetStompStock(): Promise<void> {
  await clearStoredStompStock();
  stompStock.value = null;
}

export async function importStompStockFile(file: File, watch: Watch): Promise<StoredStompStock> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await unpackStompStock(bytes, watch);
  if (!res.ok || !res.cache || !res.md5) {
    throw new Error(res.error ?? "This is not the stock HX Stomp 3.80.0 firmware file.");
  }
  const entry: StoredStompStock = {
    md5: res.md5,
    unit: res.unit ?? "HX Stomp",
    fileName: file.name,
    savedAt: Date.now(),
    cache: res.cache,
  };
  await saveStoredStompStock(entry);
  stompStock.value = entry;
  stompStockLoaded.value = true;
  return entry;
}

interface SourceBundle {
  key: string;
  source: string;
  ui: string | null;
  presets: string | null;
}

async function sourceKeyOf(s: Sound): Promise<SourceBundle> {
  const source = await wholeSource(s);
  const ui = await panelOf(s);
  const presets = presetsText(s.info.module, s.presets);
  const key = `${s.id}|${s.lang}|${s.info.title}|${s.info.version}|${source.length}|${source}|${ui ?? ""}|${presets ?? ""}`;
  return { key, source, ui, presets };
}

async function buildOrPatchOhx(
  ctx: { sound: Sound; stock: StoredStompStock; bundle: SourceBundle },
  watch: Watch,
): Promise<{ ohx: Uint8Array; stomp?: StompRamResult }> {
  const { sound: s, stock, bundle } = ctx;
  const allowStereoFold = s.info.nIn === 2;
  if (cachedOhx && cachedOhx.key === bundle.key) {
    const ohx = cachedOhx.bytes;
    const stomp = await patchStompOhx({ cache: stock.cache, ohx, allowStereoFold }, watch);
    return { ohx, stomp };
  }
  const req = {
    source: bundle.source,
    lang: s.lang,
    name: s.info.title,
    ui: bundle.ui,
    presets: bundle.presets,
    experimental: s.experimental ?? false,
    blockSize: 16 as const,
  };
  const built = await buildStompFromSourceInWorker({ cache: stock.cache, req, allowStereoFold }, watch);
  if (!built.ohx) {
    const firstErr = built.diagnostics.find((d) => d.severity === "error")?.message;
    throw new Error(firstErr ?? built.error ?? "The sound could not be built for HX Stomp.");
  }
  cachedOhx = { key: bundle.key, bytes: built.ohx };
  return { ohx: built.ohx, stomp: built.stomp };
}

function resolveFailureAdvice(advice: StompFitAdvice, stomp?: StompRamResult): StompFitAdvice {
  const stompErr = stomp && !stomp.ok ? stomp.error : undefined;
  return stompErr && advice.fits ? { fits: false, changes: [stompErr], notes: [] } : advice;
}

function recordLastPlan(sound: Sound, prepared: StompPrepared): void {
  if (!prepared.plan || !prepared.stomp) return;
  const g = globalThis as unknown as StompTestGlobals;
  g.__STUDIO_STOMP_LAST_PLAN__ = {
    soundTitle: sound.info.title,
    displayName: prepared.stomp.displayName,
    category: prepared.stomp.category,
    presetId: prepared.stomp.presetId,
    dspCost: prepared.stomp.dspCost,
    buildMs: prepared.buildMs,
    plan: prepared.plan,
    ohx: prepared.ohx,
  };
}

/** Build a 16-sample .ohx (reusing cached .ohx if unchanged) and patch cached stock firmware into a RAM-run plan. */
export async function prepareStompRamRun(s: Sound, stock: StoredStompStock, watch: Watch): Promise<StompPrepared> {
  const t0 = performance.now();
  const bundle = await sourceKeyOf(s);
  const { ohx, stomp } = await buildOrPatchOhx({ sound: s, stock, bundle }, watch);
  const mod = await readModule(ohx);
  const report = checkHxtra(mod, { allowStereoFold: s.info.nIn === 2 });
  const advice = stompReportAdvice(report);
  const buildMs = Math.round(performance.now() - t0);

  const ready = report.ok && Boolean(stomp?.ok && stomp.plan);
  if (!ready) {
    return {
      soundId: s.id,
      sourceKey: bundle.key,
      ohx,
      report,
      advice: resolveFailureAdvice(advice, stomp),
      stomp,
      buildMs,
    };
  }
  const prepared: StompPrepared = {
    soundId: s.id,
    sourceKey: bundle.key,
    ohx,
    report,
    advice,
    stomp,
    plan: stomp?.plan,
    buildMs,
  };
  recordLastPlan(s, prepared);
  return prepared;
}

function loadRambootDfu(): Promise<Uint8Array> {
  return (cachedLoader ??= fetch(new URL("stomp/firmware-ramboot.dfu", document.baseURI))
    .then(async (r) => {
      if (!r.ok) throw new Error(`Could not load RAM runner image (${r.status}).`);
      return new Uint8Array(await r.arrayBuffer());
    })
    .catch((e) => {
      cachedLoader = null;
      throw e;
    }));
}

export function getStompUsbHost(): UsbHostLike | null {
  const g = globalThis as unknown as StompTestGlobals;
  if (g.__STUDIO_STOMP_USB__) return g.__STUDIO_STOMP_USB__;
  const nav = globalThis.navigator as unknown as { usb?: UsbHostLike } | undefined;
  return nav?.usb ?? null;
}

export interface StompRunCallbacks {
  ask(stage: RamRunAskStage): Promise<void>;
  unask(): void;
  stage(stage: RamRunStage): void;
  progress(fraction: number, label: string): void;
  log(text: string): void;
}

/** Execute the RAM run over WebUSB (writes nothing to eMMC). */
export async function executeStompRamRun(plan: RamRunPlan, cb: StompRunCallbacks): Promise<void> {
  const usb = getStompUsbHost();
  if (!usb) {
    throw new Error(
      "This browser does not support WebUSB. Open Sound Studio in Chromium or Chrome to run on HX Stomp.",
    );
  }
  const loader = await loadRambootDfu();
  await runRam({
    plan,
    loader,
    usb,
    ask: cb.ask,
    unask: cb.unask,
    stage: cb.stage,
    progress: cb.progress,
    log: cb.log,
    drainMs: 1000,
    servicePauseMs: 425,
  });
}
