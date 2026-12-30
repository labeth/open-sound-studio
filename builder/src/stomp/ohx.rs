// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from proto/hxtra/tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! OHSX (`.ohx`) & DSPX binary parser and HX Stomp compatibility validator.

use super::hxf::{crc32, le32};
use super::patch::ascii_clean;
use std::collections::HashMap;
use std::sync::OnceLock;

const STUDIO_STATE_OFF: u32 = 0x92;
const MAX_KNOBS: usize = 8;
const MONO_FX_DM_BUDGET: u32 = 0x38b;
const MONO_FX_SDRAM_BUDGET: u32 = 0x60400;

const OHSX_HDR_SIZE: usize = 32;
const OHSX_DIR_SIZE: usize = 16;
const DSPX_MAGIC: u32 = 0x4F48_5831;

const IMPORTS_TXT: &str =
    include_str!("../../../../open-sharc-sounds/crates/soundpack/abi/imports.txt");

fn import_names() -> &'static Vec<&'static str> {
    static NAMES: OnceLock<Vec<&'static str>> = OnceLock::new();
    NAMES.get_or_init(|| {
        IMPORTS_TXT
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .collect()
    })
}

const REFUSED_IMPORTS: &[&str] = &[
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
];

const UNSUPPORTED_RT_IMPORTS: &[&str] = &[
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
];

const OHX_CLASSES: &[&str] = &[
    "drive",
    "amp",
    "cab",
    "dynamics",
    "eq",
    "modulation",
    "delay",
    "reverb",
    "pitch",
    "synth",
    "keys",
    "drums",
    "utility",
    "midi",
];

const CLASS_HX_CATS: &[(&str, u32)] = &[
    ("drive", 2),
    ("amp", 2),
    ("cab", 4),
    ("eq", 4),
    ("dynamics", 3),
    ("delay", 6),
    ("reverb", 7),
    ("pitch", 8),
    ("utility", 16),
];

fn class_to_hx_cat(cls: &str) -> u32 {
    CLASS_HX_CATS
        .iter()
        .find(|&&(k, _)| k == cls)
        .map_or(5, |&(_, v)| v)
}

#[derive(Clone, Debug)]
pub struct Mxhd {
    pub abi: u32,
    pub n_in: u32,
    pub n_out: u32,
    pub class_id: u32,
    pub state_int: u32,
    pub state_ext: u32,
    pub cycles: u32,
    pub res0: u32,
}

#[derive(Clone, Debug)]
pub struct OhxParam {
    pub min: f32,
    pub max: f32,
    pub default: f32,
    pub flags: u32,
}

#[derive(Clone, Debug)]
pub struct DspxReloc {
    pub ty: u8,
    pub target: u8,
    pub in_code: bool,
    pub imp_idx: usize,
    pub offset: usize,
}

#[derive(Clone, Debug)]
pub struct Dspx {
    pub abi: u32,
    pub n_code: u32,
    pub n_data: u32,
    pub bss: u32,
    pub class_off: u32,
    pub state_ext: u32,
    pub code: Vec<u64>,
    pub data: Vec<u32>,
    pub relocs: Vec<DspxReloc>,
    pub imports: Vec<(u32, String)>,
}

#[derive(Clone, Debug)]
pub struct OhxInfo {
    pub mxhd: Mxhd,
    pub params: Vec<OhxParam>,
    pub ui: serde_json::Value,
    pub meta: HashMap<String, String>,
    pub dspx: Dspx,
}

#[derive(Clone, Debug)]
pub struct StudioSpec {
    pub block_size: u32,
    pub dm_words: u32,
    pub pm_words: u32,
    pub sdram_words: u32,
    pub dsp_cost: u32,
    pub hx_cat: u32,
    pub display_name: String,
    pub short_name: String,
}

fn verify_ohx_header(raw: &[u8]) -> Result<usize, String> {
    if raw.len() < OHSX_HDR_SIZE {
        return Err("OHX file is too short.".into());
    }
    if &raw[..4] != b"OHSX" {
        return Err("Bad OHSX magic in sound module.".into());
    }
    let count = le32(raw, 8) as usize;
    let total = le32(raw, 12) as usize;
    let hcrc = le32(raw, 28);
    let dir_end = OHSX_HDR_SIZE + count * OHSX_DIR_SIZE;
    if total > raw.len() || total < dir_end {
        return Err("Invalid OHSX total size.".into());
    }
    let mut hbuf = Vec::with_capacity(0x1c + count * OHSX_DIR_SIZE);
    hbuf.extend_from_slice(&raw[..0x1c]);
    hbuf.extend_from_slice(&raw[OHSX_HDR_SIZE..dir_end]);
    let calc_hcrc = crc32(&hbuf);
    if calc_hcrc != hcrc {
        return Err(format!(
            "OHSX header CRC mismatch ({calc_hcrc:#x} != {hcrc:#x})."
        ));
    }
    Ok(count)
}

