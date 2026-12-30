// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! HX Stomp Entry 4 (SHARC audio graph & parameter-map blobs) validator and patcher.

use super::entry3::E3Param;
use super::params::StudioParam;
use super::patch::{le_bytes_from_u32, u32_vec_from_le, E4_MAX};
use std::collections::BTreeSet;

const SHARC_BLOB0_BASE: u32 = 0x21c400;
const SHARC_BLOB0_MAX_WORDS: usize = 0x0008_ee00;

pub fn stock_prims_in_use(e4: &[u8]) -> BTreeSet<u32> {
    let w = u32_vec_from_le(e4);
    let dir_off = w[3] as usize;
    let ln = w[dir_off] as usize;
    let off = w[dir_off + 1] as usize;
    let b0 = &w[off..off + ln];
    let mut used = BTreeSet::new();
    let roff = b0[0x0b] as usize;
    for k in 0..b0[0x0a] as usize {
        used.insert(b0[roff + 20 * k + 6]);
    }
    let ct = b0[0x10] as usize;
    for c in 0..b0[0x0f] as usize {
        let mcnt = b0[ct + 7 * c + 2] as usize;
        let moff = b0[ct + 7 * c + 3] as usize;
        for k in 0..mcnt {
            used.insert(b0[moff + 20 * k + 6]);
        }
    }
    used
}

fn rel_off(addr: u32) -> usize {
    (addr - SHARC_BLOB0_BASE) as usize
}

fn check_member_conns(
    w: &mut [u32],
    cbase: usize,
    info: (usize, &str, usize),
) -> Result<(), String> {
    let (k, where_s, m) = info;
    let size = w.len();
    for j in 0..k {
        let c = cbase + 3 * j;
        if ((w[c] & !1) as usize) + (w[c + 1] as usize) > size {
            return Err(format!("{where_s} member {m} connection {j} past end."));
        }
        w[c + 1] += SHARC_BLOB0_BASE;
    }
    Ok(())
}

fn check_blob0_member(w: &mut [u32], r: usize, tag: (&str, usize)) -> Result<(), String> {
    let size = w.len();
    let (where_s, m) = tag;
    for (ln, off_i) in [(w[r + 7], 8), (w[r + 9], 10), (2 * w[r + 11], 12)] {
        if (w[r + off_i] as usize) + (ln as usize) > size {
            return Err(format!("{where_s} member {m}: field {off_i} past end."));
        }
        w[r + off_i] += SHARC_BLOB0_BASE;
    }
    let k = (w[r + 1] >> 1) as usize;
    if 3 * k + (w[r + 2] as usize) > size {
        return Err(format!("{where_s} member {m}: connection list past end."));
    }
    w[r + 2] += SHARC_BLOB0_BASE;
    check_member_conns(w, rel_off(w[r + 2]), (k, where_s, m))
}

fn check_blob0_members(w: &mut [u32], tab: u32, info: (usize, &str)) -> Result<(), String> {
    let (n, where_s) = info;
    let base = rel_off(tab);
    for m in 0..n {
        check_blob0_member(w, base + 20 * m, (where_s, m))?;
    }
    Ok(())
}

fn check_blob0_composites(w: &mut [u32], ctab: u32, ncomp: usize) -> Result<(), String> {
    let size = w.len();
    for i in 0..ncomp {
        let h = rel_off(ctab) + 7 * i;
        let mcnt = w[h + 2] as usize;
        if 20 * mcnt + (w[h + 3] as usize) > size {
            return Err(format!(
                "Blob 0 composite {:#x} members past end.",
                0x600000 + i
            ));
        }
        w[h + 3] += SHARC_BLOB0_BASE;
        let mtab = w[h + 3];
        check_blob0_members(w, mtab, (mcnt, "composite"))?;
        if 4 * (w[h + 4] as usize) + (w[h + 5] as usize) > size {
            return Err(format!(
                "Blob 0 composite {:#x} ports past end.",
                0x600000 + i
            ));
        }
        w[h + 5] += SHARC_BLOB0_BASE;
    }
    Ok(())
}

