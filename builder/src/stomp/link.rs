// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from proto/hxtra/tools/patch_studio.py and hxtra tools/block3.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! 2-pass Block 3 SHARC linker (in-memory via `sharc-cc`, `sharc-as`, `sharc-ld`, `libm`, and
//! `sharc-binutils::loopcheck`) and Entry 2 ADSP-21469 LDR block generator.

pub use super::ohx::{
    parse_ohx, validate_ohx, Dspx, DspxReloc, Mxhd, OhxInfo, OhxParam, StudioSpec,
};
use sharc_cc::driver::{assemble, libm_objects, parse_args, to_asm, Opts};
use sharc_obj::{Object, SymSection};
use std::collections::HashMap;
use std::sync::OnceLock;

pub const PRIM_ID: u32 = 0x012e;
pub const PRIM_ADDR: u32 = 0x200058;

// Block 3 0-NAM-slot constants (hxtra tools/block3.py + tools/sharc/nam_multi.py)
const NW3: u32 = 0xE0000;
const B3_LO: u32 = 0xE4850;
const COLD_END: u32 = 0xE8000 - 16;
const E2_ROOM_0_SLOTS: usize = 33_640;

const STUDIO_HOST_S: &str = include_str!("assets/studio_host.s");
const STUDIO_RT_C: &str = include_str!("assets/studio_rt.c");
const SHARC_RT_MIN_S: &str = include_str!("assets/sharc_rt_min.s");
const SHARC_FDIV_C: &str = include_str!("assets/sharc_fdiv.c");

pub fn nw(pm: u32) -> u32 {
    NW3 + (pm - NW3) * 3 / 2
}

pub fn pm_at(n: u32) -> u32 {
    let pm = NW3 + (n - NW3) * 2 / 3;
    pm - (pm & 1)
}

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
    assemble(&asm, name, &Opts::default())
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

struct RelocCtx<'a> {
    code_base: u32,
    data_base: u32,
    imp_addrs: &'a HashMap<String, u32>,
}

fn reloc_addend(dspx: &Dspx, r: &DspxReloc, ctx: &RelocCtx<'_>) -> Result<u32, String> {
    match r.target {
        0 => Ok(ctx.code_base),
        1 => Ok(ctx.data_base),
        2 => {
            let (_, sym) = &dspx.imports[r.imp_idx];
            ctx.imp_addrs
                .get(sym)
                .copied()
                .ok_or_else(|| format!("Unresolved import {sym}."))
        }
        t => Err(format!("Unknown DSPX relocation target {t}.")),
    }
}

fn apply_code_reloc(code: &mut [u64], r: &DspxReloc, add: u32) -> Result<(), String> {
    let mask: u64 = match r.ty {
        4 => 0x00ff_ffff,
        6 => 0xffff_ffff,
        ty => return Err(format!("Unsupported code reloc type {ty}.")),
    };
    let w = code[r.offset];
    code[r.offset] = (w & !mask) | ((w.wrapping_add(u64::from(add))) & mask);
    Ok(())
}

fn relocate_dspx(dspx: &Dspx, ctx: &RelocCtx<'_>) -> Result<(Vec<u64>, Vec<u32>), String> {
    let mut code = dspx.code.clone();
    let mut data = dspx.data.clone();
    data.resize(data.len() + dspx.bss as usize, 0);
    for r in &dspx.relocs {
        let add = reloc_addend(dspx, r, ctx)?;
        if r.in_code {
            apply_code_reloc(&mut code, r, add)?;
        } else if r.ty != 1 {
            return Err(format!("Unsupported data reloc type {}.", r.ty));
        } else {
            data[r.offset] = data[r.offset].wrapping_add(add);
        }
    }
    Ok((code, data))
}

fn build_ohx_stub(dspx: &Dspx) -> Result<Object, String> {
    let mut lines = vec![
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
        lines.push("    .section .ohx_impref, \"a\", nw32;".into());
        lines.push("_ohx_impref:".into());
        for (_, sym) in &dspx.imports {
            lines.push(format!("    .extern {sym};"));
            lines.push(format!("    .word {sym};"));
        }
    }
    let stub_s = format!("{}\n", lines.join("\n"));
    assemble(&stub_s, "ohx_stub.s", &Opts::default())
}

struct LinkPassCfg<'a> {
    info: &'a OhxInfo,
    spec: &'a StudioSpec,
    pm_range: (u32, u32),
    dm_range: (u32, u32),
}

fn build_b3_memory_map(cfg: &LinkPassCfg<'_>) -> Result<sharc_ld::memory::MemoryMap, String> {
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
        cfg.pm_range.0, cfg.pm_range.1, cfg.dm_range.0, cfg.dm_range.1
    );
    sharc_ld::memory::MemoryMap::parse(&mem_txt)
        .map_err(|e| format!("Block 3 memory map parse failed: {e:?}"))
}

fn build_link_inputs(shims: &ShimObjects, block_size: u32, stub_o: Object) -> Vec<sharc_ld::Input> {
    let rt_obj = if block_size == 16 {
        shims.rt_16.clone()
    } else {
        shims.rt_32.clone()
    };
    vec![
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
    ]
}

