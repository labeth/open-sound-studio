// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Tests for the one-click "Try on HX Stomp" RAM-run path: actionable fit advice, WebUSB
// protocol against the named StompUsbStandIn, local firmware store, dialog notices, and
// optional WASM-vs-CLI byte-equality verification when STOMP_TEST_STOCK_HXF is provided.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { Dialog } from "../src/dialogs/dialog.tsx";
import { StompDialogView, type StompDialogViewProps, stompCategoryLabel } from "../src/dialogs/stomp.tsx";
import { Writer } from "../src/lib/bytes.ts";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import {
  checkHxtra,
  HXTRA_DM_STATE_MAX,
  HXTRA_SDRAM_STATE_MAX,
  IMPORT_TABLE,
  stompPrecheckAdvice,
  stompReportAdvice,
} from "../src/lib/hxtra.ts";
import { readModule, writeModule, writeParams } from "../src/lib/ohx.ts";
import { crc32, RamRunError, type RamRunPlan, type RamRunStage, RB, runRam } from "../src/lib/ramrun.ts";
import { unpackStompStock } from "../src/lib/stompbuild.ts";
import { StompUsbStandIn } from "../src/lib/stompstandin.ts";
import {
  acceptStompSafety,
  clearStoredStompStock,
  hasAcceptedStompSafety,
  loadStoredStompStock,
  openStompDb,
  saveStoredStompStock,
} from "../src/lib/stompstore.ts";
import type { Sound } from "../src/state/library.ts";
import { executeStompRamRun, importStompStockFile, prepareStompRamRun } from "../src/state/stomp.ts";
import { Note } from "../src/ui/parts.tsx";
import { parts } from "./helpers.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sampleInfo(over: Partial<ModuleInfo> = {}): ModuleInfo {
  return {
    title: "Echo",
    module: "org.example.delay.echo",
    version: "1.0.0",
    description: "",
    tags: [],
    cls: "delay",
    author: "A",
    license: "GPL-3.0-or-later",
    nIn: 1,
    nOut: 1,
    params: parts.params,
    ui: parts.ui,
    voices: 0,
    size: "normal",
    unfinished: false,
    irSamples: 0,
    slots: [],
    meters: [],
    drumKeys: [],
    voice: {},
    problems: [],
    ...over,
  };
}

function makeSimpleDspx(nCode: number, importIds: number[]): Uint8Array {
  const codeWords = Math.ceil((nCode * 3) / 2);
  const table = writeParams(parts.params);
  const nData = 12 + 4 * parts.params.length;
  const data = new Uint32Array(nData);
  data[4] = 12;
  const dataBytes = new Uint8Array(data.buffer);
  parts.params.forEach((_, k) => {
    const at = 4 * (12 + 4 * k);
    dataBytes.set(table.subarray(20 * k, 20 * k + 12), at);
    dataBytes.set(table.subarray(20 * k + 16, 20 * k + 20), at + 12);
  });
  const body = new Writer();
  for (let i = 0; i < codeWords; i++) body.u32(0);
  body.bytes(dataBytes);
  for (const id of importIds) body.u32(id);
  const bodyBytes = body.finish();
  const w = new Writer()
    .u32(0x4f485831)
    .u32(1)
    .u32(16 + bodyBytes.length / 4)
    .u32(0)
    .u32(nCode)
    .u32(nData)
    .u32(4)
    .u32(0)
    .u32(importIds.length)
    .u32(0)
    .u32(16)
    .u32(0)
    .u32(1)
    .u32(1)
    .u32(parts.params.length)
    .u32(0);
  const out = new Uint8Array(64 + bodyBytes.length);
  out.set(w.finish(), 0);
  out.set(bodyBytes, 64);
  return out;
}

test("stompPrecheckAdvice tells clearly whether a sound fits and what to change", () => {
  expect(stompPrecheckAdvice(sampleInfo()).fits).toBe(true);

  const stereo = stompPrecheckAdvice(sampleInfo({ nIn: 2, nOut: 2 }));
  expect(stereo.fits).toBe(true);
  expect(stereo.notes[0]).toMatch(/summed to mono/);

  const unit = stompPrecheckAdvice(sampleInfo({ size: "unit" }));
  expect(unit.fits).toBe(false);
  expect(unit.changes[0]).toMatch(/single-block/);

  const p0 = parts.params[0];
  const tooMany = stompPrecheckAdvice(
    sampleInfo({ params: Array.from({ length: 10 }, (_, i) => ({ ...p0, label: `K${i + 1}` })) }),
  );
  expect(tooMany.fits).toBe(false);
  expect(tooMany.changes[0]).toMatch(/Remove 2 controls/);

  const noKnobs = stompPrecheckAdvice(sampleInfo({ params: [] }));
  expect(noKnobs.fits).toBe(false);
  expect(noKnobs.changes[0]).toMatch(/Add at least 1 control/);

  const withIr = stompPrecheckAdvice(sampleInfo({ params: [{ ...p0, resource: "ir" }] }));
  expect(withIr.fits).toBe(false);
  expect(withIr.changes[0]).toMatch(/Remove the impulse response/);
});

