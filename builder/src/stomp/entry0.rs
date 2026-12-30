// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! HX Stomp Entry 0 (LPC4350 host application) static model, UI info, and browser list patcher.

use super::entry3::E3Model;
use super::hxf::{fix_internal_crcs, le32, put_le32};
use super::patch::{fx_category_name, latin1_encode, E0_MAX};
use std::collections::BTreeSet;

const E0_BLIST_SLOTS: usize = 76;

struct E0Device {
    tab1_base_ptrs: [u32; 5],
    tab1_end_ptr: u32,
    tab1_cnt_m1_insns: [u32; 4],
    tab1_cnt_insn: u32,
    tab2_base_ptr: u32,
    tab2_p5_ptr: u32,
    tab2_cnt_insn: u32,
    blist_ptr_tab: u32,
    blist_cnt_tab: u32,
    subcat_cnt: u32,
    subcat_names: u32,
}

fn e0_device(seg6_dst: u32) -> Result<E0Device, String> {
    match seg6_dst {
        0x28d8_fa80 => Ok(E0Device {
            tab1_base_ptrs: [
                0x28e0_1c08,
                0x28e0_1c6c,
                0x28e0_1c88,
                0x28e0_1d2c,
                0x28e0_1e80,
            ],
            tab1_end_ptr: 0x28e0_1c70,
            tab1_cnt_m1_insns: [0x28e0_1c52, 0x28e0_1ca2, 0x28e0_1d78, 0x28e0_1e02],
            tab1_cnt_insn: 0x28e0_1c74,
            tab2_base_ptr: 0x28de_8fd4,
            tab2_p5_ptr: 0x28de_8fd8,
            tab2_cnt_insn: 0x28de_8f30,
            blist_ptr_tab: 0x28e3_e00c,
            blist_cnt_tab: 0x28e3_e13c,
            subcat_cnt: 0x28e3_e26c,
            subcat_names: 0x28e3_e2b8,
        }),
        0x28d9_2230 => Ok(E0Device {
            tab1_base_ptrs: [
                0x28e0_7d28,
                0x28e0_7d8c,
                0x28e0_7da8,
                0x28e0_7e4c,
                0x28e0_7fa0,
            ],
            tab1_end_ptr: 0x28e0_7d90,
            tab1_cnt_m1_insns: [0x28e0_7d72, 0x28e0_7dc2, 0x28e0_7e98, 0x28e0_7f22],
            tab1_cnt_insn: 0x28e0_7d94,
            tab2_base_ptr: 0x28de_f014,
            tab2_p5_ptr: 0x28de_f018,
            tab2_cnt_insn: 0x28de_ef70,
            blist_ptr_tab: 0x28e4_4774,
            blist_cnt_tab: 0x28e4_48a4,
            subcat_cnt: 0x28e4_49d4,
            subcat_names: 0x28e4_4a20,
        }),
        _ => Err(format!(
            "Entry 0 code segment at {seg6_dst:#x} is not HX Stomp / XL 3.80.0."
        )),
    }
}

fn decode_thumb_movw(b4: &[u8]) -> Result<(u16, u16), String> {
    let hw1 = u16::from_le_bytes([b4[0], b4[1]]);
    let hw2 = u16::from_le_bytes([b4[2], b4[3]]);
    if (hw1 & 0xfbf0) != 0xf240 || (hw2 & 0x8000) != 0 {
        return Err(format!("Not a Thumb-2 movw: {hw1:#06x} {hw2:#06x}."));
    }
    let imm4 = hw1 & 0xf;
    let i_bit = (hw1 >> 10) & 1;
    let imm3 = (hw2 >> 12) & 0x7;
    let rd = (hw2 >> 8) & 0xf;
    let imm8 = hw2 & 0xff;
    let imm16 = (imm4 << 12) | (i_bit << 11) | (imm3 << 8) | imm8;
    Ok((rd, imm16))
}

fn encode_thumb_movw(rd: u16, imm16: u16) -> [u8; 4] {
    let hw1 = 0xf240 | (((imm16 >> 11) & 1) << 10) | ((imm16 >> 12) & 0xf);
    let hw2 = (((imm16 >> 8) & 0x7) << 12) | ((rd & 0xf) << 8) | (imm16 & 0xff);
    let a = hw1.to_le_bytes();
    let b = hw2.to_le_bytes();
    [a[0], a[1], b[0], b[1]]
}

#[derive(Clone, Copy)]
struct E0Seg {
    hdr_off: usize,
    poff: usize,
    slen: usize,
    dst: u32,
    next_off: usize,
}

