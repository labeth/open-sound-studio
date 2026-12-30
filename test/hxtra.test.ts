// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Tests for the hxtra 16-sample .ohx compatibility check and import whitelist.
import { expect, test } from "vitest";
import { Dialog } from "../src/dialogs/dialog.tsx";
import { HxtraDialogView, type HxtraDialogViewProps } from "../src/dialogs/hxtra.tsx";
import { Writer } from "../src/lib/bytes.ts";
import type { ModuleInfo, Param } from "../src/lib/faustui.ts";
import {
  checkHxtra,
  estimateLibmFootprint,
  HXTRA_DM_STATE_MAX,
  HXTRA_SDRAM_STATE_MAX,
  IMPORT_TABLE,
  precheckHxtra,
} from "../src/lib/hxtra.ts";
import { dspxImportIds, type ModuleFile, readModule, writeModule, writeParams } from "../src/lib/ohx.ts";
import type { Sound } from "../src/state/library.ts";
import { Note } from "../src/ui/parts.tsx";
import { parts } from "./helpers.ts";

/** Minimal valid DSPX image carrying the given import IDs, code/data sizes, and parameter table. */
function makeImage(params: Param[], importIds: number[], opts: { nCode?: number; bss?: number } = {}): Uint8Array {
  const nCode = opts.nCode ?? 64;
  const bss = opts.bss ?? 4;
  const codeWords = Math.ceil((nCode * 3) / 2);
  const table = writeParams(params);
  const nData = 12 + 4 * params.length;
  const data = new Uint32Array(nData);
  data[4] = 12; // param table offset inside data
  const dataBytes = new Uint8Array(data.buffer);
  params.forEach((_, k) => {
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
    .u32(0x4f485831) // magic
    .u32(1) // abi
    .u32(16 + bodyBytes.length / 4) // total_words
    .u32(0) // crc32
    .u32(nCode)
    .u32(nData)
    .u32(bss)
    .u32(0) // n_relocs
    .u32(importIds.length)
    .u32(0) // class_off
    .u32(16) // state_int
    .u32(0) // state_ext
    .u32(1) // n_in
    .u32(1) // n_out
    .u32(params.length)
    .u32(0); // events
  const out = new Uint8Array(64 + bodyBytes.length);
  out.set(w.finish(), 0);
  out.set(bodyBytes, 64);
  return out;
}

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

test("decodes DSPX import IDs and passes clean 16-sample mono effect", async () => {
  const fdivId = IMPORT_TABLE.indexOf("__sharc_fdiv");
  const restoreId = IMPORT_TABLE.indexOf("__sharc_restore_r0");
  expect(fdivId).toBeGreaterThan(0);
  expect(restoreId).toBeGreaterThan(0);

  const img = makeImage(parts.params, [fdivId, restoreId], { nCode: 240, bss: 4 });
  expect(dspxImportIds(img)).toEqual([fdivId, restoreId]);

  const bytes = await writeModule(
    {
      ...parts,
      header: { ...parts.header, nIn: 1, nOut: 1, blockSamples: 16, cycles: 2500, codeWords48: 240, stateInt: 32 },
      images: [img],
    },
    null,
  );
  const mod = await readModule(bytes);
  expect(mod.header.blockSamples).toBe(16);

  const rep = checkHxtra(mod);
  expect({
    ok: rep.ok,
    issues: rep.issues,
    warnings: rep.warnings,
    estimatedBlock3Words: rep.estimatedBlock3Words,
    maxNamSlots: rep.maxNamSlots,
    imports: rep.imports,
    fitsEntry2: rep.estimatedEntry2Bytes <= 8_856,
    hasCompatible: rep.reportText.includes("COMPATIBLE"),
    hasUntested: rep.reportText.includes("Untested on real hardware"),
  }).toEqual({
    ok: true,
    issues: [],
    warnings: [],
    estimatedBlock3Words: 2_388,
    maxNamSlots: 2,
    imports: ["__sharc_fdiv", "__sharc_restore_r0"],
    fitsEntry2: true,
    hasCompatible: true,
    hasUntested: true,
  });
});

test("enforces mono FX DM and SDRAM state limits", async () => {
  const mk = async (stateInt: number, stateExt: number) =>
    readModule(
      await writeModule(
        {
          ...parts,
          header: {
            ...parts.header,
            nIn: 1,
            nOut: 1,
            blockSamples: 16 as const,
            cycles: 2000,
            codeWords48: 200,
            stateInt,
            stateExt,
          },
          images: [makeImage(parts.params, [], { nCode: 200, bss: 0 })],
        },
        null,
      ),
    );

  expect(checkHxtra(await mk(HXTRA_DM_STATE_MAX, HXTRA_SDRAM_STATE_MAX)).ok).toBe(true);
  expect(checkHxtra(await mk(HXTRA_DM_STATE_MAX + 1, 0)).ok).toBe(false);
  expect(checkHxtra(await mk(16, HXTRA_SDRAM_STATE_MAX + 1)).ok).toBe(false);
});

test("accounts for Entry 2 boot-stream headroom alongside Block 3 words", async () => {
  const mkCode = async (nCode: number) =>
    readModule(
      await writeModule(
        {
          ...parts,
          header: {
            ...parts.header,
            nIn: 1,
            nOut: 1,
            blockSamples: 16 as const,
            cycles: 4000,
            codeWords48: nCode,
            stateInt: 32,
          },
          images: [makeImage(parts.params, [], { nCode, bss: 4 })],
        },
        null,
      ),
    );

  // Fits 1-slot Block 3 words (< 7,290) but exceeds 1-slot Entry 2 bytes (> 8,888) -> requires 0 NAM slots.
  const mid = checkHxtra(await mkCode(1_100));
  expect(mid.ok).toBe(true);
  expect(mid.maxNamSlots).toBe(0);

  // Fits 0-slot Block 3 words (< 14,239) but exceeds 0-slot Entry 2 bytes (> 33,640) -> incompatible.
  const huge = checkHxtra(await mkCode(4_900));
  expect(huge.ok).toBe(false);
  expect(huge.maxNamSlots).toBeNull();
  expect(huge.issues.some((e) => e.includes("Entry 2"))).toBe(true);
});

test("accounts for lazily linked libm footprint in Block 3 and Entry 2 budgets", async () => {
  expect(estimateLibmFootprint(["_sqrtf"])).toEqual({ insns: 59, data: 0 });
  expect(estimateLibmFootprint(["_expf"])).toEqual({ insns: 522, data: 84 });
  expect(estimateLibmFootprint(["_tanf"])).toEqual({ insns: 1_654, data: 28 });
  expect(estimateLibmFootprint(["_expf", "_tanf", "_powf"])).toEqual({ insns: 3_229, data: 348 });

  const tanId = IMPORT_TABLE.indexOf("_tanf");
  const powId = IMPORT_TABLE.indexOf("_powf");
  const mkLibm = async (nCode: number, ids: number[]) =>
    readModule(
      await writeModule(
        {
          ...parts,
          header: {
            ...parts.header,
            nIn: 1,
            nOut: 1,
            blockSamples: 16 as const,
            cycles: 2500,
            codeWords48: nCode,
            stateInt: 34,
          },
          images: [makeImage(parts.params, ids, { nCode, bss: 2 })],
        },
        null,
      ),
    );

  // Small delay with _tanf: fits 0 NAM slots (trig.o + fdiv pushes Entry 2 past 1-slot 8,888 B).
  const delay = checkHxtra(await mkLibm(629, [tanId]));
  expect(delay.ok).toBe(true);
  expect(delay.maxNamSlots).toBe(0);
  expect(delay.estimatedEntry2Bytes).toBeGreaterThan(8_888);

  // Large module importing _tanf + _powf overflows 0-slot Entry 2 once libm is included.
  const heavy = checkHxtra(await mkLibm(2_000, [tanId, powId]));
  expect(heavy.ok).toBe(false);
  expect(heavy.maxNamSlots).toBeNull();
  expect(heavy.issues.some((e) => e.includes("Entry 2"))).toBe(true);
});

function isVNode(node: unknown): node is { type: unknown; props: Record<string, unknown> } {
  if (!node || typeof node !== "object") return false;
  return "type" in node && "props" in node;
}

function collectHxtraElement(v: { type: unknown; props: Record<string, unknown> }, notes: string[]): void {
  if (v.type === Note && typeof v.props.title === "string") notes.push(v.props.title);
  if (typeof v.type === "function" && v.type !== Note && v.type !== Dialog) {
    collectHxtraNotes((v.type as (p: Record<string, unknown>) => unknown)(v.props), notes);
    return;
  }
  collectHxtraNotes(v.props.children, notes);
}

function collectHxtraNotes(node: unknown, notes: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectHxtraNotes(item, notes);
    return;
  }
  if (isVNode(node)) collectHxtraElement(node, notes);
}

test("HxtraDialogView renders hardware warning, builder status, precheck issues, and build results at runtime", () => {
  const sound: Sound = {
    id: "hxtra-view-test",
    origin: "mine",
    lang: "faust",
    info: sampleInfo(),
    print: null,
    presets: [],
    modified: 0,
    source: "process = _;",
  };
  const renderNotes = (over: Partial<HxtraDialogViewProps>) => {
    const notes: string[] = [];
    const props: HxtraDialogViewProps = {
      sound,
      allowStereoFold: false,
      built: null,
      job: undefined,
      pre: { ok: true, issues: [], warnings: [] },
      hasBuilder: true,
      onClose: () => {},
      onToggleStereoFold: () => {},
      onBuild: () => {},
      onSave: () => {},
      ...over,
    };
    collectHxtraNotes(HxtraDialogView(props), notes);
    return notes;
  };

  expect(renderNotes({ hasBuilder: false, pre: { ok: false, issues: ["Too many knobs"], warnings: [] } })).toEqual([
    "Not tested on real hardware",
    "No unit builder in this page",
    "Cannot export for hxtra",
  ]);

  const baseReport = {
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
    maxNamSlots: 2 as const,
    imports: [],
    refusedImports: [],
    unknownImportIds: [],
    reportText: "COMPATIBLE\n",
  };
  const fakeMod = {} as ModuleFile;
  expect(renderNotes({ built: { module: fakeMod, report: baseReport } })).toEqual([
    "Not tested on real hardware",
    "Compatible with hxtra",
  ]);
  expect(
    renderNotes({
      built: { module: fakeMod, report: { ...baseReport, ok: false, issues: ["Refused import"] } },
    }),
  ).toEqual(["Not tested on real hardware", "Not compatible with hxtra"]);
});

test("refuses FIR accelerator, resource, and unlinked libsharc-rt imports; accepts shim stubs cleanly", async () => {
  const accId = IMPORT_TABLE.indexOf("_acc_add");
  const resId = IMPORT_TABLE.indexOf("_mod_resource");
  const bytes = await writeModule(
    {
      ...parts,
      header: { ...parts.header, nIn: 1, nOut: 1, blockSamples: 16, cycles: 2000, codeWords48: 200, stateInt: 16 },
      images: [makeImage(parts.params, [accId, resId], { nCode: 200, bss: 0 })],
    },
    null,
  );
  const mod = await readModule(bytes);

  const rep = checkHxtra(mod);
  expect(rep.ok).toBe(false);
  expect(rep.refusedImports).toEqual(["_acc_add", "_mod_resource"]);
  expect(rep.issues.some((e) => e.includes("_acc_add"))).toBe(true);

  const fsqrtId = IMPORT_TABLE.indexOf("__sharc_fsqrt");
  const memcpyId = IMPORT_TABLE.indexOf("_memcpy");
  const rtMod = await readModule(
    await writeModule(
      {
        ...parts,
        header: { ...parts.header, nIn: 1, nOut: 1, blockSamples: 16, cycles: 2000, codeWords48: 200, stateInt: 16 },
        images: [makeImage(parts.params, [fsqrtId, memcpyId], { nCode: 200, bss: 0 })],
      },
      null,
    ),
  );
  const rtRep = checkHxtra(rtMod);
  expect(rtRep.ok).toBe(false);
  expect(rtRep.refusedImports).toEqual(["__sharc_fsqrt", "_memcpy"]);
  expect(rtRep.issues.some((e) => e.includes("libsharc-rt"))).toBe(true);

  const stubIds = ["_g_tp", "_transport_phase", "_hf", "_hf01", "_sqrtf"].map((s) => IMPORT_TABLE.indexOf(s));
  const stubMod = await readModule(
    await writeModule(
      {
        ...parts,
        header: { ...parts.header, nIn: 1, nOut: 1, blockSamples: 16, cycles: 2000, codeWords48: 200, stateInt: 16 },
        images: [makeImage(parts.params, stubIds, { nCode: 200, bss: 0 })],
      },
      null,
    ),
  );
  const stubRep = checkHxtra(stubMod);
  expect(stubRep.ok).toBe(true);
  expect(stubRep.warnings).toEqual([]);
});

test("precheck refuses whole-unit, >8 knobs, and resource controls", () => {
  const p0 = parts.params[0];
  const many = sampleInfo({
    params: Array.from({ length: 9 }, (_, i) => ({ ...p0, label: `K${i + 1}` })),
  });
  expect(precheckHxtra(many).ok).toBe(false);

  const stereo = sampleInfo({ nIn: 2, nOut: 2 });
  expect(precheckHxtra(stereo).ok).toBe(false);
  expect(precheckHxtra(stereo, { allowStereoFold: true }).ok).toBe(true);

  const irCab = sampleInfo({ params: [{ ...p0, resource: "ir" }] });
  expect(precheckHxtra(irCab).ok).toBe(false);
});