test("stompReportAdvice translates compiled budget failures into plain changes", async () => {
  const accId = IMPORT_TABLE.indexOf("_acc_add");
  const mod = await readModule(
    await writeModule(
      {
        ...parts,
        header: {
          ...parts.header,
          nIn: 1,
          nOut: 1,
          blockSamples: 16 as const,
          cycles: 140_000,
          codeWords48: 5_000,
          stateInt: HXTRA_DM_STATE_MAX + 50,
          stateExt: HXTRA_SDRAM_STATE_MAX + 100,
        },
        images: [makeSimpleDspx(5_000, [accId])],
      },
      null,
    ),
  );
  const adv = stompReportAdvice(checkHxtra(mod));
  expect(adv.fits).toBe(false);
  const expected = ["_acc_add", "internal state memory", "Shorten delay lines", "CPU usage", "compiled code fits"];
  expect(expected.every((needle) => adv.changes.some((c) => c.includes(needle)))).toBe(true);
});

test("WebUSB runRam completes all 3 stages against named StompUsbStandIn", async () => {
  const loader = new Uint8Array(readFileSync(new URL("../public/stomp/firmware-ramboot.dfu", import.meta.url)));
  expect(loader.length).toBe(4112);

  const regA = new Uint8Array(4096).fill(0x5a);
  const regB = new Uint8Array(64).fill(0xa5);
  const checkCrc = 0x1234_5678;
  const plan: RamRunPlan = {
    regions: [
      { addr: 0x2900_0000, label: "hook, overlay table and sectors", bytes: regA },
      { addr: 0x29ef_f000, label: "boot descriptor", bytes: regB },
    ],
    checks: [[0x8803, 128, checkCrc, 2]],
  };

  const standIn = new StompUsbStandIn({
    initialPhase: "line6",
    emmcCrcs: new Map([["34819:128", checkCrc]]),
  });
  expect(standIn.kind).toContain("stand-in");

  const stages: RamRunStage[] = [];
  await runRam({
    plan,
    loader,
    usb: standIn,
    ask: async () => {},
    unask: () => {},
    stage: (s) => stages.push(s),
    sleep: async () => {},
    drainMs: 0,
    servicePauseMs: 0,
  });

  expect({
    stages,
    phase: standIn.phase,
    goTriggered: standIn.goTriggered,
    emmcChecksVerified: standIn.emmcChecksVerified,
    dfuOk: standIn.dfuImage.length === loader.length,
    crcA: crc32(standIn.sdramWrites.get(0x2900_0000)!),
  }).toEqual({
    stages: ["reboot", "dfu", "loader", "emmc", "upload", "start"],
    phase: "running",
    goTriggered: true,
    emmcChecksVerified: 1,
    dfuOk: true,
    crcA: crc32(regA),
  });
  expect(standIn.dfuImage).toEqual(loader);
  expect(standIn.sdramWrites.get(0x2900_0000)).toEqual(regA);
  expect(standIn.sdramWrites.get(0x29ef_f000)).toEqual(regB);
});

test("WebUSB runRam reports eMMC mismatch and DFU failure against StompUsbStandIn", async () => {
  const loader = new Uint8Array(readFileSync(new URL("../public/stomp/firmware-ramboot.dfu", import.meta.url)));
  const plan: RamRunPlan = {
    regions: [{ addr: 0x29ef_f000, label: "boot descriptor", bytes: new Uint8Array(64) }],
    checks: [[0x8803, 128, 0x1111_2222, 2]],
  };

  const badEmmc = new StompUsbStandIn({
    initialPhase: "loader",
    emmcCrcs: new Map([["34819:128", 0x1111_2222]]),
    corruptEmmc: true,
  });
  await expect(
    runRam({ plan, loader, usb: badEmmc, ask: async () => {}, sleep: async () => {}, drainMs: 0, servicePauseMs: 0 }),
  ).rejects.toMatchObject({ code: "emmc" });

  const badDfu = new StompUsbStandIn({ initialPhase: "dfu", failDfu: true });
  await expect(
    runRam({ plan, loader, usb: badDfu, ask: async () => {}, sleep: async () => {}, drainMs: 0, servicePauseMs: 0 }),
  ).rejects.toBeInstanceOf(RamRunError);
});