fn parse_one_e0_seg(e0: &[u8], off: usize) -> Result<(E0Seg, usize), String> {
    let slen = le32(e0, off) as usize;
    let dst = le32(e0, off + 4);
    let next_off = le32(e0, off + 8) as usize;
    if next_off != off + 12 + slen || next_off > e0.len() {
        return Err("Entry 0 segment desync.".into());
    }
    let seg = E0Seg {
        hdr_off: off,
        poff: off + 12,
        slen,
        dst,
        next_off,
    };
    Ok((seg, next_off))
}

fn parse_e0_segments(e0: &[u8]) -> Result<Vec<E0Seg>, String> {
    if e0.len() < 0x34 || le32(e0, 0) != 0x230b_0c5e {
        return Err("Unexpected Entry 0 header.".into());
    }
    if le32(e0, 12) != 2 || le32(e0, 16) != 7 || le32(e0, 4) as usize != e0.len() {
        return Err("Unexpected Entry 0 header.".into());
    }
    let mut segs = Vec::with_capacity(7);
    let mut off = 0x34usize;
    for _ in 0..7 {
        let (seg, next_off) = parse_one_e0_seg(e0, off)?;
        segs.push(seg);
        off = next_off;
    }
    Ok(segs)
}

fn vaddr_to_foff(segs: &[E0Seg], va: u32, len: usize) -> Result<usize, String> {
    for s in segs {
        if s.dst <= va && (va - s.dst) as usize + len <= s.slen {
            return Ok(s.poff + (va - s.dst) as usize);
        }
    }
    Err(format!("Entry 0 address {va:#x} (+{len}) not mapped."))
}

struct E0Buf {
    buf: Vec<u8>,
    segs: Vec<E0Seg>,
    dev: E0Device,
}

impl E0Buf {
    fn from_slice(e0: &[u8]) -> Result<Self, String> {
        let segs = parse_e0_segments(e0)?;
        let dev = e0_device(segs[6].dst)?;
        Ok(Self {
            buf: e0.to_vec(),
            segs,
            dev,
        })
    }

    fn read(&self, va: u32, ln: usize) -> Result<&[u8], String> {
        let fo = vaddr_to_foff(&self.segs, va, ln)?;
        Ok(&self.buf[fo..fo + ln])
    }

    fn u32(&self, va: u32) -> Result<u32, String> {
        Ok(le32(&self.buf, vaddr_to_foff(&self.segs, va, 4)?))
    }

    fn write(&mut self, va: u32, data: &[u8]) -> Result<(), String> {
        let fo = vaddr_to_foff(&self.segs, va, data.len())?;
        self.buf[fo..fo + data.len()].copy_from_slice(data);
        Ok(())
    }
}

fn check_src_mono_in_tab2(e0: &E0Buf, ni: u32, name: &str) -> Result<(), String> {
    let t2 = e0.u32(e0.dev.tab2_base_ptr)?;
    let (_, n2) = decode_thumb_movw(e0.read(e0.dev.tab2_cnt_insn, 4)?)?;
    for i in 0..u32::from(n2) {
        let rva = t2 + 44 * i;
        if e0.u32(rva)? != ni {
            continue;
        }
        return if e0.read(rva, 44)?[22] == 0 {
            Ok(())
        } else {
            Err(format!("Source model {name} is not mono in Table 2."))
        };
    }
    Err(format!("Source model {name} is not mono in Table 2."))
}

fn scan_blist_slot(e0: &E0Buf, idx: u32, ni: u32) -> Result<Vec<(u32, u32, i32)>, String> {
    let lp = e0.u32(e0.dev.blist_ptr_tab + 4 * idx)?;
    let lc = e0.u32(e0.dev.blist_cnt_tab + 4 * idx)?;
    let mut hits = Vec::new();
    if lp == 0 || lc == 0 {
        return Ok(hits);
    }
    for k in 0..lc {
        let item = e0.read(lp + 48 * k, 12)?;
        if le32(item, 4) == ni {
            hits.push((idx / 4, idx % 4, le32(item, 8) as i32));
        }
    }
    Ok(hits)
}

fn find_src_in_blist(e0: &E0Buf, ni: u32) -> Result<Vec<(u32, u32, i32)>, String> {
    let mut found = Vec::new();
    for idx in 0..E0_BLIST_SLOTS as u32 {
        found.extend(scan_blist_slot(e0, idx, ni)?);
    }
    Ok(found)
}

