// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! Coordinator for patching HX Stomp 3.80.0 L6IA Entries 0, 2, 3, and 4 for one Sound Studio (`.ohx`) mono FX block.

use super::entry0::{add_model_entry0, fx_source_check, E0AddReq};
use super::entry2::{expand_sharc_blob0_buffer, inject_sharc_ldr_blocks, scan_e2_hooked};
use super::entry3::{add_model_entry3, find_model_by_crc32, parse_entry3_full, E3AddReq};
use super::entry4::{add_model_entry4, pmap_slots_without_param, stock_prims_in_use, E4AddReq};
use super::link::{build_ldr_blocks, LinkedStudio, OhxInfo, StudioSpec, PRIM_ADDR, PRIM_ID};
use super::params::studio_params;

pub const MODEL_NAME: &str = "HD2_StudioEffectMono";
pub const DEFAULT_PRESET_ID: u32 = 380;
pub const DEFAULT_FOLDER: &str = "Studio";
/// CRC-32 of the stock Entry 3 mono volume/pan host model name (matched by hash; no vendor model names stored).
const HOST_MODEL_CRC32: u32 = 0xeaa1_7dde;

pub const E0_MAX: usize = 0x8000 * 512; // 16 MiB
pub const E2_MAX: usize = 0x8_0000; // 512 KiB
pub const E3_SAFE_MAX: usize = 0xf_10f0;
pub const E3_MAX: usize = 0x800 * 512 - 512;
pub const E4_MAX: usize = (0x11005 - 0x940d) * 512;

const FX_MODEL_META_DROP: &[&str] = &[
    "displayParamCount",
    "presetParamCount",
    "followEnable",
    "gainReductionMeterCount",
    "mix",
    "mixDefault",
    "legacy",
    "type",
    "deprecated",
];

const FX_CATEGORIES: &[(u32, &str, u32)] = &[
    (2, "distortion", 0xc373_8187),
    (3, "dynamics", 0xc599_63c0),
    (4, "eq", 0xb90d_2060),
    (5, "modulation", 0xc42a_363e),
    (6, "delay", 0x5ca4_0584),
    (7, "reverb", 0x8492_f7bc),
    (8, "pitch", 0x553d_53e1),
    (9, "filter", 0x7d59_4a5d),
    (10, "wah", 0x58d2_8fe8),
    (16, "volume", 0x4aee_7fa6),
];

pub fn fx_category_name(cat: u32) -> Option<&'static str> {
    FX_CATEGORIES
        .iter()
        .find(|&&(c, _, _)| c == cat)
        .map(|&(_, n, _)| n)
}

/// CRC-32 of the stock Entry 3 template model name for each HX Stomp FX category (matched by hash).
fn fx_clone_crc32(cat: u32) -> Option<u32> {
    FX_CATEGORIES
        .iter()
        .find(|&&(c, _, _)| c == cat)
        .map(|&(_, _, h)| h)
}

pub fn ascii_clean(text: &str, limit: usize) -> String {
    let cleaned: String = text
        .chars()
        .map(|ch| {
            let cp = ch as u32;
            if (0x20..=0x7e).contains(&cp) {
                ch
            } else {
                ' '
            }
        })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(limit).collect()
}

pub fn align_up(n: usize, a: usize) -> usize {
    (n + a - 1) & !(a - 1)
}

pub fn u32_vec_from_le(bytes: &[u8]) -> Vec<u32> {
    bytes
        .chunks_exact(4)
        .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}

pub fn le_bytes_from_u32(words: &[u32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(words.len() * 4);
    for &w in words {
        out.extend_from_slice(&w.to_le_bytes());
    }
    out
}

pub fn latin1_encode(s: &str) -> Vec<u8> {
    s.chars().map(|c| (c as u32 & 0xff) as u8).collect()
}

pub fn latin1_decode(b: &[u8]) -> String {
    b.iter().map(|&x| x as char).collect()
}

pub struct StockEntries<'a> {
    pub e0: &'a [u8],
    pub e2_raw: &'a [u8],
    pub e3: &'a [u8],
    pub e4: &'a [u8],
}

pub struct LinkedBundle<'a> {
    pub info: &'a OhxInfo,
    pub spec: &'a StudioSpec,
    pub linked: &'a LinkedStudio,
    pub pm_base: u32,
    pub dm_aligned: u32,
}

pub struct PatchedEntries {
    pub e0: Vec<u8>,
    /// Little-endian (swapped) Entry 2 payload, matching L6IA `rebuild_archive` convention.
    pub e2_swapped: Vec<u8>,
    pub e3: Vec<u8>,
    pub e4: Vec<u8>,
    pub preset_id: u32,
    pub category: &'static str,
    pub display_name: String,
    pub dsp_cost: u32,
    pub pm_base: u32,
    pub dm_base: u32,
    pub entry_pc: u32,
    pub e2_bytes: usize,
    pub e3_bytes: usize,
}