type OhxChunks<'a> = (HashMap<String, &'a [u8]>, Vec<&'a [u8]>);

fn read_ohx_chunks(raw: &[u8], count: usize) -> Result<OhxChunks<'_>, String> {
    let mut chunks: HashMap<String, &[u8]> = HashMap::new();
    let mut dspx_raws: Vec<&[u8]> = Vec::new();
    for i in 0..count {
        let o = OHSX_HDR_SIZE + i * OHSX_DIR_SIZE;
        let tag = String::from_utf8_lossy(&raw[o..o + 4]).into_owned();
        let off = le32(raw, o + 4) as usize;
        let sz = le32(raw, o + 8) as usize;
        if off + sz > raw.len() {
            return Err(format!("Truncated chunk {tag} in OHX."));
        }
        let cdata = &raw[off..off + sz];
        if crc32(cdata) != le32(raw, o + 12) {
            return Err(format!("Chunk {tag} CRC mismatch in OHX."));
        }
        if tag == "DSPX" {
            dspx_raws.push(cdata);
        } else {
            chunks.insert(tag, cdata);
        }
    }
    Ok((chunks, dspx_raws))
}

fn parse_mxhd(mxhd_b: &[u8]) -> Result<Mxhd, String> {
    if mxhd_b.len() != 64 {
        return Err("Invalid MXHD chunk size.".into());
    }
    Ok(Mxhd {
        abi: le32(mxhd_b, 0),
        n_in: le32(mxhd_b, 4),
        n_out: le32(mxhd_b, 8),
        class_id: le32(mxhd_b, 16),
        state_int: le32(mxhd_b, 24),
        state_ext: le32(mxhd_b, 28),
        cycles: le32(mxhd_b, 32),
        res0: le32(mxhd_b, 56),
    })
}

fn parse_params(parm_b: &[u8]) -> Result<Vec<OhxParam>, String> {
    if !parm_b.len().is_multiple_of(20) {
        return Err("Invalid PARM chunk size.".into());
    }
    let mut params = Vec::with_capacity(parm_b.len() / 20);
    for i in (0..parm_b.len()).step_by(20) {
        params.push(OhxParam {
            min: f32::from_bits(le32(parm_b, i)),
            max: f32::from_bits(le32(parm_b, i + 4)),
            default: f32::from_bits(le32(parm_b, i + 8)),
            flags: le32(parm_b, i + 16),
        });
    }
    Ok(params)
}

fn parse_meta(mb: &[u8]) -> HashMap<String, String> {
    let mut meta = HashMap::new();
    if mb.len() < 4 {
        return meta;
    }
    let cnt = le32(mb, 0) as usize;
    let mut pos = 4usize;
    for _ in 0..cnt {
        if pos + 4 > mb.len() {
            break;
        }
        let klen = le32(mb, pos) as usize;
        pos += 4;
        let k = String::from_utf8_lossy(&mb[pos..pos + klen]).into_owned();
        pos += klen + ((4 - (klen & 3)) & 3);
        let vlen = le32(mb, pos) as usize;
        pos += 4;
        let v = String::from_utf8_lossy(&mb[pos..pos + vlen]).into_owned();
        pos += vlen + ((4 - (vlen & 3)) & 3);
        meta.insert(k, v);
    }
    meta
}