pub fn fx_source_check(e0_raw: &[u8], src: &E3Model, category: u32) -> Result<(), String> {
    let want =
        fx_category_name(category).ok_or_else(|| format!("Invalid FX category {category}."))?;
    if src.meta_category.as_deref() != Some(want) {
        return Err(format!(
            "Source model {} is not in category {want}.",
            src.name
        ));
    }
    let e0 = E0Buf::from_slice(e0_raw)?;
    let ni = src.words[2];
    check_src_mono_in_tab2(&e0, ni, &src.name)?;
    let found = find_src_in_blist(&e0, ni)?;
    if found.len() != 1 || found[0] != (category, 0, -1) {
        return Err(format!(
            "Source model {} browser list check failed: {found:?}.",
            src.name
        ));
    }
    Ok(())
}

pub struct E0AddReq<'a> {
    pub src_name_idx: u32,
    pub new_name_idx: u32,
    pub display_name: &'a str,
    pub short_name: &'a str,
    pub preset_id: u32,
    pub dsp_cost: u32,
    pub n_params: u32,
    pub folder: (u32, &'a str),
}

struct Tab1Update {
    raw: Vec<u8>,
    rd_cnt: u16,
    new_cnt: u16,
}

fn verify_tab1_refs(e0: &E0Buf, tab1_addr: u32, cnt: u16) -> Result<(), String> {
    if e0.dev.tab1_base_ptrs[1..]
        .iter()
        .any(|&p| e0.u32(p).ok() != Some(tab1_addr))
    {
        return Err("Entry 0 Table 1 pointer mismatch.".into());
    }
    if e0.u32(e0.dev.tab1_end_ptr)? != tab1_addr + 12 * u32::from(cnt) {
        return Err("Entry 0 Table 1 end pointer mismatch.".into());
    }
    let bad_m1 = e0.dev.tab1_cnt_m1_insns.iter().any(|&i| {
        e0.read(i, 4)
            .and_then(decode_thumb_movw)
            .map(|(_, c)| c)
            .ok()
            != Some(cnt - 1)
    });
    if bad_m1 {
        return Err("Entry 0 Table 1 count-1 mismatch.".into());
    }
    Ok(())
}

fn extend_tab1(e0: &E0Buf, req: &E0AddReq<'_>) -> Result<Tab1Update, String> {
    let tab1_addr = e0.u32(e0.dev.tab1_base_ptrs[0])?;
    let (rd_cnt, cnt) = decode_thumb_movw(e0.read(e0.dev.tab1_cnt_insn, 4)?)?;
    verify_tab1_refs(e0, tab1_addr, cnt)?;
    let mut raw = e0.read(tab1_addr, 12 * usize::from(cnt))?.to_vec();
    validate_tab1_rows(&raw, cnt, req)?;
    raw.extend_from_slice(&req.new_name_idx.to_le_bytes());
    raw.extend_from_slice(&(req.preset_id as u16).to_le_bytes());
    raw.extend_from_slice(&0u16.to_le_bytes());
    raw.extend_from_slice(&req.dsp_cost.to_le_bytes());
    Ok(Tab1Update {
        raw,
        rd_cnt,
        new_cnt: cnt + 1,
    })
}

fn validate_tab1_rows(raw: &[u8], cnt: u16, req: &E0AddReq<'_>) -> Result<(), String> {
    let mut used_pids = BTreeSet::new();
    let mut found_src = false;
    for i in 0..usize::from(cnt) {
        let m_idx = le32(raw, 12 * i);
        let pid = u16::from_le_bytes([raw[12 * i + 4], raw[12 * i + 5]]) as u32;
        used_pids.insert(pid);
        if m_idx == req.new_name_idx {
            return Err("Entry 0 Table 1 already has new_name_idx.".into());
        }
        found_src |= m_idx == req.src_name_idx;
    }
    if !found_src {
        return Err("Source model not found in Entry 0 Table 1.".into());
    }
    if req.preset_id == 0 || req.preset_id > 832 || used_pids.contains(&req.preset_id) {
        return Err(format!(
            "Invalid or already-used preset ID {}.",
            req.preset_id
        ));
    }
    Ok(())
}

struct Tab2Update {
    raw: Vec<u8>,
    rd_cnt: u16,
    new_cnt: u16,
}

