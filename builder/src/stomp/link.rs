// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from proto/hxtra/tools/patch_studio.py and hxtra tools/block3.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! OHSX (`.ohx`) parser, compatibility validator, 2-pass Block 3 SHARC linker (in-memory via
//! `sharc-cc`, `sharc-as`, `sharc-ld`, `libm`, and `sharc-binutils::loopcheck`), and Entry 2
//! ADSP-21469 LDR block generator.

use super::hxf::{crc32, le32};
use super::patch::ascii_clean;
use sharc_cc::driver::{assemble, libm_objects, parse_args, to_asm, Opts};
use sharc_obj::{Object, SymSection};
use std::collections::HashMap;
use std::sync::OnceLock;

pub const PRIM_ID: u32 = 0x012e;
pub const PRIM_ADDR: u32 = 0x200058;

const STUDIO_STATE_OFF: u32 = 0x92;
const MAX_KNOBS: usize = 8;
const MONO_FX_DM_BUDGET: u32 = 0x38b;
const MONO_FX_SDRAM_BUDGET: u32 = 0x60400;

// Block 3 0-NAM-slot constants (hxtra tools/block3.py + tools/sharc/nam_multi.py)
const NW3: u32 = 0xE0000;
const B3_LO: u32 = 0xE4850;
const COLD_END: u32 = 0xE8000 - 16;
const E2_ROOM_0_SLOTS: usize = 33_640;

const OHSX_HDR_SIZE: usize = 32;
const OHSX_DIR_SIZE: usize = 16;
const DSPX_MAGIC: u32 = 0x4F48_5831;

const STUDIO_HOST_S: &str = include_str!("assets/studio_host.s");
const STUDIO_RT_C: &str = include_str!("assets/studio_rt.c");
const SHARC_RT_MIN_S: &str = include_str!("assets/sharc_rt_min.s");
const SHARC_FDIV_C: &str = include_str!("assets/sharc_fdiv.c");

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

fn class_to_hx_cat(cls: &str) -> u32 {
    match cls {
        "drive" | "amp" => 2,
        "cab" | "eq" => 4,
        "dynamics" => 3,
        "delay" => 6,
        "reverb" => 7,
        "pitch" => 8,
        "utility" => 16,
        _ => 5, // modulation
    }
}

pub fn nw(pm: u32) -> u32 {
    NW3 + (pm - NW3) * 3 / 2
}