test("local firmware store persists stock cache and safety acknowledgment", async () => {
  await clearStoredStompStock();
  expect(await loadStoredStompStock()).toBeNull();
  const sample = {
    md5: "a2cd8f4ae56f49415380270ebc484bf1",
    unit: "HX Stomp",
    fileName: "HX_Stomp_v3.80.0_0x103966115.hxf",
    savedAt: 1234,
    cache: new Uint8Array([1, 2, 3, 4]),
  };
  await saveStoredStompStock(sample);
  expect(await loadStoredStompStock()).toEqual(sample);
  await clearStoredStompStock();
  expect(await loadStoredStompStock()).toBeNull();

  acceptStompSafety();
  expect(hasAcceptedStompSafety()).toBe(true);
});

function isVNode(node: unknown): node is { type: unknown; props: Record<string, unknown> } {
  if (!node || typeof node !== "object") return false;
  return "type" in node && "props" in node;
}

function collectVNodeElement(
  v: { type: unknown; props: Record<string, unknown> },
  notes: string[],
  texts: string[],
): void {
  if (v.type === Note && typeof v.props.title === "string") notes.push(v.props.title);
  if (typeof v.type === "function" && v.type !== Note && v.type !== Dialog) {
    collectVNodeNotesAndText((v.type as (p: Record<string, unknown>) => unknown)(v.props), notes, texts);
    return;
  }
  collectVNodeNotesAndText(v.props.children, notes, texts);
  if (v.props.footer) collectVNodeNotesAndText(v.props.footer, notes, texts);
}

function isTextLeaf(node: unknown): node is string | number {
  return typeof node === "string" || typeof node === "number";
}

function collectVNodeNotesAndText(node: unknown, notes: string[], texts: string[]): void {
  if (node == null || typeof node === "boolean") return;
  if (isTextLeaf(node)) {
    texts.push(String(node));
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectVNodeNotesAndText(item, notes, texts);
    return;
  }
  if (isVNode(node)) collectVNodeElement(node, notes, texts);
}

function renderStompView(over: Partial<StompDialogViewProps> = {}): { notes: string[]; text: string } {
  const sound: Sound = {
    id: "stomp-view-test",
    origin: "mine",
    lang: "faust",
    info: sampleInfo(),
    print: null,
    presets: [],
    modified: 0,
    source: "process = _;",
  };
  const props: StompDialogViewProps = {
    sound,
    pre: { fits: true, changes: [], notes: [] },
    hasBuilder: true,
    hasUsb: true,
    stock: null,
    loaded: true,
    safetyDone: false,
    safetyChecked: false,
    busyStage: null,
    busyFrac: null,
    error: null,
    prepared: null,
    usbStage: null,
    usbFrac: null,
    askStage: null,
    runDone: false,
    onClose: () => {},
    onPickStock: () => {},
    onForgetStock: () => {},
    onToggleSafety: () => {},
    onStartRamRun: () => {},
    onClickAsk: () => {},
    ...over,
  };
  const notes: string[] = [];
  const texts: string[] = [];
  collectVNodeNotesAndText(StompDialogView(props), notes, texts);
  return { notes, text: texts.join(" ") };
}

function fakePrepared(category: string, displayName: string) {
  const plan: RamRunPlan = { regions: [], checks: [] };
  const report = {
    ok: true,
    issues: [],
    warnings: [],
    blockSamples: 16 as const,
    nIn: 1,
    nOut: 1,
    nParams: 1,
    cycles: 200,
    dspCost: 150,
    stateInt: 8,
    stateExt: 0,
    codeWords: 240,
    dataWords: 16,
    estimatedBlock3Words: 2400,
    estimatedEntry2Bytes: 7000,
    maxNamSlots: 0 as const,
    imports: [],
    refusedImports: [],
    unknownImportIds: [],
    reportText: "",
  };
  return {
    soundId: "s",
    sourceKey: "k",
    ohx: new Uint8Array(1),
    report,
    advice: { fits: true, changes: [], notes: [] },
    stomp: { ok: true, category, displayName, totalBytes: 3_000_000, plan },
    plan,
    buildMs: 1200,
  };
}

