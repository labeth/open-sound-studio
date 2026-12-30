// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/hxf.py, tools/l6ia.py, and tools/l6ia_verify.py
// (Copyright (C) 2026 Derek Bui, GPL-3.0-or-later; ported to Rust for open-sound-studio, 2026-12-30).
//! `.hxf` (IFF `FORM`/`L6FF`) and inner `L6IA` container parsing, verification, and packing.

use super::md5::{md5, md5_hex};
use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;
use flate2::Compression;
use std::collections::BTreeMap;
use std::io::{Read, Write};

pub const STOCK_STOMP_MD5: &str = "a2cd8f4ae56f49415380270ebc484bf1";
pub const PRODUCT_STOMP: u16 = 0x0006;
pub const PRODUCT_STOMP_XL: u16 = 0x000B;

const ROOT: usize = 0x18;
const EH: usize = 0x24;
const SH: usize = 0x200;
const LPC_MAGIC: u32 = 0x230b_0c5e;
const DB_MAGIC: u32 = 0x4023_245e;
const BLOB_MAGIC: u32 = 0x2826_7e5e;

pub fn crc32(data: &[u8]) -> u32 {
    crc32fast::hash(data)
}

pub fn be32(b: &[u8], o: usize) -> u32 {
    u32::from_be_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}

pub fn le32(b: &[u8], o: usize) -> u32 {
    u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}

pub fn le16(b: &[u8], o: usize) -> u16 {
    u16::from_le_bytes([b[o], b[o + 1]])
}

pub fn put_le32(b: &mut [u8], o: usize, v: u32) {
    b[o..o + 4].copy_from_slice(&v.to_le_bytes());
}

pub fn put_be32(b: &mut [u8], o: usize, v: u32) {
    b[o..o + 4].copy_from_slice(&v.to_be_bytes());
}

/// Byte-swap every 32-bit word (L6IA payload <-> little-endian eMMC layout).
pub fn swap32(b: &[u8]) -> Vec<u8> {
    let mut out = b.to_vec();
    for chunk in out.chunks_exact_mut(4) {
        chunk.reverse();
    }
    out
}

/// Fletcher-32-like (h1, h2) over big-endian 32-bit words (mod 2^32).
pub fn fletcher_words(buf: &[u8]) -> (u32, u32) {
    let mut a: u64 = 0;
    let mut b: u64 = 0;
    let n = buf.len() / 4;
    for i in 0..n {
        let w = u64::from(be32(buf, i * 4));
        a = (a + w) & 0xffff_ffff;
        let weight = (n - i) as u64;
        b = (b + ((w * weight) & 0xffff_ffff)) & 0xffff_ffff;
    }
    (a as u32, b as u32)
}

fn fix_lpc_crc(buf: &mut [u8]) {
    let size = le32(buf, 4) as usize;
    if size >= 0x34 && size <= buf.len() {
        let icrc = crc32(&buf[0x34..size]);
        put_le32(buf, 8, icrc);
    }
}

fn fix_db_crc(buf: &mut [u8]) {
    if buf.len() < 0x200 {
        return;
    }
    let str_off = le32(buf, 0x0c) as usize;
    let str_len = le32(buf, 0x14) as usize;
    if str_off == 0 || str_off.saturating_add(str_len) > buf.len() {
        return;
    }
    let total_len = buf.len() as u32;
    put_le32(buf, 0x08, total_len);
    let scrc = crc32(&buf[str_off..str_off + str_len]);
    put_le32(buf, 0x10, scrc);
}

/// Recompute internal payload CRCs (Entry 0/1 LPC image CRC32, Entry 3/5 DB string table CRC32).
pub fn fix_internal_crcs(swapped_payload: &[u8]) -> Vec<u8> {
    let mut buf = swapped_payload.to_vec();
    if buf.len() < 0x34 {
        return buf;
    }
    match le32(&buf, 0) {
        LPC_MAGIC => fix_lpc_crc(&mut buf),
        DB_MAGIC => fix_db_crc(&mut buf),
        _ => {}
    }
    buf
}

#[derive(Clone, Debug)]
pub struct HxfChunk {
    pub id: [u8; 4],
    pub body: Vec<u8>,
}