pub fn pm_at(n: u32) -> u32 {
    let pm = NW3 + (n - NW3) * 2 / 3;
    pm - (pm & 1)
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

pub fn parse_ohx(raw: &[u8]) -> Result<OhxInfo, String> {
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

    let mut chunks: HashMap<String, &[u8]> = HashMap::new();
    let mut dspx_raws: Vec<&[u8]> = Vec::new();
    for i in 0..count {
        let o = OHSX_HDR_SIZE + i * OHSX_DIR_SIZE;
        let tag = String::from_utf8_lossy(&raw[o..o + 4]).into_owned();
        let off = le32(raw, o + 4) as usize;
        let sz = le32(raw, o + 8) as usize;
        let ccrc = le32(raw, o + 12);
        if off + sz > raw.len() {
            return Err(format!("Truncated chunk {tag} in OHX."));
        }
        let cdata = &raw[off..off + sz];
        if crc32(cdata) != ccrc {
            return Err(format!("Chunk {tag} CRC mismatch in OHX."));
        }
        if tag == "DSPX" {
            dspx_raws.push(cdata);
        } else {
            chunks.insert(tag, cdata);
        }
    }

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

    let mxhd_b = chunks["MXHD"];
    if mxhd_b.len() != 64 {
        return Err("Invalid MXHD chunk size.".into());
    }
    let mxhd = Mxhd {
        abi: le32(mxhd_b, 0),
        n_in: le32(mxhd_b, 4),
        n_out: le32(mxhd_b, 8),
        class_id: le32(mxhd_b, 16),
        state_int: le32(mxhd_b, 24),
        state_ext: le32(mxhd_b, 28),
        cycles: le32(mxhd_b, 32),
        res0: le32(mxhd_b, 56),
    };

    let parm_b = chunks["PARM"];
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

    let ui: serde_json::Value =
        serde_json::from_slice(chunks["UIJS"]).map_err(|e| format!("Invalid UIJS JSON: {e}"))?;

    let mut meta = HashMap::new();
    if let Some(mb) = chunks.get("META") {
        if mb.len() >= 4 {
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
        }
    }

    let dspx = parse_dspx(dspx_raws[0])?;
    Ok(OhxInfo {
        mxhd,
        params,
        ui,
        meta,
        dspx,
    })
}

fn parse_dspx(data: &[u8]) -> Result<Dspx, String> {
    if data.len() < 64 {
        return Err("DSPX truncated.".into());
    }
    let magic = le32(data, 0);
    let abi = le32(data, 4);
    let total_words = le32(data, 8) as usize;
    let stored_crc = le32(data, 12);
    if magic != DSPX_MAGIC || total_words * 4 != data.len() {
        return Err("Invalid DSPX header or size.".into());
    }
    let body = &data[64..];
    if crc32(body) != stored_crc {
        return Err("DSPX CRC mismatch.".into());
    }
    let n_code = le32(data, 16);
    let n_data = le32(data, 20);
    let bss = le32(data, 24);
    let n_relocs = le32(data, 28) as usize;
    let n_imports = le32(data, 32) as usize;
    let class_off = le32(data, 36);
    let state_ext = le32(data, 44);

    let words: Vec<u32> = body
        .chunks_exact(4)
        .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect();
    let mut pos = 0usize;
    let code_w = ((n_code as usize) * 3).div_ceil(2);
    let mut shorts = Vec::with_capacity(code_w * 2);
    for &w in &words[pos..pos + code_w] {
        shorts.push(u64::from(w & 0xffff));
        shorts.push(u64::from((w >> 16) & 0xffff));
    }
    pos += code_w;
    let mut code = Vec::with_capacity(n_code as usize);
    for i in 0..n_code as usize {
        code.push(shorts[3 * i] | (shorts[3 * i + 1] << 16) | (shorts[3 * i + 2] << 32));
    }
    let dwords = words[pos..pos + n_data as usize].to_vec();
    pos += n_data as usize;
    let mut relocs = Vec::with_capacity(n_relocs);
    for _ in 0..n_relocs {
        let what = words[pos];
        let off = words[pos + 1] as usize;
        pos += 2;
        relocs.push(DspxReloc {
            ty: ((what >> 24) & 0xff) as u8,
            target: ((what >> 20) & 0xf) as u8,
            in_code: ((what >> 16) & 0xf) == 0,
            imp_idx: (what & 0xffff) as usize,
            offset: off,
        });
    }
    let names = import_names();
    let mut imports = Vec::with_capacity(n_imports);
    for &imp_id in &words[pos..pos + n_imports] {
        let sym = names
            .get(imp_id as usize)
            .ok_or_else(|| format!("Unknown DSPX import ID {imp_id}."))?;
        imports.push((imp_id, (*sym).to_string()));
    }
    pos += n_imports;
    if pos != words.len() {
        return Err("Trailing words in DSPX.".into());
    }
    Ok(Dspx {
        abi,
        n_code,
        n_data,
        bss,
        class_off,
        state_ext,
        code,
        data: dwords,
        relocs,
        imports,
    })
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

pub fn validate_ohx(info: &OhxInfo, allow_stereo_fold: bool) -> Result<StudioSpec, String> {
    let m = &info.mxhd;
    let d = &info.dspx;
    if m.abi != 1 || d.abi != 1 {
        return Err(format!("Unsupported ABI (MXHD={}, DSPX={}).", m.abi, d.abi));
    }
    let block_size = if m.res0 == 0 { 32 } else { m.res0 };
    if block_size != 16 && block_size != 32 {
        return Err(format!("Unsupported block size {block_size}."));
    }
    if allow_stereo_fold {
        if m.n_in != 1 && m.n_in != 2 {
            return Err(format!(
                "Unsupported input count {} (expected 1 or 2).",
                m.n_in
            ));
        }
    } else if m.n_in != 1 {
        return Err(format!(
            "Sound has {} inputs; mono FX target expects 1 unless stereo fold is enabled.",
            m.n_in
        ));
    }
    if m.n_out != 1 && m.n_out != 2 {
        return Err(format!(
            "Unsupported output count {} (expected 1 or 2).",
            m.n_out
        ));
    }
    let n_params = info.params.len();
    if n_params == 0 || n_params > MAX_KNOBS {
        return Err(format!(
            "Sound has {n_params} parameters; HX Stomp supports 1 to {MAX_KNOBS} knobs."
        ));
    }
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

    let cls_name = if m.class_id >= 1 && (m.class_id as usize) <= OHX_CLASSES.len() {
        OHX_CLASSES[(m.class_id - 1) as usize]
    } else {
        "modulation"
    };
    let hx_cat = class_to_hx_cat(cls_name);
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
    let display_name = {
        let c = ascii_clean(raw_name, 25);
        if c.is_empty() {
            "Studio FX".into()
        } else {
            c
        }
    };
    let short_name = ascii_clean(&display_name, 16);
    Ok(StudioSpec {
        block_size,
        dm_words,
        pm_words: 0x0d,
        sdram_words,
        dsp_cost,
        hx_cat,
        display_name,
        short_name,
    })
}

// ------------------------------------------------------------------ Cached shim objects

struct ShimObjects {
    host: Object,
    rt_16: Object,
    rt_32: Object,
    rt_min: Object,
    fdiv: Object,
}

fn compile_c_obj(src: &str, name: &str, flags: &[&str]) -> Result<Object, String> {
    let args: Vec<String> = flags.iter().map(|s| (*s).to_string()).collect();
    let opts = parse_args(&args)?;
    let asm = to_asm(src, name, &opts)?;
    let a_opts = Opts::default();
    assemble(&asm, name, &a_opts)
}

fn shim_objects() -> Result<&'static ShimObjects, String> {
    static CACHE: OnceLock<Result<ShimObjects, String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            let a_opts = Opts::default();
            let host = assemble(STUDIO_HOST_S, "studio_host.s", &a_opts)?;
            let rt_16 = compile_c_obj(
                STUDIO_RT_C,
                "studio_rt.c",
                &[
                    "-c",
                    "-Os",
                    "-ffast-math",
                    "-fwcet-safe",
                    "-DSTUDIO_BLOCK=16u",
                    "-DSTUDIO_CLAMP=1.0f",
                ],
            )?;
            let rt_32 = compile_c_obj(
                STUDIO_RT_C,
                "studio_rt.c",
                &[
                    "-c",
                    "-Os",
                    "-ffast-math",
                    "-fwcet-safe",
                    "-DSTUDIO_BLOCK=32u",
                    "-DSTUDIO_CLAMP=1.0f",
                ],
            )?;
            let rt_min = assemble(SHARC_RT_MIN_S, "sharc_rt_min.s", &a_opts)?;
            let fdiv = compile_c_obj(SHARC_FDIV_C, "sharc_fdiv.c", &["-c", "-Os", "-fwcet-safe"])?;
            Ok(ShimObjects {
                host,
                rt_16,
                rt_32,
                rt_min,
                fdiv,
            })
        })
        .as_ref()
        .map_err(Clone::clone)
}

