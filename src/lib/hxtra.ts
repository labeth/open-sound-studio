// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Compatibility and import-whitelist check for exporting a sound module (.ohx) to hxtra
// (16-sample mono FX target on a single ADSP-21469 SHARC DSP).
import IMPORTS_TEXT from "../../../open-sharc-sounds/crates/soundpack/abi/imports.txt?raw";
import type { ModuleInfo } from "./faustui.ts";
import { dspxImportIds, type ModuleFile, measuredOf } from "./ohx.ts";

/** Maximum parameter knobs mapped by the generic hxtra Studio block. */
export const HXTRA_MAX_KNOBS = 8;
/** Cycles available in one 16-sample audio block at 48 kHz (450 MHz SHARC). */
export const HXTRA_CYCLE_BUDGET = 150_000;
/** Conservative cycle allowance for the hxtra host shim around process(). */
export const HXTRA_SHIM_CYCLES = 1_500;
/** Maximum declared DSP cost (hundredths of a percent) leaving preset headroom. */
export const HXTRA_MAX_DSP_COST = 7_500;
/** Maximum per-instance internal DM state words for the mono FX host arena (0x38b - 0x92, even-aligned). */
export const HXTRA_DM_STATE_MAX = 760;
/** Maximum per-instance external SDRAM state words for the mono FX host arena (0x60400 - 16). */
export const HXTRA_SDRAM_STATE_MAX = 394_224;
/** Fixed 48-bit PM instructions of the hxtra host shim and minimal runtime helpers. */
export const HXTRA_SHIM_INSNS = 849;
/** Fixed 32-bit DM words (.data + .bss + private stack) of the hxtra host shim. */
export const HXTRA_SHIM_DM_WORDS = 402;

/** Block 3 word budgets by remaining neural-model slot count in hxtra. */
export const HXTRA_SLOT_BUDGETS = [
  { slots: 2, words: 2_528 },
  { slots: 1, words: 7_290 },
  { slots: 0, words: 14_239 },
] as const;

/** Engine imports that hxtra cannot supply on stock firmware. */
export const HXTRA_REFUSED_IMPORTS: ReadonlySet<string> = new Set([
  "_acc_available",
  "_acc_ch_set",
  "_acc_add",
  "_acc_ready",
  "_res_get",
  "_mod_resource",
  "_fir_f_run",
  "_mod_nam_new",
  "_mod_nam_load",
  "_mod_nam_run",
]);

