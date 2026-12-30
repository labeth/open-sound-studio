// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/hxf_ram.py (Copyright (C) 2026 Derek Bui, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! RAM-run layout planner (`writes = "ram"`, writing nothing to eMMC) producing the exact
//! SDRAM regions, boot descriptor, and eMMC stock CRC checks sent over WebUSB.

use super::hxf::{crc32, le32, put_le32};
use serde::Serialize;

const SECTOR: usize = 512;
const RB_HOOK_BASE: u32 = 0x2900_0000;
const RB_STAGE_BASE: u32 = 0x29E0_0000;
const RB_DESC: u32 = 0x29EF_F000;
const RB_FREE_END: u32 = 0x29F0_0000;
const DESC_MAGIC: u32 = 0x4742_5852;
const MAX_COPIES: usize = 16;

const HOOK_MAGIC: u32 = 0x4842_5852;
const H_READ: usize = 0x08;
const H_WRITE: usize = 0x0C;
const H_CARD: usize = 0x10;
const H_RCONT: usize = 0x14;
const H_WCONT: usize = 0x18;
const H_TABLE: usize = 0x1C;
const H_MODE: usize = 0x20;
const H_PSLOTS: usize = 0x24;
const H_PDATA: usize = 0x28;
const H_PSECT: usize = 0x2C;

const APP_MAGIC: u32 = 0x230B_0C5E;
const APP_MAX: usize = 0x40_0000;
const ALLOWED: &[(u32, u32)] = &[
    (0x1000_0000, 0x1002_0000),
    (0x1008_0000, 0x1009_2000),
    (0x2000_0000, 0x2001_0000),
    (0x2800_0000, 0x29F0_0000),
];

const PART_START: [u32; 15] = [
    0x0, 0x8001, 0x8802, 0x8c03, 0x940c, 0x11005, 0x11406, 0x19407, 0x19c08, 0x11f753, 0x120956,
    0x1209f7, 0x120a98, 0x1a14da, 0x222856,
];

const PROLOGUE_LEN: usize = 10;
/// CRC-32 of the expected 10-byte 3.80.0 eMMC block-I/O function prologue (checked by hash, no vendor bytes stored).
const PROLOGUE_CRC32: u32 = 0x666d_b112;

const RAMBOOT_HOOK_BIN: &[u8] = include_bytes!("assets/ramboot-hook.bin");

struct AppInfo {
    unit: &'static str,
    read_fn: u32,
    read_lit: u32,
    write_fn: u32,
    write_lit: u32,
    card: u32,
}

fn app_of(e0: &[u8]) -> Option<AppInfo> {
    if e0.len() < 0x34 {
        return None;
    }
    let size = le32(e0, 4) as usize;
    if size < 0x34 || size > e0.len() {
        return None;
    }
    match crc32(&e0[0x34..size]) {
        0x2B81_E740 => Some(AppInfo {
            unit: "HX Stomp",
            read_fn: 0x28da_5354,
            read_lit: 0x28da_555c,
            write_fn: 0x28da_5708,
            write_lit: 0x28da_5910,
            card: 0x281d_0eac,
        }),
        0xF8CD_14D3 => Some(AppInfo {
            unit: "HX Stomp XL",
            read_fn: 0x28da_82d4,
            read_lit: 0x28da_84dc,
            write_fn: 0x28da_8688,
            write_lit: 0x28da_8890,
            card: 0x281d_211c,
        }),
        _ => None,
    }
}

type AppSegs = Vec<(u32, Vec<u8>)>;