// ------------------------------------------------------------------ Two-pass Block 3 linker

pub struct LinkedStudio {
    pub entry: u32,
    pub pm_lo: u32,
    pub pm_span: u32,
    pub dm_lo: u32,
    pub dm_span: u32,
    pub pm_secs: Vec<(u32, Vec<u64>)>,
    pub dm_init_secs: Vec<(u32, Vec<u32>)>,
    pub dm_bss_secs: Vec<(u32, u32)>,
}

fn relocate_dspx(
    dspx: &Dspx,
    code_base: u32,
    data_base: u32,
    imp_addrs: &HashMap<String, u32>,
) -> Result<(Vec<u64>, Vec<u32>), String> {
    let mut code = dspx.code.clone();
    let mut data = dspx.data.clone();
    data.resize(data.len() + dspx.bss as usize, 0);
    for r in &dspx.relocs {
        let add = match r.target {
            0 => code_base,
            1 => data_base,
            2 => {
                let (_, sym) = &dspx.imports[r.imp_idx];
                *imp_addrs
                    .get(sym)
                    .ok_or_else(|| format!("Unresolved import {sym}."))?
            }
            t => return Err(format!("Unknown DSPX relocation target {t}.")),
        };
        if r.in_code {
            let mask: u64 = match r.ty {
                4 => 0x00ff_ffff,
                6 => 0xffff_ffff,
                ty => return Err(format!("Unsupported code reloc type {ty}.")),
            };
            let w = code[r.offset];
            code[r.offset] = (w & !mask) | ((w.wrapping_add(u64::from(add))) & mask);
        } else {
            if r.ty != 1 {
                return Err(format!("Unsupported data reloc type {}.", r.ty));
            }
            data[r.offset] = data[r.offset].wrapping_add(add);
        }
    }
    Ok((code, data))
}