fn extend_tab2(e0: &E0Buf, req: &E0AddReq<'_>) -> Result<Tab2Update, String> {
    let tab2_addr = e0.u32(e0.dev.tab2_base_ptr)?;
    if e0.u32(e0.dev.tab2_p5_ptr)? != tab2_addr + 5 {
        return Err("Entry 0 Table 2 +5 pointer mismatch.".into());
    }
    let (rd_cnt, cnt) = decode_thumb_movw(e0.read(e0.dev.tab2_cnt_insn, 4)?)?;
    let mut raw = e0.read(tab2_addr, 44 * usize::from(cnt))?.to_vec();
    let mut src_row = (0..usize::from(cnt))
        .map(|i| &raw[44 * i..44 * (i + 1)])
        .find(|row| le32(row, 0) == req.src_name_idx)
        .ok_or_else(|| "Source model not found in Entry 0 Table 2.".to_string())?
        .to_vec();
    let mut sname = latin1_encode(req.short_name);
    sname.truncate(16);
    sname.resize(16, 0);
    put_le32(&mut src_row, 0, req.new_name_idx);
    src_row[4..20].copy_from_slice(&sname);
    put_le32(&mut src_row, 24, req.n_params);
    put_le32(&mut src_row, 28, req.n_params);
    put_le32(&mut src_row, 32, req.n_params);
    put_le32(&mut src_row, 36, 0);
    put_le32(&mut src_row, 40, 0);
    raw.extend_from_slice(&src_row);
    Ok(Tab2Update {
        raw,
        rd_cnt,
        new_cnt: cnt + 1,
    })
}

fn match_blist_item(lraw: &[u8], dname: &[u8], req: &E0AddReq<'_>) -> Option<(Vec<u8>, i32)> {
    for k in 0..lraw.len() / 48 {
        let item = &lraw[48 * k..48 * (k + 1)];
        if le32(item, 4) != req.src_name_idx {
            continue;
        }
        let c_idx = le32(item, 8) as i32;
        let u12 = u16::from_le_bytes([item[12], item[13]]);
        let new_u12 = if c_idx == -1 {
            req.preset_id as u16
        } else {
            u12
        };
        let mut m_item = item.to_vec();
        put_le32(&mut m_item, 4, req.new_name_idx);
        m_item[12..14].copy_from_slice(&new_u12.to_le_bytes());
        m_item[14..40].copy_from_slice(dname);
        put_le32(&mut m_item, 40, 1);
        put_le32(&mut m_item, 44, 0);
        return Some((m_item, c_idx));
    }
    None
}

type BlistUpdates = Vec<(u32, u32, Vec<u8>)>;

fn collect_blist_updates(
    e0: &E0Buf,
    req: &E0AddReq<'_>,
) -> Result<(BlistUpdates, Vec<u8>), String> {
    let mut dname = latin1_encode(req.display_name);
    dname.truncate(25);
    dname.resize(26, 0);
    let mut reloc = Vec::new();
    let mut btype_folder = None;
    for idx in 0..E0_BLIST_SLOTS as u32 {
        let lptr = e0.u32(e0.dev.blist_ptr_tab + 4 * idx)?;
        let lcnt = e0.u32(e0.dev.blist_cnt_tab + 4 * idx)?;
        if lptr == 0 || lcnt == 0 {
            continue;
        }
        let mut lraw = e0.read(lptr, 48 * lcnt as usize)?.to_vec();
        let Some((m_item, c_idx)) = match_blist_item(&lraw, &dname, req) else {
            continue;
        };
        if idx / 4 != req.folder.0 {
            lraw.extend_from_slice(&m_item);
            reloc.push((idx, lcnt + 1, lraw));
        } else if btype_folder.is_none() && c_idx == -1 {
            btype_folder = Some(m_item);
        }
    }
    let folder_item = btype_folder
        .ok_or_else(|| "Source model not found in target browser category.".to_string())?;
    Ok((reloc, folder_item))
}

fn attach_studio_folder(
    e0: &mut E0Buf,
    reloc: &mut BlistUpdates,
    folder_spec: ((u32, &str), Vec<u8>),
) -> Result<(), String> {
    let ((cat, fname), folder_item) = folder_spec;
    let nsub = e0.u32(e0.dev.subcat_cnt + 4 * cat)?;
    let mut fbytes = latin1_encode(fname);
    fbytes.truncate(25);
    fbytes.resize(26, 0);
    let existing = (0..nsub).find(|&s| {
        e0.read(e0.dev.subcat_names + 104 * cat + 26 * s, 26)
            .is_ok_and(|b| b == fbytes.as_slice())
    });
    if let Some(sub) = existing {
        let idx = 4 * cat + sub;
        let lptr = e0.u32(e0.dev.blist_ptr_tab + 4 * idx)?;
        let lcnt = e0.u32(e0.dev.blist_cnt_tab + 4 * idx)?;
        let mut lraw = e0.read(lptr, 48 * lcnt as usize)?.to_vec();
        lraw.extend_from_slice(&folder_item);
        reloc.push((idx, lcnt + 1, lraw));
        return Ok(());
    }
    if nsub >= 4 || e0.u32(e0.dev.blist_ptr_tab + 4 * (4 * cat + nsub))? != 0 {
        return Err(format!("Category {cat} has no free browser folder."));
    }
    e0.write(e0.dev.subcat_cnt + 4 * cat, &(nsub + 1).to_le_bytes())?;
    e0.write(e0.dev.subcat_names + 104 * cat + 26 * nsub, &fbytes)?;
    reloc.push((4 * cat + nsub, 1, folder_item));
    Ok(())
}