fn sharc_blob0_check(b0: &[u32], max_words: usize) -> Result<(), String> {
    if b0.len() > max_words {
        return Err(format!(
            "Blob 0 is {:#x} words, exceeding SHARC buffer {max_words:#x}.",
            b0.len()
        ));
    }
    let mut w = b0.to_vec();
    let size = w.len();
    if (w[1] as usize) + (w[2] as usize) > size {
        return Err("Blob 0 header field 2 past end.".into());
    }
    w[2] += SHARC_BLOB0_BASE;
    if 7 * (w[0x0f] as usize) + (w[0x10] as usize) > size {
        return Err("Blob 0 composite table past end.".into());
    }
    w[0x10] += SHARC_BLOB0_BASE;
    if 20 * (w[0x0a] as usize) + (w[0x0b] as usize) > size {
        return Err("Blob 0 root member table past end.".into());
    }
    w[0x0b] += SHARC_BLOB0_BASE;
    let rtab = w[0x0b];
    let rcnt = w[0x0a] as usize;
    check_blob0_members(&mut w, rtab, (rcnt, "root"))?;
    if 4 * (w[0x0c] as usize) + (w[0x0d] as usize) > size {
        return Err("Blob 0 field 0xd past end.".into());
    }
    w[0x0d] += SHARC_BLOB0_BASE;
    let ctab = w[0x10];
    let ncomp = w[0x0f] as usize;
    check_blob0_composites(&mut w, ctab, ncomp)
}

fn shift_checked(val: u32, span: (usize, usize, i64), msg: &str) -> Result<u32, String> {
    let (lo, hi, delta) = span;
    let v = val as usize;
    if v < lo || v > hi {
        return Err(msg.into());
    }
    Ok((v as i64 + delta) as u32)
}

fn relocate_composite_member(
    slice_w: &mut [u32],
    rbase: usize,
    span: (usize, usize, i64),
) -> Result<(), String> {
    let c_rel = (slice_w[rbase + 2] as usize) - span.0;
    for j in 0..(slice_w[rbase + 1] >> 1) as usize {
        let idx = c_rel + 3 * j + 1;
        slice_w[idx] = shift_checked(
            slice_w[idx],
            span,
            "Composite connection offset out of range.",
        )?;
    }
    for col in [2, 8, 10, 12] {
        slice_w[rbase + col] = shift_checked(
            slice_w[rbase + col],
            span,
            "Composite member offset out of range.",
        )?;
    }
    Ok(())
}

fn clone_composite_in_blob0(b0_in: &[u32], src_comp_id: u32) -> Result<(Vec<u32>, u32), String> {
    let mut b0 = b0_in.to_vec();
    let n_comp = b0[0x0f] as usize;
    let ctab = b0[0x10] as usize;
    let src_idx = (src_comp_id - 0x600000) as usize;
    if src_idx >= n_comp {
        return Err(format!("Invalid source composite {src_comp_id:#x}."));
    }
    let src_hdr = b0[ctab + 7 * src_idx..ctab + 7 * (src_idx + 1)].to_vec();
    let src_start = src_hdr[3] as usize;
    let src_end = (src_hdr[5] + 4 * src_hdr[4]) as usize;
    let new_ctab = b0.len();
    let delta = (new_ctab + 7 * (n_comp + 1)) as i64 - src_start as i64;

    let mut slice_w = b0[src_start..src_end].to_vec();
    for m in 0..src_hdr[2] as usize {
        relocate_composite_member(&mut slice_w, 20 * m, (src_start, src_end, delta))?;
    }
    let new_hdr = [
        src_hdr[0],
        src_hdr[1],
        src_hdr[2],
        (src_hdr[3] as i64 + delta) as u32,
        src_hdr[4],
        (src_hdr[5] as i64 + delta) as u32,
        src_hdr[6],
    ];
    let old_ctab = b0[ctab..ctab + 7 * n_comp].to_vec();
    b0.extend_from_slice(&old_ctab);
    b0.extend_from_slice(&new_hdr);
    b0.extend_from_slice(&slice_w);
    b0[0x0f] = (n_comp + 1) as u32;
    b0[0x10] = new_ctab as u32;
    sharc_blob0_check(&b0, SHARC_BLOB0_MAX_WORDS)?;
    Ok((b0, 0x600000 + n_comp as u32))
}

pub struct E4AddReq<'a> {
    pub src_blob_index: usize,
    pub params: &'a [StudioParam],
    pub prim_id: u32,
    pub dm_words: u32,
    pub pm_words: u32,
    pub sdram_words: u32,
}

fn check_host_budget(req: &E4AddReq<'_>) -> Result<(), String> {
    if req.dm_words > 0x38b || req.pm_words > 0x14e || req.sdram_words > 0x60400 {
        return Err("Instance DM/PM/SDRAM exceeds mono FX budget.".into());
    }
    Ok(())
}