fn link_pass(
    info: &OhxInfo,
    spec: &StudioSpec,
    pm_range: (u32, u32),
    dm_range: (u32, u32),
) -> Result<LinkedStudio, String> {
    let dspx = &info.dspx;
    let shims = shim_objects()?;

    let mut stub_lines = vec![
        "    .section .ohx_code, \"ax\", pm48;".to_string(),
        "    .global _ohx_code;".to_string(),
        "_ohx_code:".to_string(),
        format!("    .space {};", dspx.n_code),
        "    .section .ohx_data, \"aw\", nw32;".to_string(),
        "    .align 2;".to_string(),
        "    .global _ohx_data;".to_string(),
        "_ohx_data:".to_string(),
        format!("    .space {};", dspx.n_data + dspx.bss),
    ];
    if !dspx.imports.is_empty() {
        stub_lines.push("    .section .ohx_impref, \"a\", nw32;".into());
        stub_lines.push("_ohx_impref:".into());
        for (_, sym) in &dspx.imports {
            stub_lines.push(format!("    .extern {sym};"));
            stub_lines.push(format!("    .word {sym};"));
        }
    }
    let stub_s = format!("{}\n", stub_lines.join("\n"));
    let stub_o = assemble(&stub_s, "ohx_stub.s", &Opts::default())?;

    let mem_txt = format!(
        "memory BLOCK3 internal base 0xE0000 normal 0xE0000 .. 0xE7FFF\n\
         memory BLOCK2 internal base 0xC0000 normal 0xC0000 .. 0xC7FFF\n\n\
         region B3CODE BLOCK3 pm48 {:#x} .. {:#x}\n\
         region B3DATA BLOCK3 nw32 {:#x} .. {:#x}\n\
         region IMPTMP BLOCK2 nw32 0xC0000 .. 0xC0FFF\n\n\
         place .text .text.* .ohx_code B3CODE\n\
         place .data .data.* .rodata .rodata.* .ohx_data .bss .bss.* B3DATA\n\
         place .ohx_impref IMPTMP\n\n\
         entry _studio_entry\n",
        pm_range.0, pm_range.1, dm_range.0, dm_range.1
    );
    let mem = sharc_ld::memory::MemoryMap::parse(&mem_txt)
        .map_err(|e| format!("Block 3 memory map parse failed: {e:?}"))?;
    let ld_opts = sharc_ld::Options {
        entry: Some("_studio_entry".into()),
    };

    let rt_obj = if spec.block_size == 16 {
        shims.rt_16.clone()
    } else {
        shims.rt_32.clone()
    };
    let mut inputs = vec![
        sharc_ld::Input {
            name: "studio_host.o".into(),
            obj: shims.host.clone(),
        },
        sharc_ld::Input {
            name: "studio_rt.o".into(),
            obj: rt_obj,
        },
        sharc_ld::Input {
            name: "ohx_stub.o".into(),
            obj: stub_o,
        },
        sharc_ld::Input {
            name: "sharc_rt_min.o".into(),
            obj: shims.rt_min.clone(),
        },
    ];
    let lazy: Vec<sharc_ld::Input> = libm_objects()?
        .iter()
        .map(|(n, obj)| sharc_ld::Input {
            name: n.clone(),
            obj: obj.clone(),
        })
        .collect();

    let mut exe = match sharc_ld::link_lazy((&inputs, &lazy), &mem, &ld_opts) {
        Ok(out) => out.exe,
        Err(e) if e.0.contains("__sharc_fdiv") => {
            inputs.push(sharc_ld::Input {
                name: "sharc_fdiv.o".into(),
                obj: shims.fdiv.clone(),
            });
            sharc_ld::link_lazy((&inputs, &lazy), &mem, &ld_opts)
                .map_err(|e2| format!("Block 3 link failed: {e2}"))?
                .exe
        }
        Err(e) => return Err(format!("Block 3 link failed: {e}")),
    };

    let mut syms: HashMap<String, (u32, SymSection)> = HashMap::new();
    for s in &exe.symbols {
        if !s.name.is_empty() {
            syms.insert(s.name.clone(), (s.value, s.section));
        }
    }
    if syms.contains_key("__sharc_ivt") {
        return Err("Unexpected crt0.o linked into Block 3.".into());
    }

    let code_base = syms
        .get("_ohx_code")
        .ok_or_else(|| "Missing _ohx_code symbol.".to_string())?
        .0;
    let data_base = syms
        .get("_ohx_data")
        .ok_or_else(|| "Missing _ohx_data symbol.".to_string())?
        .0;
    let mut imp_addrs = HashMap::new();
    for (_, sym) in &dspx.imports {
        let addr = syms
            .get(sym)
            .ok_or_else(|| format!("Unresolved import {sym}."))?
            .0;
        imp_addrs.insert(sym.clone(), addr);
    }
    let (rel_code, rel_data) = relocate_dspx(dspx, code_base, data_base, &imp_addrs)?;

    // Splice relocated DSPX code & data directly into the linked executable sections.
    let mut patched_code = false;
    let mut patched_data = false;
    for sec in &mut exe.sections {
        if sec.name == ".ohx_code" {
            if sec.data.len() != rel_code.len() {
                return Err("Section .ohx_code length mismatch.".into());
            }
            sec.data = rel_code.clone();
            patched_code = true;
        } else if sec.name == ".ohx_data" {
            if sec.data.len() != rel_data.len() {
                return Err("Section .ohx_data length mismatch.".into());
            }
            sec.data = rel_data.iter().map(|&w| u64::from(w)).collect();
            patched_data = true;
        }
    }
    if !patched_code || !patched_data {
        return Err("Missing .ohx_code or .ohx_data section in linked executable.".into());
    }

    // Patch _studio_mod_class and _studio_mod_sdram_words in .data.
    let mod_cls_addr = data_base + dspx.class_off;
    let (cls_val, cls_sec) = *syms
        .get("_studio_mod_class")
        .ok_or_else(|| "Missing _studio_mod_class symbol.".to_string())?;
    if let SymSection::Sec(si) = cls_sec {
        let sec = &mut exe.sections[si];
        let idx = (cls_val - sec.addr) as usize;
        sec.data[idx] = u64::from(mod_cls_addr);
    } else {
        return Err("_studio_mod_class not in a section.".into());
    }

    let sdr_need = if dspx.state_ext > 0 {
        (dspx.state_ext + 1) & !1
    } else {
        0
    };
    let (sdr_val, sdr_sec) = *syms
        .get("_studio_mod_sdram_words")
        .ok_or_else(|| "Missing _studio_mod_sdram_words symbol.".to_string())?;
    if let SymSection::Sec(si) = sdr_sec {
        let sec = &mut exe.sections[si];
        let idx = (sdr_val - sec.addr) as usize;
        sec.data[idx] = u64::from(sdr_need);
    } else {
        return Err("_studio_mod_sdram_words not in a section.".into());
    }

    // Run sharc-loopcheck --strict-dag over the final patched executable.
    let mut lc_errors = Vec::new();
    for (sec, at, mut x) in sharc_binutils::loopcheck::check_object(&exe) {
        x.error |= sharc_as::restrict::is_r1(&x.msg);
        if x.error {
            lc_errors.push(format!("{sec} {:#x} {at}: {}", x.addr, x.msg));
        }
    }
    if !lc_errors.is_empty() {
        return Err(format!(
            "SHARC loop/hazard check failed: {}",
            lc_errors.join("; ")
        ));
    }

    // Extract allocated Block 3 PM48, initialized DM32, and NOBITS DM32 sections.
    let mut pm_secs: Vec<(u32, Vec<u64>)> = Vec::new();
    let mut dm_init_secs: Vec<(u32, Vec<u32>)> = Vec::new();
    let mut dm_bss_secs: Vec<(u32, u32)> = Vec::new();
    for sec in &exe.sections {
        if !sec.flags.alloc || sec.size == 0 || sec.name == ".ohx_impref" {
            continue;
        }
        if sec.flags.exec {
            pm_secs.push((sec.addr, sec.data.clone()));
        } else if sec.flags.nobits {
            dm_bss_secs.push((sec.addr, sec.size));
        } else {
            dm_init_secs.push((sec.addr, sec.data.iter().map(|&w| w as u32).collect()));
        }
    }
    pm_secs.sort_by_key(|(a, _)| *a);
    dm_init_secs.sort_by_key(|(a, _)| *a);
    dm_bss_secs.sort_by_key(|(a, _)| *a);

    let pm_lo = pm_secs
        .first()
        .ok_or_else(|| "No PM sections linked.".to_string())?
        .0;
    let pm_hi = pm_secs
        .iter()
        .map(|(a, w)| a + w.len() as u32)
        .max()
        .unwrap_or(pm_lo);
    let mut dm_lo = u32::MAX;
    let mut dm_hi = 0u32;
    for (a, w) in &dm_init_secs {
        dm_lo = dm_lo.min(*a);
        dm_hi = dm_hi.max(a + w.len() as u32);
    }
    for (a, n) in &dm_bss_secs {
        dm_lo = dm_lo.min(*a);
        dm_hi = dm_hi.max(a + n);
    }
    let entry = syms
        .get("_studio_entry")
        .ok_or_else(|| "Missing _studio_entry symbol.".to_string())?
        .0;

    Ok(LinkedStudio {
        entry,
        pm_lo,
        pm_span: pm_hi - pm_lo,
        dm_lo,
        dm_span: dm_hi - dm_lo,
        pm_secs,
        dm_init_secs,
        dm_bss_secs,
    })
}