fn patch_e0_pointers(
    e0: &mut E0Buf,
    t1: (&Tab1Update, u32),
    t2: (&Tab2Update, u32),
) -> Result<(), String> {
    let (tab1, new_tab1_addr) = t1;
    let (tab2, new_tab2_addr) = t2;
    for pva in e0.dev.tab1_base_ptrs {
        e0.write(pva, &new_tab1_addr.to_le_bytes())?;
    }
    let t1_end = new_tab1_addr + tab1.raw.len() as u32;
    e0.write(e0.dev.tab1_end_ptr, &t1_end.to_le_bytes())?;
    e0.write(
        e0.dev.tab1_cnt_insn,
        &encode_thumb_movw(tab1.rd_cnt, tab1.new_cnt),
    )?;
    for iva in e0.dev.tab1_cnt_m1_insns {
        let (rd_i, _) = decode_thumb_movw(e0.read(iva, 4)?)?;
        e0.write(iva, &encode_thumb_movw(rd_i, tab1.new_cnt - 1))?;
    }
    e0.write(e0.dev.tab2_base_ptr, &new_tab2_addr.to_le_bytes())?;
    e0.write(e0.dev.tab2_p5_ptr, &(new_tab2_addr + 5).to_le_bytes())?;
    e0.write(
        e0.dev.tab2_cnt_insn,
        &encode_thumb_movw(tab2.rd_cnt, tab2.new_cnt),
    )
}

pub fn add_model_entry0(e0_in: &[u8], req: &E0AddReq<'_>) -> Result<Vec<u8>, String> {
    let mut e0 = E0Buf::from_slice(e0_in)?;
    let tab1 = extend_tab1(&e0, req)?;
    let tab2 = extend_tab2(&e0, req)?;
    let (mut reloc, folder_item) = collect_blist_updates(&e0, req)?;
    attach_studio_folder(&mut e0, &mut reloc, (req.folder, folder_item))?;

    let s6 = e0.segs[6];
    let cur_va = s6.dst + s6.slen as u32;
    let mut appended = Vec::new();
    let new_tab1_addr = cur_va;
    appended.extend_from_slice(&tab1.raw);
    let new_tab2_addr = cur_va + appended.len() as u32;
    appended.extend_from_slice(&tab2.raw);
    let mut blist_addrs = Vec::new();
    for (idx, new_cnt, lbytes) in reloc {
        let l_va = cur_va + appended.len() as u32;
        appended.extend_from_slice(&lbytes);
        blist_addrs.push((idx, new_cnt, l_va));
    }

    patch_e0_pointers(&mut e0, (&tab1, new_tab1_addr), (&tab2, new_tab2_addr))?;
    for (idx, new_cnt, l_va) in blist_addrs {
        e0.write(e0.dev.blist_ptr_tab + 4 * idx, &l_va.to_le_bytes())?;
        e0.write(e0.dev.blist_cnt_tab + 4 * idx, &new_cnt.to_le_bytes())?;
    }

    let new_s6_slen = s6.slen + appended.len();
    let new_s6_next_off = s6.poff + new_s6_slen;
    let mut out_e0 = e0.buf[..s6.next_off].to_vec();
    out_e0.extend_from_slice(&appended);
    let pad = (4 - (out_e0.len() % 4)) % 4;
    out_e0.resize(out_e0.len() + pad, 0);
    put_le32(&mut out_e0, s6.hdr_off, new_s6_slen as u32);
    put_le32(&mut out_e0, s6.hdr_off + 4, s6.dst);
    put_le32(&mut out_e0, s6.hdr_off + 8, new_s6_next_off as u32);
    let out_len = out_e0.len() as u32;
    put_le32(&mut out_e0, 4, out_len);
    let out_e0 = fix_internal_crcs(&out_e0);
    if out_e0.len() > E0_MAX {
        return Err(format!(
            "Entry 0 grew to {:#x}, exceeding partition {E0_MAX:#x}.",
            out_e0.len()
        ));
    }
    Ok(out_e0)
}