fn run_sharc_link(cfg: &LinkPassCfg<'_>, stub_o: Object) -> Result<Object, String> {
    let shims = shim_objects()?;
    let mem = build_b3_memory_map(cfg)?;
    let ld_opts = sharc_ld::Options {
        entry: Some("_studio_entry".into()),
    };
    let mut inputs = build_link_inputs(shims, cfg.spec.block_size, stub_o);
    let lazy: Vec<sharc_ld::Input> = libm_objects()?
        .iter()
        .map(|(n, obj)| sharc_ld::Input {
            name: n.clone(),
            obj: obj.clone(),
        })
        .collect();
    match sharc_ld::link_lazy((&inputs, &lazy), &mem, &ld_opts) {
        Ok(out) => Ok(out.exe),
        Err(e) if e.0.contains("__sharc_fdiv") => {
            inputs.push(sharc_ld::Input {
                name: "sharc_fdiv.o".into(),
                obj: shims.fdiv.clone(),
            });
            sharc_ld::link_lazy((&inputs, &lazy), &mem, &ld_opts)
                .map(|out| out.exe)
                .map_err(|e2| format!("Block 3 link failed: {e2}"))
        }
        Err(e) => Err(format!("Block 3 link failed: {e}")),
    }
}

type SymTable = HashMap<String, (u32, SymSection)>;

fn build_sym_table(exe: &Object) -> Result<SymTable, String> {
    let mut syms: SymTable = HashMap::new();
    for s in &exe.symbols {
        if !s.name.is_empty() {
            syms.insert(s.name.clone(), (s.value, s.section));
        }
    }
    if syms.contains_key("__sharc_ivt") {
        return Err("Unexpected crt0.o linked into Block 3.".into());
    }
    Ok(syms)
}

fn replace_section_data(exe: &mut Object, name: &str, words: Vec<u64>) -> Result<(), String> {
    let sec = exe
        .sections
        .iter_mut()
        .find(|s| s.name == name)
        .ok_or_else(|| format!("Missing {name} section in linked executable."))?;
    if sec.data.len() != words.len() {
        return Err(format!("Section {name} length mismatch."));
    }
    sec.data = words;
    Ok(())
}

fn splice_ohx_sections(
    exe: &mut Object,
    rel_code: Vec<u64>,
    rel_data: Vec<u32>,
) -> Result<(), String> {
    replace_section_data(exe, ".ohx_code", rel_code)?;
    replace_section_data(
        exe,
        ".ohx_data",
        rel_data.into_iter().map(u64::from).collect(),
    )
}

fn patch_data_symbol(exe: &mut Object, syms: &SymTable, sym: (&str, u32)) -> Result<(), String> {
    let (name, value) = sym;
    let (sym_val, sym_sec) = *syms
        .get(name)
        .ok_or_else(|| format!("Missing {name} symbol."))?;
    let SymSection::Sec(si) = sym_sec else {
        return Err(format!("{name} not in a section."));
    };
    let sec = &mut exe.sections[si];
    let idx = (sym_val - sec.addr) as usize;
    sec.data[idx] = u64::from(value);
    Ok(())
}