fn pack_init_l48(addr48: u32, insns: &[u64]) -> Vec<u32> {
    let mut ins = insns.to_vec();
    if ins.len() & 1 != 0 {
        ins.push(0);
    }
    let mut raw = Vec::with_capacity(ins.len() * 6);
    for w in &ins {
        raw.extend_from_slice(&w.to_le_bytes()[..6]);
    }
    let mut out = Vec::with_capacity(3 + raw.len() / 4);
    out.push(5);
    out.push(ins.len() as u32);
    out.push(addr48);
    for c in raw.chunks_exact(4) {
        out.push(u32::from_le_bytes([c[0], c[1], c[2], c[3]]));
    }
    out
}

fn pack_init_l32(addr32: u32, words: &[u32]) -> Vec<u32> {
    let mut out = Vec::with_capacity(3 + words.len());
    out.push(4);
    out.push(words.len() as u32);
    out.push(addr32);
    out.extend_from_slice(words);
    out
}

pub fn build_ldr_blocks(linked: &LinkedStudio, pm_base: u32) -> Result<Vec<u32>, String> {
    let mut ldr = Vec::new();
    let pm_end = linked
        .pm_secs
        .iter()
        .map(|(a, w)| a + w.len() as u32)
        .max()
        .unwrap_or(pm_base);
    let mut flat_pm = vec![0u64; (pm_end - pm_base) as usize];
    for (addr, insns) in &linked.pm_secs {
        if *addr < pm_base {
            return Err("PM section below pm_base.".into());
        }
        let off = (addr - pm_base) as usize;
        flat_pm[off..off + insns.len()].copy_from_slice(insns);
    }
    if pm_base & 1 != 0 {
        return Err("pm_base must be even for INIT_L48.".into());
    }
    ldr.extend_from_slice(&pack_init_l48(pm_base, &flat_pm));

    let mut dm_runs: Vec<(u32, Vec<u32>)> = Vec::new();
    for (addr, words) in &linked.dm_init_secs {
        if let Some(last) = dm_runs.last_mut() {
            if last.0 + last.1.len() as u32 == *addr {
                last.1.extend_from_slice(words);
                continue;
            }
        }
        dm_runs.push((*addr, words.clone()));
    }
    for (addr, words) in &dm_runs {
        ldr.extend_from_slice(&pack_init_l32(*addr, words));
    }
    for &(addr, count) in &linked.dm_bss_secs {
        if count > 0 {
            ldr.extend_from_slice(&[1, count, addr]);
        }
    }
    ldr.extend_from_slice(&pack_init_l32(
        PRIM_ADDR,
        &[
            PRIM_ID,
            0x611e90,
            0x0,
            0x611ef4,
            0x611ddd,
            linked.entry,
            0x91,
            0x0d,
        ],
    ));
    Ok(ldr)
}