test("StompDialogView renders precheck, setup, and category labels", () => {
  expect([
    stompCategoryLabel("volume"),
    stompCategoryLabel("eq"),
    stompCategoryLabel("pitch"),
    stompCategoryLabel("delay"),
  ]).toEqual(["Volume/Pan", "EQ", "Pitch/Synth", "Delay"]);

  const bad = renderStompView({
    hasBuilder: false,
    pre: { fits: false, changes: ["Remove 1 control"], notes: [] },
  });
  expect(bad.notes).toContain("No unit builder in this page");
  expect(bad.notes).toContain("Sound does not fit HX Stomp yet");

  const setup = renderStompView({
    pre: { fits: true, changes: [], notes: ["Stereo input summed to mono."] },
    hasUsb: false,
    stock: null,
    safetyDone: false,
  });
  for (const title of [
    "Mono conversion on HX Stomp",
    "Step 1: Choose your stock HX Stomp 3.80.0 firmware (.hxf)",
    "Read before your first HX Stomp run",
    "WebUSB unavailable in this browser",
  ]) {
    expect(setup.notes).toContain(title);
  }
});

test("StompDialogView renders ready, sending, running, error, and hxtra credits", () => {
  const ready = renderStompView({
    stock: { md5: "x", unit: "HX Stomp", fileName: "stock.hxf", savedAt: 1, cache: new Uint8Array(1) },
    safetyDone: true,
    prepared: fakePrepared("volume", "Easy Gain"),
  });
  expect(ready.notes).toContain("Ready for HX Stomp RAM run");

  const sending = renderStompView({ usbStage: "upload", usbFrac: 0.5 });
  expect(sending.notes).toContain("Sending to HX Stomp RAM");

  const runningVol = renderStompView({ runDone: true, prepared: fakePrepared("volume", "Easy Gain") });
  expect(runningVol.notes).toContain("Running from HX Stomp RAM");
  expect(runningVol.text).toContain("Volume/Pan");
  expect(runningVol.text).toContain("Easy Gain");

  const runningEq = renderStompView({ runDone: true, prepared: fakePrepared("eq", "Tone Tilt") });
  expect(runningEq.text).toContain("EQ");

  const failed = renderStompView({ error: "USB cable unplugged." });
  expect(failed.notes).toContain("Could not run on HX Stomp");
  const wantStrings = [
    "USB cable unplugged.",
    "Denny Wiseman",
    "Derek Bui",
    "hx-stomp-nam-lite",
    "Copyright (C) 2026 Derek Bui",
    "did not test or approve",
  ];
  expect(wantStrings.every((w) => failed.text.includes(w))).toBe(true);
});

test("runtime error paths for WebUSB, loader fetch, IndexedDB, and StompUsbStandIn", async () => {
  const plan: RamRunPlan = { regions: [], checks: [] };
  const noopCb = { ask: async () => {}, unask: () => {}, stage: () => {}, progress: () => {}, log: () => {} };

  vi.stubGlobal("navigator", {});
  await expect(executeStompRamRun(plan, noopCb)).rejects.toThrow(
    "This browser does not support WebUSB. Open Sound Studio in Chromium or Chrome to run on HX Stomp.",
  );

  vi.stubGlobal("document", { baseURI: "http://127.0.0.1/" });
  vi.stubGlobal("navigator", { usb: new StompUsbStandIn() });
  vi.stubGlobal("fetch", async () => ({ ok: false, status: 404 }));
  await expect(executeStompRamRun(plan, noopCb)).rejects.toThrow("Could not load RAM runner image (404).");

  const standIn = new StompUsbStandIn({ initialPhase: "loader" });
  await expect(standIn.requestDevice({ filters: [{ vendorId: 0x9999, productId: 0x9999 }] })).rejects.toThrow(
    "StompUsbStandIn: no matching simulated USB device present",
  );
  const [loaderDev] = await standIn.getDevices();
  await expect(
    loaderDev.controlTransferIn({ requestType: "vendor", recipient: "device", request: 0xee, value: 0, index: 0 }, 4),
  ).rejects.toThrow("StompUsbStandIn: unknown vendor IN");
  await expect(
    loaderDev.controlTransferOut({
      requestType: "vendor",
      recipient: "device",
      request: RB.REQ_GO,
      value: 0,
      index: 0,
    }),
  ).rejects.toThrow("bad GO_KEY");

  vi.stubGlobal("indexedDB", {
    open: () => {
      const req: { onerror?: () => void; error: null } = { error: null };
      queueMicrotask(() => req.onerror?.());
      return req;
    },
  });
  await expect(openStompDb()).rejects.toThrow("Could not open local firmware storage.");
});

