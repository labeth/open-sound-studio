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
/** Fixed 48-bit PM instructions of the hxtra host shim and minimal runtime helpers (16-sample direct). */
export const HXTRA_SHIM_INSNS = 923;
/** Fixed 48-bit PM instructions of the hxtra host shim and minimal runtime helpers (32-sample buffered). */
export const HXTRA_SHIM_INSNS_32 = 952;
/** Fixed 32-bit DM words (.data + .bss + private stack) of the hxtra host shim. */
export const HXTRA_SHIM_DM_WORDS = 404;
/** DM alignment headroom added by hxtra's Block 3 linker (even-alignment + section padding). */
export const HXTRA_DM_ALIGN_WORDS = 3;
/** Initialized 32-bit DM words of the hxtra host shim (remainder is zero-filled .bss). */
export const HXTRA_SHIM_DM_INIT_WORDS = 23;
/** Overhead bytes for Entry 2 LDR block headers and the primitive hook record. */
export const HXTRA_LDR_OVERHEAD_BYTES = 128;

interface LibmUnit {
  readonly insns: number;
  readonly data: number;
  readonly deps?: readonly string[];
}

/** Measured SHARC PM48 instructions and initialized DM32 words for lazily linked libm / fdiv archive members. */
const LIBM_UNITS: Readonly<Record<string, LibmUnit>> = {
  fdiv: { insns: 103, data: 0 },
  sqrt: { insns: 59, data: 0 },
  exp: { insns: 522, data: 84 },
  log: { insns: 494, data: 236 },
  trig: { insns: 1_551, data: 28, deps: ["fdiv"] },
  atan: { insns: 696, data: 0, deps: ["fdiv"] },
  hyp: { insns: 209, data: 0, deps: ["exp"] },
  pow: { insns: 559, data: 0, deps: ["exp", "log", "fdiv"] },
  fround: { insns: 386, data: 0 },
  fmod: { insns: 160, data: 0 },
  fexp: { insns: 96, data: 0 },
  fminmax: { insns: 65, data: 0 },
  fabs: { insns: 15, data: 0 },
};

/** Map DSPX import symbol to its lazily linked libm / fdiv unit key. */
const SYMBOL_TO_LIBM_UNIT: Readonly<Record<string, string>> = {
  __sharc_fdiv: "fdiv",
  __sharc_fdiv_special: "fdiv",
  _sqrtf: "sqrt",
  _expf: "exp",
  _exp2f: "exp",
  _exp10f: "exp",
  _expm1f: "exp",
  _logf: "log",
  _log2f: "log",
  _log10f: "log",
  _log1pf: "log",
  _sinf: "trig",
  _cosf: "trig",
  _sincosf: "trig",
  _tanf: "trig",
  _sinpif: "trig",
  _cospif: "trig",
  _atanf: "atan",
  _atan2f: "atan",
  _asinf: "atan",
  _acosf: "atan",
  _sinhf: "hyp",
  _coshf: "hyp",
  _tanhf: "hyp",
  _powf: "pow",
  _hypotf: "pow",
  _cbrtf: "pow",
  _floorf: "fround",
  _ceilf: "fround",
  _truncf: "fround",
  _roundf: "fround",
  _rintf: "fround",
  _nearbyintf: "fround",
  _lrintf: "fround",
  _lroundf: "fround",
  _modff: "fround",
  _fmodf: "fmod",
  _remainderf: "fmod",
  _frexpf: "fexp",
  _ldexpf: "fexp",
  _scalbnf: "fexp",
  _logbf: "fexp",
  _ilogbf: "fexp",
  _fminf: "fminmax",
  _fmaxf: "fminmax",
  _fdimf: "fminmax",
  _fabsf: "fabs",
  _copysignf: "fabs",
};

/** Estimate lazily linked libm / fdiv instruction and initialized DM word overhead for an import list. */
export function estimateLibmFootprint(imports: readonly string[]): { insns: number; data: number } {
  const needed = new Set<string>();
  const add = (key: string) => {
    if (needed.has(key)) return;
    needed.add(key);
    const unit = LIBM_UNITS[key];
    if (unit?.deps) {
      for (const dep of unit.deps) add(dep);
    }
  };
  for (const sym of imports) {
    const key = SYMBOL_TO_LIBM_UNIT[sym];
    if (key) add(key);
  }
  let insns = 0;
  let data = 0;
  for (const key of needed) {
    const unit = LIBM_UNITS[key];
    if (unit) {
      insns += unit.insns;
      data += unit.data;
    }
  }
  return { insns, data };
}

/** Block 3 word and Entry 2 boot-stream byte budgets by remaining neural-model slot count in hxtra. */
export const HXTRA_SLOT_BUDGETS = [
  { slots: 2, words: 2_528, e2Bytes: 8_856 },
  { slots: 1, words: 7_290, e2Bytes: 8_888 },
  { slots: 0, words: 14_239, e2Bytes: 33_640 },
] as const;