pub fn parse_hxf_chunks(raw: &[u8]) -> Result<Vec<HxfChunk>, String> {
    if raw.len() < 12 || &raw[..4] != b"FORM" || &raw[8..12] != b"L6FF" {
        return Err("This file is not a Line 6 .hxf firmware file.".into());
    }
    let mut pos = 12usize;
    let mut out = Vec::new();
    while pos + 8 <= raw.len() {
        let id: [u8; 4] = raw[pos..pos + 4].try_into().expect("4 bytes");
        let sz = be32(raw, pos + 4) as usize;
        let end = pos + 8 + sz;
        if end > raw.len() {
            return Err("Truncated chunk in .hxf file.".into());
        }
        out.push(HxfChunk {
            id,
            body: raw[pos + 8..end].to_vec(),
        });
        pos = end + (sz & 1);
    }
    Ok(out)
}

pub struct UnpackedHxf {
    pub md5_hex: String,
    pub product: u16,
    pub l6ia: Vec<u8>,
}

/// Validate a stock HX Stomp 3.80.0 `.hxf` file and decompress its inner L6IA archive.
pub fn unpack_stock_hxf(raw: &[u8]) -> Result<UnpackedHxf, String> {
    let digest = md5_hex(raw);
    if digest != STOCK_STOMP_MD5 {
        return Err(format!(
            "This is not the stock HX Stomp 3.80.0 firmware, HX_Stomp_v3.80.0_0x103966115.hxf (its MD5 is {digest})."
        ));
    }
    unpack_any_hxf(raw, Some(digest))
}

/// Unpack any valid HX Stomp / XL `.hxf` file without enforcing the stock MD5.
pub fn unpack_any_hxf(raw: &[u8], precomputed_md5: Option<String>) -> Result<UnpackedHxf, String> {
    let chunks = parse_hxf_chunks(raw)?;
    let head = chunks
        .iter()
        .find(|c| &c.id == b"HEAD")
        .ok_or_else(|| "Missing HEAD chunk in .hxf file.".to_string())?;
    if head.body.len() < 0x24 {
        return Err("HEAD chunk in .hxf file is too short.".into());
    }
    let product = u16::from_be_bytes([head.body[0x0A], head.body[0x0B]]);
    if product != PRODUCT_STOMP && product != PRODUCT_STOMP_XL {
        return Err(format!(
            "Product {product:#06x} is neither HX Stomp nor HX Stomp XL."
        ));
    }
    let data = chunks
        .iter()
        .find(|c| &c.id == b"data")
        .ok_or_else(|| "Missing data chunk in .hxf file.".to_string())?;
    let mut dec = ZlibDecoder::new(data.body.as_slice());
    let mut l6ia = Vec::new();
    dec.read_to_end(&mut l6ia)
        .map_err(|e| format!("Failed to decompress .hxf data: {e}"))?;
    let digest = precomputed_md5.unwrap_or_else(|| md5_hex(raw));
    Ok(UnpackedHxf {
        md5_hex: digest,
        product,
        l6ia,
    })
}

fn update_dinf_chunks(chunks: &[HxfChunk], l6ia_bytes: &[u8]) -> Vec<Vec<u8>> {
    let mut dinfs: Vec<Vec<u8>> = chunks
        .iter()
        .filter(|c| &c.id == b"dinf")
        .map(|c| c.body.clone())
        .collect();
    if dinfs.len() != 2 || !l6ia_bytes.starts_with(b"L6IA") || dinfs[1].len() < 16 {
        return dinfs;
    }
    let old_trailer_len = be32(&dinfs[1], 12) as usize;
    if old_trailer_len <= l6ia_bytes.len() {
        let l6ia_end = (l6ia_bytes.len() - old_trailer_len) as u32;
        put_be32(&mut dinfs[0], 8, 0);
        put_be32(&mut dinfs[0], 12, l6ia_end);
        put_be32(&mut dinfs[1], 8, l6ia_end);
        put_be32(&mut dinfs[1], 12, old_trailer_len as u32);
    }
    dinfs
}

fn emit_iff_chunk(body: &mut Vec<u8>, cid: &[u8; 4], payload: &[u8]) {
    body.extend_from_slice(cid);
    body.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    body.extend_from_slice(payload);
    if payload.len() & 1 != 0 {
        body.push(0);
    }
}