/// Run the 2-pass Block 3 link for `HX_NAM_SLOTS=0`, returning `(linked, pm_base, dm_aligned)`.
pub fn link_studio_zero_slots(
    info: &OhxInfo,
    spec: &StudioSpec,
) -> Result<(LinkedStudio, u32, u32), String> {
    // Pass 1: measure exact linked size in spacious temporary Block 3 ranges.
    let pass1 = link_pass(info, spec, (0xE3036, 0xE4D50), (0xE7400, 0xE7FEF))?;
    let ldr1 = build_ldr_blocks(&pass1, 0xE3036)?;
    let e2_need = ldr1.len() * 4;
    let n_dm_budget = pass1.dm_span + 2;
    let n_pm = pass1.pm_span;
    let b3_cost = 3 * n_pm.div_ceil(2) + 3 * n_dm_budget.div_ceil(3);

    let top = nw(pm_at(COLD_END));
    let b3_room = top - B3_LO;
    if b3_cost > b3_room {
        return Err(format!(
            "Sound uses {b3_cost} words of Block 3 memory, exceeding the {b3_room}-word limit. Simplify the sound."
        ));
    }
    if e2_need > E2_ROOM_0_SLOTS {
        return Err(format!(
            "Compiled DSP code ({e2_need} bytes) exceeds the {E2_ROOM_0_SLOTS}-byte boot-stream limit. Simplify the sound or use fewer math functions."
        ));
    }

    let pm_base = pm_at(top) - n_pm - (n_pm & 1);
    let dm_base = nw(pm_base) - n_dm_budget;
    if dm_base < B3_LO {
        return Err("Sound does not fit in Block 3.".into());
    }
    let dm_aligned = (dm_base + 1) & !1;
    let dm_end = nw(pm_base) - 1;
    let pm_end = pm_base + n_pm + (n_pm & 1) - 1;

    // Pass 2: link directly at the final Block 3 coordinates.
    let linked = link_pass(info, spec, (pm_base, pm_end), (dm_aligned, dm_end))?;
    if linked.pm_lo < pm_base || linked.pm_lo + linked.pm_span > pm_end + 1 {
        return Err("Linked PM section overflowed Block 3 range.".into());
    }
    if linked.dm_lo < dm_aligned || linked.dm_lo + linked.dm_span > dm_end + 1 {
        return Err("Linked DM section overflowed Block 3 range.".into());
    }
    Ok((linked, pm_base, dm_aligned))
}