fn fx_host_member(b0: &mut [u32], comp_id: u32, req: &E4AddReq<'_>) -> Result<(), String> {
    let ct = b0[0x10] as usize;
    let base = ct + 7 * ((comp_id - 0x600000) as usize);
    let n_mem = b0[base + 2];
    if n_mem != 3 {
        return Err(format!(
            "Composite {comp_id:#x} has {n_mem} members; expected 3."
        ));
    }
    let r = (b0[base + 3] as usize) + 20;
    let prim_ok = b0[r + 6] < 0x600000 && b0[r + 1] == 0;
    let io_ok = b0[r + 7] == 1 && b0[r + 9] == 1;
    if !prim_ok || !io_ok {
        return Err("FX host member 1 is not a 1-in/1-out primitive.".into());
    }
    check_host_budget(req)?;
    b0[r + 6] = req.prim_id;
    b0[r + 11] = 0;
    b0[r + 15..r + 20].fill(0);
    b0[r + 13] = req.dm_words;
    b0[r + 14] = req.pm_words;
    b0[r + 15] = req.sdram_words;
    Ok(())
}

fn append_pm_indices(pm: &mut Vec<u32>, params: &[StudioParam]) {
    let n = params.len() as u32;
    for k in 0..n {
        pm.extend_from_slice(&[k, n + k, 0, 0]);
    }
    let mut by_slot: Vec<(usize, &StudioParam)> = params.iter().enumerate().collect();
    by_slot.sort_by_key(|(_, p)| p.slot);
    for (k, p) in by_slot {
        pm.extend_from_slice(&[k as u32, k as u32, p.slot, 0]);
    }
    for k in 0..n {
        pm.extend_from_slice(&[k, k, k, 0]);
    }
}

fn build_pm_table(params: &[StudioParam]) -> (Vec<u32>, u32) {
    let n = params.len() as u32;
    let a_off = 0x18u32;
    let data_off = a_off + 20 * n;
    let c_off = data_off + 3 * n;
    let d_off = c_off + 4 * n;
    let e_off = d_off + 4 * n;
    let end = e_off + 4 * n;
    let mut pm = Vec::with_capacity(end as usize);
    pm.extend_from_slice(&[a_off, 0, c_off, 0, c_off, 0, d_off, 0, e_off, 0, end, 0]);
    pm.extend_from_slice(&[5 * n, 2 * n, 3 * n, 3 * n, n, n, 2 * n, 0, n, n, n, 0]);
    for (k, p) in params.iter().enumerate() {
        pm.extend_from_slice(&[data_off, 0, k as u32, p.op, 1, 2, 0, 0, 1, 0]);
    }
    for k in 0..n {
        pm.extend_from_slice(&[data_off + 3 * k, 0, n + k, 1, 0, 3, 3, 3, 0, 0]);
    }
    for p in params {
        pm.extend_from_slice(&[0x0e, p.pid, 1]);
    }
    append_pm_indices(&mut pm, params);
    debug_assert_eq!(pm.len(), end as usize);
    (pm, data_off)
}

fn nam_host_blob(comp_id: u32, params: &[StudioParam]) -> Vec<u32> {
    let n = params.len() as u32;
    let (pm, data_off) = build_pm_table(params);
    let v0 = 0x10u32;
    let tree = v0 + 4 * n;
    let pmo = tree + 4;
    let pin = pmo + pm.len() as u32;
    let ini = pin + 8 * n;
    let sub = ini + 6 * n;

    let mut b = Vec::with_capacity(sub as usize);
    b.extend_from_slice(&[
        3,
        2,
        tree,
        1,
        ini,
        3 * n,
        pmo,
        pm.len() as u32,
        sub,
        0,
        pin,
        2 * n,
    ]);
    b.extend_from_slice(&[1, 0, 1, 2]);
    for p in params.iter().chain(params.iter()) {
        b.extend_from_slice(&[1, p.default_word]);
    }
    b.extend_from_slice(&[0, comp_id, 0, 0]);
    b.extend_from_slice(&pm);
    for (k, p) in params.iter().enumerate() {
        b.extend_from_slice(&[0x0c, p.slot, v0 + 2 * k as u32, 1]);
    }
    for (k, p) in params.iter().enumerate() {
        b.extend_from_slice(&[0x0e, p.pid, v0 + 2 * (n + k as u32), 2]);
    }
    for k in 0..n {
        b.extend_from_slice(&[1, pmo + data_off + 3 * k]);
    }
    for k in 0..2 * n {
        b.extend_from_slice(&[1, pin + 4 * k]);
    }
    debug_assert_eq!(b.len(), sub as usize);
    b
}