/// Pack an L6IA archive into an `.hxf` container using `donor_hxf`'s HEAD and dinf chunks,
/// compressing with zlib level 9 (`zlib-rs`).
pub fn pack_hxf(l6ia_bytes: &[u8], donor_hxf: &[u8]) -> Result<Vec<u8>, String> {
    let chunks = parse_hxf_chunks(donor_hxf)?;
    let mut head = chunks
        .iter()
        .find(|c| &c.id == b"HEAD")
        .ok_or_else(|| "Donor .hxf missing HEAD chunk.".to_string())?
        .body
        .clone();
    if head.len() < 36 {
        return Err("Donor .hxf HEAD chunk is too short.".into());
    }
    put_be32(&mut head, 16, l6ia_bytes.len() as u32);
    head[20..36].copy_from_slice(&md5(l6ia_bytes));

    let dinfs = update_dinf_chunks(&chunks, l6ia_bytes);
    let mut enc = ZlibEncoder::new(Vec::new(), Compression::best());
    enc.write_all(l6ia_bytes)
        .map_err(|e| format!("zlib compress failed: {e}"))?;
    let comp = enc
        .finish()
        .map_err(|e| format!("zlib finish failed: {e}"))?;

    let mut body = Vec::with_capacity(4 + 64 + comp.len());
    body.extend_from_slice(b"L6FF");
    emit_iff_chunk(&mut body, b"HEAD", &head);
    for d in &dinfs {
        emit_iff_chunk(&mut body, b"dinf", d);
    }
    emit_iff_chunk(&mut body, b"data", &comp);

    let mut out = Vec::with_capacity(8 + body.len());
    out.extend_from_slice(b"FORM");
    out.extend_from_slice(&(body.len() as u32).to_be_bytes());
    out.extend_from_slice(&body);
    Ok(out)
}

#[derive(Clone, Debug)]
pub struct L6iaEntry {
    pub index: u32,
    pub off: usize,
    pub etype: u32,
    pub words: u32,
    pub h1: u32,
    pub h2: u32,
    pub crc32: u32,
    pub sub: Vec<u8>,
    pub payload_off: usize,
    pub payload_len: usize,
}

fn parse_one_l6ia_entry(data: &[u8], off: usize, n: usize) -> Result<(L6iaEntry, usize), String> {
    if off + EH + SH > data.len() {
        return Err(format!("L6IA entry {n} header truncated."));
    }
    if &data[off + 4..off + 8] != b"\x03\x80\x00\x00" {
        return Err(format!(
            "Bad L6IA entry marker at {:#x} (entry {n}).",
            off + 4
        ));
    }
    let words = be32(data, off + 0x10);
    let sub = data[off + EH..off + EH + SH].to_vec();
    let plen = be32(&sub, 0x0c) as usize;
    let payload_off = off + EH + SH;
    let payload_len = (words as usize) * 4 - SH;
    if plen != payload_len || payload_off + payload_len > data.len() {
        return Err(format!("L6IA entry {n} length mismatch."));
    }
    let entry = L6iaEntry {
        index: be32(data, off),
        off,
        etype: be32(data, off + 8),
        words,
        h1: be32(data, off + 0x14),
        h2: be32(data, off + 0x18),
        crc32: be32(&sub, 8),
        sub,
        payload_off,
        payload_len,
    };
    Ok((entry, off + EH + (words as usize) * 4))
}

pub fn parse_l6ia(data: &[u8]) -> Result<Vec<L6iaEntry>, String> {
    if data.len() < ROOT || &data[..4] != b"L6IA" {
        return Err("Not an L6IA archive.".into());
    }
    let count = be32(data, 0x14) as usize;
    let mut entries = Vec::with_capacity(count);
    let mut off = ROOT;
    for n in 0..count {
        let (entry, next_off) = parse_one_l6ia_entry(data, off, n)?;
        entries.push(entry);
        off = next_off;
    }
    Ok(entries)
}

pub fn get_entry_raw<'a>(
    l6ia: &'a [u8],
    entries: &[L6iaEntry],
    idx: usize,
) -> Result<&'a [u8], String> {
    let e = entries
        .get(idx)
        .ok_or_else(|| format!("L6IA missing entry {idx}."))?;
    Ok(&l6ia[e.payload_off..e.payload_off + e.payload_len])
}

pub fn get_entry_swapped(
    l6ia: &[u8],
    entries: &[L6iaEntry],
    idx: usize,
) -> Result<Vec<u8>, String> {
    Ok(swap32(get_entry_raw(l6ia, entries, idx)?))
}

fn encode_replaced_entry(out: &mut Vec<u8>, e: &L6iaEntry, new_sw: &[u8]) {
    let mut sw = fix_internal_crcs(new_sw);
    let rem = sw.len() % 4;
    if rem != 0 {
        sw.resize(sw.len() + (4 - rem), 0);
    }
    let plen = sw.len();
    let words = ((SH + plen) / 4) as u32;
    let crc = crc32(&sw);
    let raw_payload = swap32(&sw);
    let mut sub = e.sub.clone();
    put_be32(&mut sub, 8, crc);
    put_be32(&mut sub, 0x0c, plen as u32);
    let mut body = Vec::with_capacity(sub.len() + raw_payload.len());
    body.extend_from_slice(&sub);
    body.extend_from_slice(&raw_payload);
    let (h1, h2) = fletcher_words(&body);
    for w in [e.index, 0x0380_0000, e.etype, 4, words, h1, h2, 0, 0] {
        out.extend_from_slice(&w.to_be_bytes());
    }
    out.extend_from_slice(&body);
}

