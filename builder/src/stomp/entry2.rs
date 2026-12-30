// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! HX Stomp Entry 2 (SHARC ADSP-21469 LDR boot stream) patcher.

use super::hxf::crc32;
use super::patch::{le_bytes_from_u32, u32_vec_from_le, E2_MAX};
use std::collections::BTreeSet;

const SHARC_BLOB0_MAX_WORDS: u32 = 0x0008_ee00;
const SHARC_HEAP6_BASE: u32 = 0x0030_d100;
const SHARC_HEAP6_END: u32 = 0x0032_4497;
const BLOB0_STOCK_CRC32: u32 = 0xf49e_d5fc;
const BLOB0_EXPANDED_CRC32: u32 = 0xd86e_63e8;
const HEAP6_STOCK_CRC32: u32 = 0xba66_2816;
const HEAP6_MID_CRC32: u32 = 0x8895_9780;
const HEAP6_EXPANDED_CRC32: u32 = 0x9d15_9c12;

fn ldr_nwords(tag: u32, cnt: u32) -> usize {
    match tag {
        5 => (((cnt + 1) & !1) * 3 / 2) as usize,
        4 | 10 | 9 => cnt as usize,
        3 => cnt.div_ceil(2) as usize,
        6 => (cnt * 2) as usize,
        0 => 384,
        _ => 0,
    }
}

pub fn scan_e2_hooked(e2_raw: &[u8]) -> BTreeSet<u32> {
    let w = u32_vec_from_le(e2_raw);
    let mut hooked = BTreeSet::new();
    let mut i = 384usize;
    while i + 3 <= w.len() {
        let tag = w[i];
        let cnt = w[i + 1];
        let addr = w[i + 2];
        if tag == 0 {
            break;
        }
        if tag == 4 && cnt == 8 && (0x200000..0x200610).contains(&addr) {
            hooked.insert(addr);
        }
        i += 3 + ldr_nwords(tag, cnt);
    }
    hooked
}

fn crc32_words(words: &[u32]) -> u32 {
    let mut buf = Vec::with_capacity(words.len() * 4);
    for &w in words {
        buf.extend_from_slice(&w.to_le_bytes());
    }
    crc32(&buf)
}

/// Patch the 32-bit immediate field of a 48-bit SHARC immediate-load instruction stored across two
/// consecutive 32-bit words (ADSP-2146x Programming Reference), preserving the existing opcode bits.
fn patch_sharc_imm32(hi_word: &mut u32, lo_word: &mut u32, imm: u32) {
    *hi_word = (*hi_word & 0xFFFF_0000) | (imm >> 16);
    *lo_word = ((imm & 0xFFFF) << 16) | (*lo_word & 0x0000_FFFF);
}

pub fn expand_sharc_blob0_buffer(e2_raw: &[u8]) -> Result<Vec<u8>, String> {
    let mut w = u32_vec_from_le(e2_raw);
    if w.len() <= 41976 {
        return Err("Entry 2 too short for Blob 0 buffer expansion.".into());
    }
    let pair_crc = crc32_words(&[w[37192], w[37193]]);
    if pair_crc != BLOB0_STOCK_CRC32 && pair_crc != BLOB0_EXPANDED_CRC32 {
        return Err("Unexpected Entry 2 Blob 0 buffer size words.".into());
    }
    let (mut hi, mut lo) = (w[37192], w[37193]);
    patch_sharc_imm32(&mut hi, &mut lo, SHARC_BLOB0_MAX_WORDS);
    w[37192] = hi;
    w[37193] = lo;

    let tup_crc = crc32_words(&[w[41966], w[41971], w[41975], w[41976]]);
    if tup_crc != HEAP6_STOCK_CRC32 && tup_crc != HEAP6_MID_CRC32 && tup_crc != HEAP6_EXPANDED_CRC32
    {
        return Err("Unexpected Entry 2 Heap 6 words.".into());
    }
    w[41966] = SHARC_HEAP6_BASE;
    w[41971] = SHARC_HEAP6_END;
    let (mut hhi, mut hlo) = (w[41975], w[41976]);
    patch_sharc_imm32(&mut hhi, &mut hlo, SHARC_HEAP6_BASE);
    w[41975] = hhi;
    w[41976] = hlo;
    Ok(le_bytes_from_u32(&w))
}

pub fn inject_sharc_ldr_blocks(e2_raw: &[u8], new_blocks: &[u32]) -> Result<Vec<u8>, String> {
    let w = u32_vec_from_le(e2_raw);
    let mut i = 384usize;
    let mut final_init = None;
    while i + 3 <= w.len() {
        let tag = w[i];
        let cnt = w[i + 1];
        if tag > 12 {
            return Err(format!("Entry 2 LDR desync at word {i}: tag={tag:#x}."));
        }
        if tag == 0 {
            final_init = Some(i);
            break;
        }
        i += 3 + ldr_nwords(tag, cnt);
    }
    let idx = final_init.ok_or_else(|| "Entry 2 FINAL_INIT (tag=0) not found.".to_string())?;
    let mut out = Vec::with_capacity(w.len() + new_blocks.len());
    out.extend_from_slice(&w[..idx]);
    out.extend_from_slice(new_blocks);
    out.extend_from_slice(&w[idx..]);
    if out.len() * 4 > E2_MAX {
        return Err(format!(
            "Entry 2 grew to {} B, exceeding 512 KiB limit ({E2_MAX} B).",
            out.len() * 4
        ));
    }
    Ok(le_bytes_from_u32(&out))
}