/** Ordered symbol table parsed from crates/soundpack/abi/imports.txt. */
export function parseImportTable(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

export const IMPORT_TABLE: readonly string[] = parseImportTable(IMPORTS_TEXT);

export interface HxtraPrecheck {
  ok: boolean;
  issues: string[];
  warnings: string[];
}

export interface HxtraCheckOptions {
  /** Allow 2-input modules (requires stereo-to-mono fold when patching in hxtra). */
  allowStereoFold?: boolean;
}

export interface HxtraReport {
  ok: boolean;
  issues: string[];
  warnings: string[];
  blockSamples: 16 | 32;
  nIn: number;
  nOut: number;
  nParams: number;
  cycles: number;
  dspCost: number;
  stateInt: number;
  stateExt: number;
  codeWords: number;
  dataWords: number;
  estimatedBlock3Words: number;
  maxNamSlots: 2 | 1 | 0 | null;
  imports: string[];
  refusedImports: string[];
  unknownImportIds: number[];
  reportText: string;
}

/** Fast check before compiling, from the parsed UI/metadata of a sound. */
export function precheckHxtra(info: ModuleInfo, options: HxtraCheckOptions = {}): HxtraPrecheck {
  const issues: string[] = [];
  const warnings: string[] = [];
  if (info.size === "unit") {
    issues.push("Whole-unit (2-DSP) sounds are not supported on a single-DSP hxtra target.");
  }
  if (info.nIn === 1) {
    // mono input: directly supported
  } else if (info.nIn === 2) {
    if (options.allowStereoFold) {
      warnings.push("2-input module: hxtra must be built with stereo-to-mono fold enabled.");
    } else {
      issues.push("2-input module: mono FX target expects 1 input (enable stereo-to-mono fold to allow 2 inputs).");
    }
  } else {
    issues.push(`Unsupported input count (${info.nIn}): expected 1 mono input.`);
  }
  if (info.nOut !== 1 && info.nOut !== 2) {
    issues.push(`Unsupported output count (${info.nOut}): expected 1 or 2 outputs.`);
  }
  if (info.params.length === 0 || info.params.length > HXTRA_MAX_KNOBS) {
    issues.push(`Parameter count is ${info.params.length}; hxtra supports 1 to ${HXTRA_MAX_KNOBS} knobs.`);
  }
  if (info.params.some((p) => p.resource === "ir" || p.resource === "model")) {
    issues.push("Sounds that load impulse responses or amp models (res_get / mod_resource) cannot run in hxtra.");
  }
  return { ok: issues.length === 0, issues, warnings };
}

/** Full compatibility and import-whitelist check on a compiled .ohx module. */
export function checkHxtra(
  m: ModuleFile,
  options: HxtraCheckOptions = {},
  importTable: readonly string[] = IMPORT_TABLE,
): HxtraReport {
  const issues: string[] = [];
  const warnings: string[] = [];
  const h = m.header;
  const blockSamples: 16 | 32 = h.blockSamples === 16 ? 16 : 32;

  if (m.images.length !== 1) {
    issues.push(`Module has ${m.images.length} DSP images; hxtra requires a single-DSP module.`);
  }
  if (blockSamples !== 16) {
    warnings.push("Built for 32-sample blocks; hxtra will buffer 2x16 samples (+0.33 ms latency, higher peak load).");
  }
  if (h.nIn === 1) {
    // mono input: directly supported
  } else if (h.nIn === 2) {
    if (options.allowStereoFold) {
      warnings.push("2-input module: build hxtra with HX_STUDIO_FOLD_STEREO=1 / --allow-stereo-fold.");
    } else {
      issues.push("2-input module: hxtra expects 1 input unless stereo-to-mono fold is enabled.");
    }
  } else {
    issues.push(`Unsupported input count (${h.nIn}): expected 1 mono input.`);
  }
  if (h.nOut !== 1 && h.nOut !== 2) {
    issues.push(`Unsupported output count (${h.nOut}): expected 1 or 2 outputs.`);
  }
  if (m.params.length === 0 || m.params.length > HXTRA_MAX_KNOBS) {
    issues.push(`Parameter count is ${m.params.length}; hxtra supports 1 to ${HXTRA_MAX_KNOBS} knobs.`);
  }

  const imports: string[] = [];
  const refusedImports: string[] = [];
  const unknownImportIds: number[] = [];
  if (m.images.length >= 1) {
    const ids = dspxImportIds(m.images[0]);
    for (const id of ids) {
      const sym = importTable[id];
      if (!sym) {
        unknownImportIds.push(id);
      } else {
        imports.push(sym);
        if (HXTRA_REFUSED_IMPORTS.has(sym)) {
          refusedImports.push(sym);
        }
      }
    }
  }
  if (unknownImportIds.length > 0) {
    issues.push(`Unknown DSPX import IDs: ${unknownImportIds.join(", ")}.`);
  }
  if (refusedImports.length > 0) {
    issues.push(`Refused engine imports (unsupported on hxtra): ${refusedImports.join(", ")}.`);
  }

  const measured = measuredOf(m);
  if (h.stateInt > HXTRA_DM_STATE_MAX) {
    issues.push(`Internal state (${h.stateInt} words) exceeds mono FX DM headroom (${HXTRA_DM_STATE_MAX} words).`);
  }
  if (h.stateExt > HXTRA_SDRAM_STATE_MAX) {
    issues.push(`External state (${h.stateExt} words) exceeds SDRAM headroom (${HXTRA_SDRAM_STATE_MAX} words).`);
  }

  const effCycles = measured.cycles + HXTRA_SHIM_CYCLES;
  const dspCost = Math.max(100, Math.ceil((effCycles / HXTRA_CYCLE_BUDGET) * 10_000) + 100);
  if (dspCost > HXTRA_MAX_DSP_COST) {
    issues.push(
      `Estimated DSP cost (${(dspCost / 100).toFixed(2)}%) exceeds preset headroom (${HXTRA_MAX_DSP_COST / 100}%).`,
    );
  }

  const totalPmInsns = measured.code + HXTRA_SHIM_INSNS;
  const totalDmWords = measured.data + HXTRA_SHIM_DM_WORDS;
  const estimatedBlock3Words = 3 * Math.ceil(totalPmInsns / 2) + 3 * Math.ceil(totalDmWords / 3);
  const fit = HXTRA_SLOT_BUDGETS.find((b) => estimatedBlock3Words <= b.words);
  const maxNamSlots = fit ? fit.slots : null;
  if (maxNamSlots === null) {
    issues.push(
      `Estimated Block 3 footprint (~${estimatedBlock3Words} words) exceeds 0-slot room (${HXTRA_SLOT_BUDGETS[2].words} words).`,
    );
  }
  const hasLibm = imports.some(
    (s) => s.startsWith("_") && !s.startsWith("__sharc_") && !s.startsWith("_mem_") && !s.startsWith("_mod_"),
  );
  if (hasLibm) {
    warnings.push("Imports math library routines; linked libm code adds extra Block 3 words at patch time.");
  }

  const ok = issues.length === 0;
  const title = m.meta.name || m.ui.name || "Studio sound";
  const pct = (dspCost / 100).toFixed(2);
  const lines = [
    `hxtra export check report: ${title}`,
    `Result: ${ok ? "COMPATIBLE" : "INCOMPATIBLE"}`,
    "WARNING: Untested on real hardware. Tested in simulation only. Start at low output level.",
    "",
    `Module ID: ${m.meta.module || "(none)"}`,
    `Version: ${m.meta.version || "(none)"}`,
    `Item ID: ${m.id}`,
    `Block size: ${blockSamples} samples`,
    `I/O: ${h.nIn} in -> ${h.nOut} out`,
    `Knobs: ${m.params.length} / ${HXTRA_MAX_KNOBS}`,
    `Measured cycles: ${measured.cycles} cycles/${blockSamples}-sample block (est. DSP cost ${pct}%)`,
    `State memory: ${h.stateInt} DM words, ${h.stateExt} SDRAM words`,
    `Image size: ${measured.code} insns, ${measured.data} data+bss w (~${estimatedBlock3Words} Block 3 w + libm)`,
    `Estimated Block 3 fit: ${maxNamSlots === null ? "does not fit" : `fits with up to ${maxNamSlots} NAM slot(s)`}`,
    `Imports (${imports.length}): ${imports.length ? imports.join(", ") : "(none)"}`,
  ];
  if (warnings.length > 0) {
    lines.push("", "Warnings:");
    for (const w of warnings) lines.push(`  - ${w}`);
  }
  if (issues.length > 0) {
    lines.push("", "Issues (must be resolved before patching):");
    for (const e of issues) lines.push(`  - ${e}`);
  }

  return {
    ok,
    issues,
    warnings,
    blockSamples,
    nIn: h.nIn,
    nOut: h.nOut,
    nParams: m.params.length,
    cycles: measured.cycles,
    dspCost,
    stateInt: h.stateInt,
    stateExt: h.stateExt,
    codeWords: measured.code,
    dataWords: measured.data,
    estimatedBlock3Words,
    maxNamSlots,
    imports,
    refusedImports,
    unknownImportIds,
    reportText: `${lines.join("\n")}\n`,
  };
}