/** Engine imports supplied directly by the hxtra host shim (already included in HXTRA_SHIM_INSNS). */
const HXTRA_SHIM_ENGINE_IMPORTS: ReadonlySet<string> = new Set([
  "_mem_alloc",
  "_mem_alloc_raw",
  "_mem_alloc_hot",
  "_mem_zero",
  "_mem_region_words",
  "_g_tp",
  "_transport_phase",
  "_engine_report",
  "_hf",
  "_hf01",
  "_mod_emit_event",
  "_mod_meters",
]);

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

/** Monolithic libsharc-rt helpers not linked under hxtra's -nostdlib -lm build. */
export const HXTRA_UNSUPPORTED_RT_IMPORTS: ReadonlySet<string> = new Set([
  "__sharc_udiv",
  "__sharc_urem",
  "__sharc_sdiv",
  "__sharc_srem",
  "__sharc_fsqrt",
  "__sharc_ucmp64",
  "__sharc_scmp64",
  "__sharc_shl64",
  "__sharc_lshr64",
  "__sharc_ashr64",
  "__sharc_mul64",
  "__sharc_udiv64",
  "__sharc_urem64",
  "__sharc_sdiv64",
  "__sharc_srem64",
  "__sharc_ul2f",
  "__sharc_l2f",
  "__sharc_f2l",
  "__sharc_f2ul",
  "__sharc_uq2f",
  "__sharc_f2uq",
  "_memcpy",
  "_memmove",
  "_memset",
  "_memcmp",
]);

function isMinimalSaveRestore(sym: string): boolean {
  return (
    sym.startsWith("__sharc_save_r") ||
    sym.startsWith("__sharc_restore_r") ||
    sym.startsWith("__sharc_save_i") ||
    sym.startsWith("__sharc_restore_i")
  );
}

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
  estimatedEntry2Bytes: number;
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
  const unsupportedRtImports: string[] = [];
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
        } else if (HXTRA_UNSUPPORTED_RT_IMPORTS.has(sym)) {
          refusedImports.push(sym);
          unsupportedRtImports.push(sym);
        }
      }
    }
  }
  if (unknownImportIds.length > 0) {
    issues.push(`Unknown DSPX import IDs: ${unknownImportIds.join(", ")}.`);
  }
  const refusedEngine = refusedImports.filter((s) => HXTRA_REFUSED_IMPORTS.has(s));
  if (refusedEngine.length > 0) {
    issues.push(`Refused engine imports (unsupported on hxtra): ${refusedEngine.join(", ")}.`);
  }
  if (unsupportedRtImports.length > 0) {
    issues.push(
      `Unsupported libsharc-rt imports (not linked under hxtra -nostdlib): ${unsupportedRtImports.join(", ")}.`,
    );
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

  const libm = estimateLibmFootprint(imports);
  const shimInsns = blockSamples === 16 ? HXTRA_SHIM_INSNS : HXTRA_SHIM_INSNS_32;
  const totalPmInsns = measured.code + shimInsns + libm.insns;
  const totalDmWords = measured.data + HXTRA_SHIM_DM_WORDS + HXTRA_DM_ALIGN_WORDS + libm.data;
  const modInitDm =
    m.images.length >= 1 && m.images[0].length >= 24
      ? new DataView(m.images[0].buffer, m.images[0].byteOffset, m.images[0].byteLength).getUint32(20, true)
      : measured.data;
  const estimatedBlock3Words = 3 * Math.ceil(totalPmInsns / 2) + 3 * Math.ceil(totalDmWords / 3);
  const estimatedEntry2Bytes =
    6 * totalPmInsns + 4 * (modInitDm + HXTRA_SHIM_DM_INIT_WORDS + libm.data) + HXTRA_LDR_OVERHEAD_BYTES;
  const fit = HXTRA_SLOT_BUDGETS.find((b) => estimatedBlock3Words <= b.words && estimatedEntry2Bytes <= b.e2Bytes);
  const maxNamSlots = fit ? fit.slots : null;
  if (estimatedBlock3Words > HXTRA_SLOT_BUDGETS[2].words) {
    issues.push(
      `Estimated Block 3 footprint (~${estimatedBlock3Words} words) exceeds 0-slot room (${HXTRA_SLOT_BUDGETS[2].words} words).`,
    );
  }
  if (estimatedEntry2Bytes > HXTRA_SLOT_BUDGETS[2].e2Bytes) {
    issues.push(
      `Estimated Entry 2 payload (~${estimatedEntry2Bytes} B) exceeds 0-slot room (${HXTRA_SLOT_BUDGETS[2].e2Bytes} B).`,
    );
  }
  const unmodeled = imports.filter(
    (s) =>
      !HXTRA_SHIM_ENGINE_IMPORTS.has(s) &&
      !HXTRA_REFUSED_IMPORTS.has(s) &&
      !HXTRA_UNSUPPORTED_RT_IMPORTS.has(s) &&
      !isMinimalSaveRestore(s) &&
      !(s in SYMBOL_TO_LIBM_UNIT),
  );
  if (unmodeled.length > 0) {
    warnings.push(
      `Imports outside the built-in size estimate table (${unmodeled.join(", ")}); linked code adds Block 3 words and Entry 2 bytes.`,
    );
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
    `Image size: ${measured.code} insns, ${measured.data} data+bss w (~${estimatedBlock3Words} Block 3 w, ~${estimatedEntry2Bytes} B Entry 2 incl. shim & libm)`,
    `Estimated fit: ${maxNamSlots === null ? "does not fit" : `fits with up to ${maxNamSlots} NAM slot(s)`}`,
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
    estimatedEntry2Bytes,
    maxNamSlots,
    imports,
    refusedImports,
    unknownImportIds,
    reportText: `${lines.join("\n")}\n`,
  };
}