fn validate_e4_header(w4: &[u32], src_blob_index: usize) -> Result<(usize, usize), String> {
    let bad_hdr = w4.len() < 6 || w4[0] != 0x2826_7e5e || w4[1] != 4;
    if bad_hdr || w4[5] as usize != w4.len() {
        return Err("Invalid Entry 4 header.".into());
    }
    let nblobs = w4[2] as usize;
    if src_blob_index >= nblobs {
        return Err("Entry 4 source blob index out of range.".into());
    }
    Ok((nblobs, w4[3] as usize))
}

fn repack_e4(
    w4: &mut Vec<u32>,
    mut dir_pairs: Vec<(u32, u32)>,
    payload: (Vec<u32>, Vec<Vec<u32>>, usize),
) -> Result<Vec<u8>, String> {
    let (b0_words, added_blobs, dir_off) = payload;
    let new_nblobs = dir_pairs.len() + 1;
    if dir_off > 6 {
        w4.truncate(dir_off);
    }
    let new_dir_off = w4.len();
    let mut cur_end = (new_dir_off + 2 * new_nblobs) as u32;
    dir_pairs[0] = (b0_words.len() as u32, cur_end);
    w4[4] = cur_end;
    cur_end += b0_words.len() as u32;

    dir_pairs.truncate(864);
    for ab in &added_blobs {
        dir_pairs.push((ab.len() as u32, cur_end));
        cur_end += ab.len() as u32;
    }
    for (ln, off) in dir_pairs {
        w4.push(ln);
        w4.push(off);
    }
    w4.extend_from_slice(&b0_words);
    for ab in &added_blobs {
        w4.extend_from_slice(ab);
    }
    w4[2] = new_nblobs as u32;
    w4[3] = new_dir_off as u32;
    w4[5] = w4.len() as u32;
    let out = le_bytes_from_u32(w4);
    if out.len() > E4_MAX {
        return Err(format!(
            "Entry 4 grew to {:#x}, exceeding partition {E4_MAX:#x}.",
            out.len()
        ));
    }
    Ok(out)
}

pub fn add_model_entry4(e4: &[u8], req: &E4AddReq<'_>) -> Result<(Vec<u8>, u32, u32), String> {
    let mut w4 = u32_vec_from_le(e4);
    let (nblobs, dir_off) = validate_e4_header(&w4, req.src_blob_index)?;
    let dir_pairs: Vec<(u32, u32)> = (0..nblobs)
        .map(|k| (w4[dir_off + 2 * k], w4[dir_off + 2 * k + 1]))
        .collect();
    let (src_ln, src_off) = dir_pairs[req.src_blob_index];
    let src_blob = &w4[src_off as usize..(src_off + src_ln) as usize];
    let src_comp_id = src_blob[src_blob[2] as usize + 1];
    if src_comp_id != 0x6000e0 {
        return Err(format!("Unexpected FX host composite {src_comp_id:#x}."));
    }
    let (b0_ln, b0_off) = dir_pairs[0];
    let b0_orig = &w4[b0_off as usize..(b0_off + b0_ln) as usize];
    let mut added_blobs: Vec<Vec<u32>> = dir_pairs[864..]
        .iter()
        .map(|&(ln, off)| w4[off as usize..(off + ln) as usize].to_vec())
        .collect();

    let (mut b0_words, new_comp_id) = clone_composite_in_blob0(b0_orig, src_comp_id)?;
    fx_host_member(&mut b0_words, new_comp_id, req)?;
    sharc_blob0_check(&b0_words, SHARC_BLOB0_MAX_WORDS)?;
    added_blobs.push(nam_host_blob(new_comp_id, req.params));

    let out = repack_e4(&mut w4, dir_pairs, (b0_words, added_blobs, dir_off))?;
    Ok((out, nblobs as u32, new_comp_id))
}

pub fn pmap_slots_without_param(e4: &[u8], blob_index: usize, params: &[E3Param]) -> Vec<u32> {
    let w4 = u32_vec_from_le(e4);
    let d = w4[3] as usize;
    let ln = w4[d + 2 * blob_index] as usize;
    let off = w4[d + 2 * blob_index + 1] as usize;
    let bw = &w4[off..off + ln];
    if bw.len() < 12 || bw[0] != 3 {
        return Vec::new();
    }
    let po = bw[6] as usize;
    let t3 = bw[po + 6] as usize;
    let t4 = bw[po + 8] as usize;
    let have: BTreeSet<u32> = params.iter().map(|p| p.slot).collect();
    let mut missing = BTreeSet::new();
    for j in 0..(t4 - t3) / 4 {
        let s = bw[po + t3 + 4 * j + 2];
        if !have.contains(&s) {
            missing.insert(s);
        }
    }
    missing.into_iter().collect()
}