pub fn parse_ohx(raw: &[u8]) -> Result<OhxInfo, String> {
    let count = verify_ohx_header(raw)?;
    let (chunks, dspx_raws) = read_ohx_chunks(raw, count)?;
    for req in ["MXHD", "PARM", "UIJS"] {
        if !chunks.contains_key(req) {
            return Err(format!("OHX missing required chunk {req}."));
        }
    }
    if dspx_raws.len() != 1 {
        return Err(format!(
            "Sound has {} DSP images; HX Stomp supports single-DSP sounds only.",
            dspx_raws.len()
        ));
    }
    let mxhd = parse_mxhd(chunks["MXHD"])?;
    let params = parse_params(chunks["PARM"])?;
    let ui: serde_json::Value =
        serde_json::from_slice(chunks["UIJS"]).map_err(|e| format!("Invalid UIJS JSON: {e}"))?;
    let meta = chunks
        .get("META")
        .map_or_else(HashMap::new, |mb| parse_meta(mb));
    let dspx = parse_dspx(dspx_raws[0])?;
    Ok(OhxInfo {
        mxhd,
        params,
        ui,
        meta,
        dspx,
    })
}

fn decode_dspx_code(words: &[u32], n_code: usize) -> (Vec<u64>, usize) {
    let code_w = (n_code * 3).div_ceil(2);
    let mut shorts = Vec::with_capacity(code_w * 2);
    for &w in &words[..code_w] {
        shorts.push(u64::from(w & 0xffff));
        shorts.push(u64::from((w >> 16) & 0xffff));
    }
    let mut code = Vec::with_capacity(n_code);
    for i in 0..n_code {
        code.push(shorts[3 * i] | (shorts[3 * i + 1] << 16) | (shorts[3 * i + 2] << 32));
    }
    (code, code_w)
}

fn decode_dspx_relocs(slice: &[u32], n_relocs: usize) -> Vec<DspxReloc> {
    let mut relocs = Vec::with_capacity(n_relocs);
    for i in 0..n_relocs {
        let what = slice[2 * i];
        relocs.push(DspxReloc {
            ty: ((what >> 24) & 0xff) as u8,
            target: ((what >> 20) & 0xf) as u8,
            in_code: ((what >> 16) & 0xf) == 0,
            imp_idx: (what & 0xffff) as usize,
            offset: slice[2 * i + 1] as usize,
        });
    }
    relocs
}

fn decode_dspx_imports(slice: &[u32]) -> Result<Vec<(u32, String)>, String> {
    let names = import_names();
    let mut imports = Vec::with_capacity(slice.len());
    for &imp_id in slice {
        let sym = names
            .get(imp_id as usize)
            .ok_or_else(|| format!("Unknown DSPX import ID {imp_id}."))?;
        imports.push((imp_id, (*sym).to_string()));
    }
    Ok(imports)
}

fn parse_dspx(data: &[u8]) -> Result<Dspx, String> {
    if data.len() < 64 {
        return Err("DSPX truncated.".into());
    }
    if le32(data, 0) != DSPX_MAGIC || (le32(data, 8) as usize) * 4 != data.len() {
        return Err("Invalid DSPX header or size.".into());
    }
    let body = &data[64..];
    if crc32(body) != le32(data, 12) {
        return Err("DSPX CRC mismatch.".into());
    }
    let n_code = le32(data, 16);
    let n_data = le32(data, 20);
    let n_relocs = le32(data, 28) as usize;
    let n_imports = le32(data, 32) as usize;

    let words: Vec<u32> = body
        .chunks_exact(4)
        .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect();
    let (code, code_w) = decode_dspx_code(&words, n_code as usize);
    let d_end = code_w + n_data as usize;
    let dwords = words[code_w..d_end].to_vec();
    let r_end = d_end + 2 * n_relocs;
    let relocs = decode_dspx_relocs(&words[d_end..r_end], n_relocs);
    let i_end = r_end + n_imports;
    let imports = decode_dspx_imports(&words[r_end..i_end])?;
    if i_end != words.len() {
        return Err("Trailing words in DSPX.".into());
    }
    Ok(Dspx {
        abi: le32(data, 4),
        n_code,
        n_data,
        bss: le32(data, 24),
        class_off: le32(data, 36),
        state_ext: le32(data, 44),
        code,
        data: dwords,
        relocs,
        imports,
    })
}

fn check_input_count(n_in: u32, allow_stereo_fold: bool) -> Result<(), String> {
    if n_in == 1 || (allow_stereo_fold && n_in == 2) {
        return Ok(());
    }
    if allow_stereo_fold {
        return Err(format!("Unsupported input count {n_in} (expected 1 or 2)."));
    }
    Err(format!(
        "Sound has {n_in} inputs; mono FX target expects 1 unless stereo fold is enabled."
    ))
}