fn patch_e2_for_studio(
    stock_e2_raw: &[u8],
    linked: &LinkedStudio,
    pm_base: u32,
) -> Result<(Vec<u8>, usize), String> {
    if scan_e2_hooked(stock_e2_raw).contains(&PRIM_ADDR) {
        return Err(format!(
            "Primitive {PRIM_ID:#06x} is already hooked in Entry 2."
        ));
    }
    let e2_exp = expand_sharc_blob0_buffer(stock_e2_raw)?;
    let ldr_words = build_ldr_blocks(linked, pm_base)?;
    let e2_patched_raw = inject_sharc_ldr_blocks(&e2_exp, &ldr_words)?;
    let e2_bytes = e2_patched_raw.len();
    Ok((super::hxf::swap32(&e2_patched_raw), e2_bytes))
}

fn patch_e3_e4_for_studio(
    stock: &StockEntries<'_>,
    bundle: &LinkedBundle<'_>,
    models: (&super::entry3::E3Model, &super::entry3::E3Model),
) -> Result<(Vec<u8>, Vec<u8>, u32, u32), String> {
    let (src, hm) = models;
    let params = studio_params(bundle.info);
    let (new_e4, blob, _) = add_model_entry4(
        stock.e4,
        &E4AddReq {
            src_blob_index: hm.blob_index as usize,
            params: &params,
            prim_id: PRIM_ID,
            dm_words: bundle.spec.dm_words,
            pm_words: bundle.spec.pm_words,
            sdram_words: bundle.spec.sdram_words,
        },
    )?;
    let (new_e3, model_id) = add_model_entry3(
        stock.e3,
        &E3AddReq {
            src,
            new_name: MODEL_NAME,
            display_name: &bundle.spec.display_name,
            blob_index: blob,
            params: &params,
            drop_meta: FX_MODEL_META_DROP,
        },
    )?;
    let chk = parse_entry3_full(&new_e3)?;
    let m = &chk.models[model_id as usize];
    let orphans = pmap_slots_without_param(&new_e4, blob as usize, &m.params);
    if !orphans.is_empty() {
        return Err(format!("Orphaned parameter map slots: {orphans:?}."));
    }
    Ok((new_e3, new_e4, m.words[2], params.len() as u32))
}

/// Patch stock Entries `{0, 2 (raw, non-swapped!), 3, 4}` for the validated `.ohx` and linked SHARC image.
pub fn patch_studio_entries(
    stock: &StockEntries<'_>,
    bundle: &LinkedBundle<'_>,
) -> Result<PatchedEntries, String> {
    let e3_info = parse_entry3_full(stock.e3)?;
    if e3_info.models.iter().any(|m| m.name == MODEL_NAME) {
        return Err(format!("{MODEL_NAME} is already in this image."));
    }
    if stock_prims_in_use(stock.e4).contains(&PRIM_ID) {
        return Err(format!("Primitive {PRIM_ID:#06x} is already in use."));
    }
    let cat = bundle.spec.hx_cat;
    let clone_crc = fx_clone_crc32(cat).ok_or_else(|| format!("Unsupported FX category {cat}."))?;
    let src = find_model_by_crc32(&e3_info, clone_crc, "category")?;
    let hm = find_model_by_crc32(&e3_info, HOST_MODEL_CRC32, "host")?;
    fx_source_check(stock.e0, src, cat)?;

    let (new_e3, new_e4, new_name_idx, n_params) =
        patch_e3_e4_for_studio(stock, bundle, (src, hm))?;
    let new_e0 = add_model_entry0(
        stock.e0,
        &E0AddReq {
            src_name_idx: src.words[2],
            new_name_idx,
            display_name: &bundle.spec.display_name,
            short_name: &bundle.spec.short_name,
            preset_id: DEFAULT_PRESET_ID,
            dsp_cost: bundle.spec.dsp_cost,
            n_params,
            folder: (cat, DEFAULT_FOLDER),
        },
    )?;
    let (e2_swapped, e2_bytes) = patch_e2_for_studio(stock.e2_raw, bundle.linked, bundle.pm_base)?;

    Ok(PatchedEntries {
        e0: new_e0,
        e2_swapped,
        e3_bytes: new_e3.len(),
        e3: new_e3,
        e4: new_e4,
        preset_id: DEFAULT_PRESET_ID,
        category: fx_category_name(cat).unwrap_or("modulation"),
        display_name: bundle.spec.display_name.clone(),
        dsp_cost: bundle.spec.dsp_cost,
        pm_base: bundle.pm_base,
        dm_base: bundle.dm_aligned,
        entry_pc: bundle.linked.entry,
        e2_bytes,
    })
}