test("runtime error paths for Stomp worker crash, wrong stock .hxf, and failed source build", async () => {
  vi.stubGlobal("document", { baseURI: "http://127.0.0.1/" });
  vi.stubGlobal("location", { href: "http://127.0.0.1/" });
  let workerMode: "crash" | "bad-stock" | "bad-source" = "crash";
  class MockWorker {
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage() {
      queueMicrotask(() => {
        if (workerMode === "crash") this.onerror?.();
        else if (workerMode === "bad-stock") this.onmessage?.({ data: { t: "stock", result: { ok: false } } });
        else this.onmessage?.({ data: { t: "source", result: { diagnostics: [] } } });
      });
    }
    terminate() {}
  }
  vi.stubGlobal("Worker", MockWorker);
  const watch = { on: () => {}, stop: new AbortController().signal };

  workerMode = "crash";
  await expect(unpackStompStock(new Uint8Array(4), watch)).rejects.toThrow("The HX Stomp firmware builder stopped.");

  workerMode = "bad-stock";
  const fakeFile = { name: "wrong.hxf", arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
  await expect(importStompStockFile(fakeFile, watch)).rejects.toThrow(
    "This is not the stock HX Stomp 3.80.0 firmware file.",
  );

  workerMode = "bad-source";
  const sound: Sound = {
    id: "bad-src",
    origin: "mine",
    lang: "faust",
    info: sampleInfo(),
    print: null,
    presets: [],
    modified: 0,
    source: "process = _;",
  };
  const stock = { md5: "x", unit: "HX Stomp", fileName: "stock.hxf", savedAt: 1, cache: new Uint8Array(4) };
  await expect(prepareStompRamRun(sound, stock, watch)).rejects.toThrow("The sound could not be built for HX Stomp.");
});

test.runIf(Boolean(process.env.STOMP_TEST_STOCK_HXF))(
  "builder.wasm in-page Stomp patcher matches CLI build byte-for-byte",
  { timeout: 120_000 },
  async () => {
    const stockPath = process.env.STOMP_TEST_STOCK_HXF!;
    const ohxPath = process.env.STOMP_TEST_OHX!;
    const cliPlanDir = process.env.STOMP_TEST_CLI_PLAN!;

    const stockHxf = new Uint8Array(readFileSync(stockPath));
    const ohx = new Uint8Array(readFileSync(ohxPath));
    const wasm = readFileSync(new URL("../public/unit/builder.wasm", import.meta.url));
    const mod = (await import(new URL("../public/unit/builder.mjs", import.meta.url).href)) as {
      loadStompStock(
        b: Uint8Array,
        on?: unknown,
        opts?: { code?: BufferSource },
      ): Promise<{ ok: boolean; md5?: string; cache?: Uint8Array }>;
      buildStompRam(
        input: { cache: Uint8Array; ohx: Uint8Array; opts: { allowStereoFold: boolean } },
        on?: unknown,
        wopts?: { code?: BufferSource },
      ): Promise<{ ok: boolean; plan?: RamRunPlan }>;
    };

    const loaded = await mod.loadStompStock(stockHxf, () => {}, { code: wasm });
    expect(loaded.ok).toBe(true);
    expect(loaded.md5).toBe("a2cd8f4ae56f49415380270ebc484bf1");

    const built = await mod.buildStompRam({ cache: loaded.cache!, ohx, opts: { allowStereoFold: false } }, () => {}, {
      code: wasm,
    });
    expect(built.ok).toBe(true);
    expect(built.plan).toBeDefined();

    const cliMeta = JSON.parse(readFileSync(join(cliPlanDir, "plan.json"), "utf8")) as {
      regions: { addr: number; file: string }[];
      checks: [number, number, number, number][];
    };
    expect(built.plan!.checks).toEqual(cliMeta.checks);
    expect(built.plan!.regions.length).toBe(cliMeta.regions.length);
    for (let i = 0; i < cliMeta.regions.length; i++) {
      const want = new Uint8Array(readFileSync(join(cliPlanDir, cliMeta.regions[i].file)));
      expect(built.plan!.regions[i].addr).toBe(cliMeta.regions[i].addr);
      expect(built.plan!.regions[i].bytes).toEqual(want);
    }
  },
);