/// Rebuild an L6IA archive replacing entries given in `replaced_swapped` (entry index -> little-endian payload).
pub fn rebuild_l6ia(
    orig_data: &[u8],
    replaced_swapped: &BTreeMap<u32, Vec<u8>>,
) -> Result<Vec<u8>, String> {
    let entries = parse_l6ia(orig_data)?;
    let last = entries
        .last()
        .ok_or_else(|| "Empty L6IA archive.".to_string())?;
    let trailer = &orig_data[last.payload_off + last.payload_len..];

    let mut out = Vec::with_capacity(orig_data.len() + 0x24_0000);
    out.extend_from_slice(&orig_data[..ROOT]);
    for e in &entries {
        if let Some(new_sw) = replaced_swapped.get(&e.index) {
            encode_replaced_entry(&mut out, e, new_sw);
        } else {
            out.extend_from_slice(&orig_data[e.off..e.payload_off + e.payload_len]);
        }
    }
    out.extend_from_slice(trailer);
    Ok(out)
}

fn verify_lpc_payload(idx: u32, sw: &[u8]) -> Result<(), String> {
    let size = le32(sw, 4) as usize;
    let icrc = le32(sw, 8);
    if size < 0x34 || size > sw.len() || crc32(&sw[0x34..size]) != icrc {
        return Err(format!("L6IA entry {idx} LPC image CRC mismatch."));
    }
    Ok(())
}

fn verify_db_payload(idx: u32, sw: &[u8]) -> Result<(), String> {
    if sw.len() < 0x200 {
        return Ok(());
    }
    let tsize = le32(sw, 8) as usize;
    let str_off = le32(sw, 12) as usize;
    let scrc = le32(sw, 16);
    let str_len = le32(sw, 20) as usize;
    let bad_bounds = tsize != sw.len() || str_off == 0 || str_off + str_len > sw.len();
    if bad_bounds || crc32(&sw[str_off..str_off + str_len]) != scrc {
        return Err(format!("L6IA entry {idx} DB CRC/size mismatch."));
    }
    Ok(())
}

fn verify_blob_payload(idx: u32, sw: &[u8]) -> Result<(), String> {
    if sw.len() >= 24 && (le32(sw, 20) as usize) * 4 != sw.len() {
        return Err(format!("L6IA entry {idx} blob size mismatch."));
    }
    Ok(())
}

fn verify_entry_payload(idx: u32, sw: &[u8]) -> Result<(), String> {
    if sw.len() < 16 {
        return Ok(());
    }
    match le32(sw, 0) {
        LPC_MAGIC => verify_lpc_payload(idx, sw),
        DB_MAGIC => verify_db_payload(idx, sw),
        BLOB_MAGIC => verify_blob_payload(idx, sw),
        _ => Ok(()),
    }
}

fn verify_one_entry(data: &[u8], e: &L6iaEntry, e3_max: Option<usize>) -> Result<(), String> {
    let body = &data[e.off + EH..e.off + EH + (e.words as usize) * 4];
    if fletcher_words(body) != (e.h1, e.h2) {
        return Err(format!("L6IA entry {} Fletcher-32 mismatch.", e.index));
    }
    let sw = swap32(&data[e.payload_off..e.payload_off + e.payload_len]);
    if crc32(&sw) != e.crc32 {
        return Err(format!("L6IA entry {} CRC-32 mismatch.", e.index));
    }
    verify_entry_payload(e.index, &sw)?;
    if e.index == 3 && e3_max.is_some_and(|lim| e.payload_len > lim) {
        let lim = e3_max.unwrap_or(0);
        return Err(format!(
            "Entry 3 size {:#x} exceeds safe limit {lim:#x}.",
            e.payload_len
        ));
    }
    Ok(())
}

/// Verify every L6IA integrity field (matches `tools/l6ia_verify.py`).
pub fn verify_l6ia(data: &[u8], e3_max: Option<usize>) -> Result<(), String> {
    for e in &parse_l6ia(data)? {
        verify_one_entry(data, e, e3_max)?;
    }
    Ok(())
}