fn app_segments(e0: &[u8]) -> Result<(AppSegs, u32), String> {
    if e0.len() < 0x34 {
        return Err("Entry 0 is too short.".into());
    }
    let magic = le32(e0, 0);
    let size = le32(e0, 4) as usize;
    let crc = le32(e0, 8);
    let kind = le32(e0, 12);
    let nseg = le32(e0, 16) as usize;
    let entry = le32(e0, 20);
    let flags = le32(e0, 32);
    if magic != APP_MAGIC || kind != 2 {
        return Err(format!("Entry 0: bad magic {magic:#x} / kind {kind}."));
    }
    if size > APP_MAX || size > e0.len() {
        return Err(format!("Entry 0: size {size:#x} exceeds {APP_MAX:#x}."));
    }
    if crc == 0 || crc32(&e0[0x34..size]) != crc {
        return Err("Entry 0: CRC does not match its header.".into());
    }
    if flags & 1 != 0 {
        return Err("Entry 0: flags bit 0 set.".into());
    }
    let mut segs = Vec::with_capacity(nseg);
    let mut off = 0x34usize;
    for _ in 0..nseg {
        if off + 12 > e0.len() {
            return Err("Entry 0: truncated segment header.".into());
        }
        let n = le32(e0, off) as usize;
        let addr = le32(e0, off + 4);
        let body_start = off + 12;
        let body_end = body_start + n;
        if body_end > e0.len() {
            return Err("Entry 0: truncated segment body.".into());
        }
        let ok = ALLOWED
            .iter()
            .any(|&(lo, hi)| lo <= addr && addr.saturating_add(n as u32) <= hi);
        if !ok {
            return Err(format!(
                "Entry 0: segment {addr:#x}+{n:#x} outside bootloader ranges."
            ));
        }
        segs.push((addr, e0[body_start..body_end].to_vec()));
        off = body_end;
    }
    let entry_even = entry & !1;
    if !segs
        .iter()
        .any(|(a, b)| *a <= entry_even && entry_even < a.saturating_add(b.len() as u32))
    {
        return Err(format!("Entry 0: entry point {entry:#x} is in no segment."));
    }
    Ok((segs, entry))
}

fn seg_read(segs: &[(u32, Vec<u8>)], addr: u32, n: usize) -> Result<&[u8], String> {
    for (a, b) in segs {
        if *a <= addr && (addr - *a) as usize + n <= b.len() {
            let start = (addr - *a) as usize;
            return Ok(&b[start..start + n]);
        }
    }
    Err(format!("{addr:#x}: not in application segments."))
}

fn seg_patch(segs: &mut [(u32, Vec<u8>)], addr: u32, data: &[u8]) -> Result<(), String> {
    for (a, b) in segs.iter_mut() {
        if *a <= addr && (addr - *a) as usize + data.len() <= b.len() {
            let start = (addr - *a) as usize;
            b[start..start + data.len()].copy_from_slice(data);
            return Ok(());
        }
    }
    Err(format!("{addr:#x}: not in application segments."))
}

pub struct RamRegion {
    pub addr: u32,
    pub label: String,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Debug, Serialize)]
pub struct RamSummary {
    pub unit: String,
    pub entry: u32,
    pub overlay_sectors: usize,
    pub runs: usize,
    pub total_bytes: usize,
    pub writes: &'static str,
}

pub struct RamPlan {
    pub regions: Vec<RamRegion>,
    /// `[first_sector, count, crc32, entry_index]` matching `hxtra/web/ramrun.js`.
    pub checks: Vec<[u32; 4]>,
    pub summary: RamSummary,
}