export interface StompFitAdvice {
  fits: boolean;
  changes: string[];
  notes: string[];
}

/** Plain-language pre-build fit check and actionable changes for the one-click HX Stomp RAM run. */
export function stompPrecheckAdvice(info: ModuleInfo): StompFitAdvice {
  const changes: string[] = [];
  const notes: string[] = [];
  if (info.size === "unit") {
    changes.push("Use a single-block sound instead of a whole-unit (two-DSP) sound; HX Stomp has one DSP.");
  }
  if (info.nIn === 2) {
    notes.push("This sound has stereo inputs; HX Stomp runs it as a mono effect (stereo input summed to mono).");
  } else if (info.nIn !== 1) {
    changes.push(`Change the sound to 1 or 2 audio inputs (it currently has ${info.nIn}).`);
  }
  if (info.nOut !== 1 && info.nOut !== 2) {
    changes.push(`Change the sound to 1 or 2 audio outputs (it currently has ${info.nOut}).`);
  }
  if (info.params.length === 0) {
    changes.push("Add at least 1 control so the HX Stomp block has a knob.");
  } else if (info.params.length > HXTRA_MAX_KNOBS) {
    const extra = info.params.length - HXTRA_MAX_KNOBS;
    changes.push(
      `Remove ${extra} control${extra === 1 ? "" : "s"} (it has ${info.params.length}; HX Stomp maps at most ${HXTRA_MAX_KNOBS}).`,
    );
  }
  if (info.params.some((p) => p.resource === "ir" || p.resource === "model")) {
    changes.push("Remove the impulse response or amp model loader; HX Stomp RAM run cannot load external resources.");
  }
  return { fits: changes.length === 0, changes, notes };
}

/** Plain-language post-compile advice saying what to change when a built .ohx does not fit HX Stomp. */
export function stompReportAdvice(rep: HxtraReport): StompFitAdvice {
  if (rep.ok) {
    return {
      fits: true,
      changes: [],
      notes: rep.nIn === 2 ? ["Stereo input is summed to mono on the HX Stomp."] : [],
    };
  }
  const changes: string[] = [];
  if (rep.nParams === 0) {
    changes.push("Add at least 1 control so the HX Stomp block has a knob.");
  } else if (rep.nParams > HXTRA_MAX_KNOBS) {
    changes.push(`Remove ${rep.nParams - HXTRA_MAX_KNOBS} control(s) to stay within 8 knobs.`);
  }
  if (rep.refusedImports.length > 0) {
    changes.push(`Remove features that require unsupported runtime helpers (${rep.refusedImports.join(", ")}).`);
  }
  if (rep.stateInt > HXTRA_DM_STATE_MAX) {
    changes.push(
      `Reduce internal state memory from ${rep.stateInt} to at most ${HXTRA_DM_STATE_MAX} words (shorten small buffers or filter banks).`,
    );
  }
  if (rep.stateExt > HXTRA_SDRAM_STATE_MAX) {
    changes.push(
      `Shorten delay lines so external memory drops from ${rep.stateExt} to at most ${HXTRA_SDRAM_STATE_MAX} words.`,
    );
  }
  if (rep.dspCost > HXTRA_MAX_DSP_COST) {
    changes.push(
      `Simplify the DSP chain so CPU usage drops from ${(rep.dspCost / 100).toFixed(1)}% to at most ${HXTRA_MAX_DSP_COST / 100}%.`,
    );
  }
  if (
    rep.estimatedBlock3Words > HXTRA_SLOT_BUDGETS[2].words ||
    rep.estimatedEntry2Bytes > HXTRA_SLOT_BUDGETS[2].e2Bytes
  ) {
    changes.push(
      "Simplify the sound or use fewer heavy math functions (sin/cos/tan/pow) so its compiled code fits in HX Stomp memory.",
    );
  }
  if (changes.length === 0) {
    changes.push(...rep.issues);
  }
  return { fits: false, changes, notes: [] };
}