fn check_output_and_knobs(n_out: u32, n_params: usize) -> Result<(), String> {
    if n_out != 1 && n_out != 2 {
        return Err(format!(
            "Unsupported output count {n_out} (expected 1 or 2)."
        ));
    }
    if n_params == 0 || n_params > MAX_KNOBS {
        return Err(format!(
            "Sound has {n_params} parameters; HX Stomp supports 1 to {MAX_KNOBS} knobs."
        ));
    }
    Ok(())
}

fn check_ohx_io(m: &Mxhd, n_params: usize, allow_stereo_fold: bool) -> Result<u32, String> {
    let block_size = if m.res0 == 0 { 32 } else { m.res0 };
    if block_size != 16 && block_size != 32 {
        return Err(format!("Unsupported block size {block_size}."));
    }
    check_input_count(m.n_in, allow_stereo_fold)?;
    check_output_and_knobs(m.n_out, n_params)?;
    Ok(block_size)
}

fn check_ohx_imports(d: &Dspx) -> Result<(), String> {
    let refused: Vec<&str> = d
        .imports
        .iter()
        .map(|(_, s)| s.as_str())
        .filter(|s| REFUSED_IMPORTS.contains(s))
        .collect();
    if !refused.is_empty() {
        return Err(format!(
            "Sound uses unsupported engine features: {}.",
            refused.join(", ")
        ));
    }
    let bad_rt: Vec<&str> = d
        .imports
        .iter()
        .map(|(_, s)| s.as_str())
        .filter(|s| UNSUPPORTED_RT_IMPORTS.contains(s))
        .collect();
    if !bad_rt.is_empty() {
        return Err(format!(
            "Sound uses unsupported runtime helpers: {}.",
            bad_rt.join(", ")
        ));
    }
    Ok(())
}

fn check_ohx_budgets(m: &Mxhd) -> Result<(u32, u32, u32), String> {
    let dm_words = 0x91u32.max((STUDIO_STATE_OFF + m.state_int + 1) & !1);
    if dm_words > MONO_FX_DM_BUDGET {
        return Err(format!(
            "Internal state ({} words) exceeds mono FX DM limit (760 words).",
            m.state_int
        ));
    }
    let sdram_words = if m.state_ext > 0 {
        (m.state_ext + 16 + 0x3ff) & !0x3ff
    } else {
        0
    };
    if sdram_words > MONO_FX_SDRAM_BUDGET {
        return Err(format!(
            "External state ({} words) exceeds SDRAM limit (394,224 words).",
            m.state_ext
        ));
    }
    let eff_cycles = f64::from(m.cycles) + 1500.0;
    let dsp_cost = 100u32.max((eff_cycles / 150_000.0 * 10_000.0).ceil() as u32 + 100);
    if dsp_cost > 7500 {
        return Err(format!(
            "DSP load ({:.2}%) exceeds preset headroom (75.00%).",
            f64::from(dsp_cost) / 100.0
        ));
    }
    Ok((dm_words, sdram_words, dsp_cost))
}

fn resolve_display_names(info: &OhxInfo) -> (String, String) {
    let raw_name = info
        .meta
        .get("name")
        .map(String::as_str)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            info.ui
                .get("name")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or("Studio FX");
    let clean = ascii_clean(raw_name, 25);
    let display_name = if clean.is_empty() {
        "Studio FX".into()
    } else {
        clean
    };
    let short_name = ascii_clean(&display_name, 16);
    (display_name, short_name)
}

pub fn validate_ohx(info: &OhxInfo, allow_stereo_fold: bool) -> Result<StudioSpec, String> {
    let m = &info.mxhd;
    let d = &info.dspx;
    if m.abi != 1 || d.abi != 1 {
        return Err(format!("Unsupported ABI (MXHD={}, DSPX={}).", m.abi, d.abi));
    }
    let block_size = check_ohx_io(m, info.params.len(), allow_stereo_fold)?;
    check_ohx_imports(d)?;
    let (dm_words, sdram_words, dsp_cost) = check_ohx_budgets(m)?;
    let cls_name = OHX_CLASSES
        .get(m.class_id.wrapping_sub(1) as usize)
        .copied()
        .unwrap_or("modulation");
    let (display_name, short_name) = resolve_display_names(info);
    Ok(StudioSpec {
        block_size,
        dm_words,
        pm_words: 0x0d,
        sdram_words,
        dsp_cost,
        hx_cat: class_to_hx_cat(cls_name),
        display_name,
        short_name,
    })
}