fn check_sharc_loops(exe: &Object) -> Result<(), String> {
    let mut lc_errors = Vec::new();
    for (sec, at, mut x) in sharc_binutils::loopcheck::check_object(exe) {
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
    Ok(())
}

fn extract_linked_studio(exe: &Object, entry: u32) -> Result<LinkedStudio, String> {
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
    let (dm_lo, dm_hi) = compute_dm_span(&dm_init_secs, &dm_bss_secs);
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

fn compute_dm_span(init: &[(u32, Vec<u32>)], bss: &[(u32, u32)]) -> (u32, u32) {
    let mut dm_lo = u32::MAX;
    let mut dm_hi = 0u32;
    for (a, w) in init {
        dm_lo = dm_lo.min(*a);
        dm_hi = dm_hi.max(a + w.len() as u32);
    }
    for (a, n) in bss {
        dm_lo = dm_lo.min(*a);
        dm_hi = dm_hi.max(a + n);
    }
    (dm_lo, dm_hi)
}

fn link_pass(cfg: &LinkPassCfg<'_>) -> Result<LinkedStudio, String> {
    let dspx = &cfg.info.dspx;
    let stub_o = build_ohx_stub(dspx)?;
    let mut exe = run_sharc_link(cfg, stub_o)?;
    let syms = build_sym_table(&exe)?;

    let code_base = syms.get("_ohx_code").ok_or("Missing _ohx_code symbol.")?.0;
    let data_base = syms.get("_ohx_data").ok_or("Missing _ohx_data symbol.")?.0;
    let mut imp_addrs = HashMap::new();
    for (_, sym) in &dspx.imports {
        let addr = syms
            .get(sym)
            .ok_or_else(|| format!("Unresolved import {sym}."))?
            .0;
        imp_addrs.insert(sym.clone(), addr);
    }
    let ctx = RelocCtx {
        code_base,
        data_base,
        imp_addrs: &imp_addrs,
    };
    let (rel_code, rel_data) = relocate_dspx(dspx, &ctx)?;
    splice_ohx_sections(&mut exe, rel_code, rel_data)?;

    let sdr_need = if dspx.state_ext > 0 {
        (dspx.state_ext + 1) & !1
    } else {
        0
    };
    patch_data_symbol(
        &mut exe,
        &syms,
        ("_studio_mod_class", data_base + dspx.class_off),
    )?;
    patch_data_symbol(&mut exe, &syms, ("_studio_mod_sdram_words", sdr_need))?;
    check_sharc_loops(&exe)?;

    let entry = syms
        .get("_studio_entry")
        .ok_or("Missing _studio_entry symbol.")?
        .0;
    extract_linked_studio(&exe, entry)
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

fn flatten_pm_secs(pm_secs: &[(u32, Vec<u64>)], pm_base: u32) -> Result<Vec<u64>, String> {
    if pm_base & 1 != 0 {
        return Err("pm_base must be even for INIT_L48.".into());
    }
    let pm_end = pm_secs
        .iter()
        .map(|(a, w)| a + w.len() as u32)
        .max()
        .unwrap_or(pm_base);
    let mut flat_pm = vec![0u64; (pm_end - pm_base) as usize];
    for (addr, insns) in pm_secs {
        if *addr < pm_base {
            return Err("PM section below pm_base.".into());
        }
        let off = (addr - pm_base) as usize;
        flat_pm[off..off + insns.len()].copy_from_slice(insns);
    }
    Ok(flat_pm)
}

fn coalesce_dm_runs(dm_init_secs: &[(u32, Vec<u32>)]) -> Vec<(u32, Vec<u32>)> {
    let mut dm_runs: Vec<(u32, Vec<u32>)> = Vec::new();
    for (addr, words) in dm_init_secs {
        let contiguous = dm_runs
            .last()
            .is_some_and(|last| last.0 + last.1.len() as u32 == *addr);
        if contiguous {
            dm_runs.last_mut().unwrap().1.extend_from_slice(words);
        } else {
            dm_runs.push((*addr, words.clone()));
        }
    }
    dm_runs
}

pub fn build_ldr_blocks(linked: &LinkedStudio, pm_base: u32) -> Result<Vec<u32>, String> {
    let mut ldr = Vec::new();
    let flat_pm = flatten_pm_secs(&linked.pm_secs, pm_base)?;
    ldr.extend_from_slice(&pack_init_l48(pm_base, &flat_pm));
    for (addr, words) in &coalesce_dm_runs(&linked.dm_init_secs) {
        ldr.extend_from_slice(&pack_init_l32(*addr, words));
    }
    for &(addr, count) in &linked.dm_bss_secs {
        if count > 0 {
            ldr.extend_from_slice(&[1, count, addr]);
        }
    }
    let hook = [
        PRIM_ID,
        0x611e90,
        0x0,
        0x611ef4,
        0x611ddd,
        linked.entry,
        0x91,
        0x0d,
    ];
    ldr.extend_from_slice(&pack_init_l32(PRIM_ADDR, &hook));
    Ok(ldr)
}

struct B3Layout {
    pm_base: u32,
    pm_end: u32,
    dm_aligned: u32,
    dm_end: u32,
}

fn compute_b3_layout(pass1: &LinkedStudio, e2_need: usize) -> Result<B3Layout, String> {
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
    Ok(B3Layout {
        pm_base,
        pm_end: pm_base + n_pm + (n_pm & 1) - 1,
        dm_aligned: (dm_base + 1) & !1,
        dm_end: nw(pm_base) - 1,
    })
}

/// Run the 2-pass Block 3 link for `HX_NAM_SLOTS=0`, returning `(linked, pm_base, dm_aligned)`.
pub fn link_studio_zero_slots(
    info: &OhxInfo,
    spec: &StudioSpec,
) -> Result<(LinkedStudio, u32, u32), String> {
    let pass1 = link_pass(&LinkPassCfg {
        info,
        spec,
        pm_range: (0xE3036, 0xE4D50),
        dm_range: (0xE7400, 0xE7FEF),
    })?;
    let e2_need = build_ldr_blocks(&pass1, 0xE3036)?.len() * 4;
    let layout = compute_b3_layout(&pass1, e2_need)?;
    let linked = link_pass(&LinkPassCfg {
        info,
        spec,
        pm_range: (layout.pm_base, layout.pm_end),
        dm_range: (layout.dm_aligned, layout.dm_end),
    })?;
    if linked.pm_lo < layout.pm_base || linked.pm_lo + linked.pm_span > layout.pm_end + 1 {
        return Err("Linked PM section overflowed Block 3 range.".into());
    }
    if linked.dm_lo < layout.dm_aligned || linked.dm_lo + linked.dm_span > layout.dm_end + 1 {
        return Err("Linked DM section overflowed Block 3 range.".into());
    }
    Ok((linked, layout.pm_base, layout.dm_aligned))
}