/// Build the exact RAM-run plan (`writes = "ram"`, `pool_sectors = 4096`) from stock and patched
/// Entries `{0, 2, 3, 4}` (all in little-endian swapped form).
pub fn plan_ram_run(
    stock_e0: &[u8],
    new_e0: &[u8],
    changed_entries: &[(usize, &[u8], &[u8])],
) -> Result<RamPlan, String> {
    let app = app_of(stock_e0).ok_or_else(|| {
        "Stock Entry 0 is not a recognized 3.80.0 HX Stomp application.".to_string()
    })?;
    let (stock_segs, _) = app_segments(stock_e0)?;
    let (mut segs, entry) = app_segments(new_e0)?;
    if stock_segs.last().map(|s| s.0) != segs.last().map(|s| s.0) {
        return Err("Patched Entry 0 does not match the stock application base.".into());
    }

    let mut hook = RAMBOOT_HOOK_BIN.to_vec();
    if hook.len() < 0x30 || le32(&hook, 0) != HOOK_MAGIC || le32(&hook, 4) != 1 {
        return Err("Embedded ramboot-hook.bin is not a version 1 hook.".into());
    }

    for (name, fn_addr, lit_addr, h_off) in [
        ("read", app.read_fn, app.read_lit, H_READ),
        ("write", app.write_fn, app.write_lit, H_WRITE),
    ] {
        if crc32(seg_read(&segs, fn_addr, PROLOGUE_LEN)?) != PROLOGUE_CRC32
            || le32(seg_read(&segs, lit_addr, 4)?, 0) != app.card
        {
            return Err(format!(
                "Application {name}_blocks at {fn_addr:#x} does not match expected 3.80.0 bytes."
            ));
        }
        let target = le32(&hook, h_off);
        let mut jump = [0u8; 8];
        jump[..4].copy_from_slice(&[0xdf, 0xf8, 0x00, 0xf0]);
        jump[4..8].copy_from_slice(&target.to_le_bytes());
        seg_patch(&mut segs, fn_addr, &jump)?;
    }

    // Build sector overlay and stock eMMC CRC checks for every changed entry (2, 3, 4).
    let mut sectors: Vec<(u32, [u8; SECTOR])> = Vec::new();
    let mut checks: Vec<[u32; 4]> = Vec::new();
    for &(idx, a, b) in changed_entries {
        if a == b {
            continue;
        }
        if idx == 1 || idx >= PART_START.len() {
            return Err(format!("Unsupported changed entry {idx} for RAM run."));
        }
        let payload_sec = PART_START[idx] + 1;
        if idx + 1 < PART_START.len() {
            let room = ((PART_START[idx + 1] - payload_sec) as usize) * SECTOR;
            if b.len() > room {
                return Err(format!(
                    "Entry {idx}: {:#x} bytes exceeds partition size {room:#x}.",
                    b.len()
                ));
            }
        }
        let mut k = 0usize;
        while k < b.len() {
            let mut sb = [0u8; SECTOR];
            let take = (b.len() - k).min(SECTOR);
            sb[..take].copy_from_slice(&b[k..k + take]);
            let differs = k + SECTOR > a.len() || a[k..k + SECTOR] != sb;
            if differs {
                sectors.push((payload_sec + (k / SECTOR) as u32, sb));
            }
            k += SECTOR;
        }
        let full = a.len() / SECTOR;
        let mut ck = 0usize;
        while ck < full {
            let c = (full - ck).min(2048);
            let slice = &a[ck * SECTOR..(ck + c) * SECTOR];
            checks.push([payload_sec + ck as u32, c as u32, crc32(slice), idx as u32]);
            ck += c;
        }
    }

    sectors.sort_by_key(|(s, _)| *s);
    let mut runs: Vec<(u32, Vec<u8>)> = Vec::new();
    for (s, d) in &sectors {
        if let Some(last) = runs.last_mut() {
            if last.0 + (last.1.len() / SECTOR) as u32 == *s {
                last.1.extend_from_slice(d);
                continue;
            }
        }
        runs.push((*s, d.to_vec()));
    }

    let pool_sectors: u32 = 4096;
    let table = RB_HOOK_BASE + (((hook.len() as u32) + 15) & !15);
    let data = (table + 4 + 12 * (runs.len() as u32) + 15) & !15;
    let mut blob = Vec::new();
    blob.extend_from_slice(&(runs.len() as u32).to_le_bytes());
    let mut at = data;
    for (s, d) in &runs {
        blob.extend_from_slice(&s.to_le_bytes());
        blob.extend_from_slice(&((d.len() / SECTOR) as u32).to_le_bytes());
        blob.extend_from_slice(&at.to_le_bytes());
        at += d.len() as u32;
    }
    blob.resize((data - table) as usize, 0);
    for (_, d) in &runs {
        blob.extend_from_slice(d);
    }
    let pslots = (at + 15) & !15;
    let pdata = (pslots + 4 * pool_sectors + (SECTOR as u32) - 1) & !((SECTOR as u32) - 1);
    let end = pdata + (SECTOR as u32) * pool_sectors;
    if end > RB_STAGE_BASE {
        return Err(format!(
            "Overlay and write pool end at {end:#x}, past {RB_STAGE_BASE:#x}."
        ));
    }

    put_le32(&mut hook, H_CARD, app.card);
    put_le32(&mut hook, H_RCONT, app.read_fn + 10 + 1);
    put_le32(&mut hook, H_WCONT, app.write_fn + 10 + 1);
    put_le32(&mut hook, H_TABLE, table);
    put_le32(&mut hook, H_MODE, 0); // RB_WRITES_RAM (default, writes nothing to eMMC)
    put_le32(&mut hook, H_PSLOTS, pslots);
    put_le32(&mut hook, H_PDATA, pdata);
    put_le32(&mut hook, H_PSECT, pool_sectors);

    let mut hook_region = hook;
    hook_region.resize((table - RB_HOOK_BASE) as usize, 0);
    hook_region.extend_from_slice(&blob);
    hook_region.resize((pdata - RB_HOOK_BASE) as usize, 0);

    let mut regions = Vec::new();
    let mut copies: Vec<(u32, u32, u32)> = Vec::new();
    let mut stage = RB_STAGE_BASE;
    for (a, mut b) in segs {
        let pad = (4 - (b.len() % 4)) % 4;
        b.resize(b.len() + pad, 0);
        if a >= 0x2800_0000 {
            if a < RB_FREE_END && a.saturating_add(b.len() as u32) > RB_HOOK_BASE {
                return Err(format!(
                    "Application segment {a:#x}+{:#x} overlaps RAM-run SDRAM.",
                    b.len()
                ));
            }
            regions.push(RamRegion {
                addr: a,
                label: format!("segment {a:#010x}"),
                bytes: b,
            });
        } else {
            let blen = b.len() as u32;
            regions.push(RamRegion {
                addr: stage,
                label: format!("segment {a:#010x} (staged)"),
                bytes: b,
            });
            copies.push((a, stage, blen));
            stage = (stage + blen + 15) & !15;
        }
    }
    if stage > RB_DESC || copies.len() > MAX_COPIES {
        return Err("SRAM segments do not fit the staging area.".into());
    }
    let param = le32(new_e0, 0x18);
    let mut desc = Vec::with_capacity(16 + 12 * copies.len());
    for w in [DESC_MAGIC, entry, copies.len() as u32, param] {
        desc.extend_from_slice(&w.to_le_bytes());
    }
    for (dst, src, len) in copies {
        desc.extend_from_slice(&dst.to_le_bytes());
        desc.extend_from_slice(&src.to_le_bytes());
        desc.extend_from_slice(&len.to_le_bytes());
    }

    regions.push(RamRegion {
        addr: RB_HOOK_BASE,
        label: "hook, overlay table and sectors".into(),
        bytes: hook_region,
    });
    regions.push(RamRegion {
        addr: RB_DESC,
        label: "boot descriptor".into(),
        bytes: desc,
    });

    let total_bytes = regions.iter().map(|r| r.bytes.len()).sum();
    Ok(RamPlan {
        regions,
        checks,
        summary: RamSummary {
            unit: app.unit.into(),
            entry,
            overlay_sectors: sectors.len(),
            runs: runs.len(),
            total_bytes,
            writes: "ram",
        },
    })
}
