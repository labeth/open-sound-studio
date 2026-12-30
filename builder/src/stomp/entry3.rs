// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! HX Stomp Entry 3 (model & parameter database) parser and model-appending patcher.

use super::hxf::{crc32, le32, put_le32};
use super::params::StudioParam;
use super::patch::{align_up, latin1_decode, latin1_encode, E3_MAX, E3_SAFE_MAX};
use std::collections::HashMap;

#[derive(Clone, Debug)]
pub struct E3Param {
    pub slot: u32,
}

#[derive(Clone, Debug)]
pub struct E3Model {
    pub words: [u32; 14],
    pub model_id: u32,
    pub name: String,
    pub meta_category: Option<String>,
    pub params: Vec<E3Param>,
    pub blob_index: u32,
}

pub struct E3Info {
    pub models: Vec<E3Model>,
}

fn read_e3_strings(e3: &[u8], str_off: usize) -> Vec<String> {
    let nstr = le32(e3, str_off) as usize;
    let sdata_base = str_off + 8 + 12 * nstr;
    let mut strings = Vec::with_capacity(nstr);
    for i in 0..nstr {
        let roff = le32(e3, str_off + 8 + 12 * i) as usize;
        let ln = le32(e3, str_off + 8 + 12 * i + 8) as usize;
        strings.push(latin1_decode(
            &e3[sdata_base + roff..sdata_base + roff + ln],
        ));
    }
    strings
}

fn find_meta_category(e3: &[u8], m: &[u32; 14], strings: &[String]) -> Option<String> {
    for k in 0..m[0] as usize {
        let mo = m[1] as usize + k * 12;
        let ks = le32(e3, mo) as usize;
        let kt = le32(e3, mo + 4);
        let kv = le32(e3, mo + 8) as usize;
        if kt == 7 && kv < strings.len() && strings[ks] == "category" {
            return Some(strings[kv].clone());
        }
    }
    None
}

fn parse_e3_model(e3: &[u8], off: usize, strings: &[String]) -> E3Model {
    let mut m = [0u32; 14];
    for (j, slot) in m.iter_mut().enumerate() {
        *slot = le32(e3, off + j * 4);
    }
    let meta_category = find_meta_category(e3, &m, strings);
    let mut params = Vec::with_capacity(m[7] as usize);
    for p in 0..m[7] as usize {
        let poff = m[11] as usize + p * 32;
        params.push(E3Param {
            slot: le32(e3, poff + 16),
        });
    }
    E3Model {
        words: m,
        model_id: m[3],
        name: strings[m[2] as usize].clone(),
        meta_category,
        params,
        blob_index: m[13],
    }
}

pub fn parse_entry3_full(e3: &[u8]) -> Result<E3Info, String> {
    if e3.len() < 40 {
        return Err("Entry 3 truncated.".into());
    }
    let magic = le32(e3, 0);
    if magic != 0x4023_245e {
        return Err(format!("Bad Entry 3 magic {magic:#x}."));
    }
    let strings = read_e3_strings(e3, le32(e3, 12) as usize);
    let mtab_off = le32(e3, 24) as usize;
    let mcnt = le32(e3, 28) as usize;
    let mut models = Vec::with_capacity(mcnt);
    for i in 0..mcnt {
        models.push(parse_e3_model(e3, mtab_off + i * 56, &strings));
    }
    Ok(E3Info { models })
}

pub fn find_model_by_crc32<'a>(
    info: &'a E3Info,
    target_crc: u32,
    label: &str,
) -> Result<&'a E3Model, String> {
    info.models
        .iter()
        .find(|m| crc32(m.name.as_bytes()) == target_crc)
        .ok_or_else(|| format!("Expected {label} template model not found in Entry 3."))
}

struct E3Header {
    words: [u32; 10],
    str_off: usize,
    str_len: usize,
    mtab_off: usize,
    mcnt: usize,
    gtab_off: usize,
    gcnt: usize,
}

impl E3Header {
    fn parse(e3: &[u8]) -> Result<Self, String> {
        let mut words = [0u32; 10];
        for (i, slot) in words.iter_mut().enumerate() {
            *slot = le32(e3, i * 4);
        }
        if words[2] as usize != e3.len() {
            return Err("Entry 3 size field does not match its length.".into());
        }
        Ok(Self {
            words,
            str_off: words[3] as usize,
            str_len: words[5] as usize,
            mtab_off: words[6] as usize,
            mcnt: words[7] as usize,
            gtab_off: words[8] as usize,
            gcnt: words[9] as usize,
        })
    }
}

struct E3Strings<'a> {
    nstr: usize,
    recs: &'a [u8],
    orig_data: &'a [u8],
    data: Vec<u8>,
    added_recs: Vec<u8>,
    names: HashMap<String, u32>,
}

impl<'a> E3Strings<'a> {
    fn parse(e3: &'a [u8], hdr: &E3Header) -> Result<Self, String> {
        let nstr = le32(e3, hdr.str_off) as usize;
        let slen = le32(e3, hdr.str_off + 4) as usize;
        if slen != hdr.str_len {
            return Err("Entry 3 string length mismatch.".into());
        }
        let recs = &e3[hdr.str_off + 8..hdr.str_off + 8 + 12 * nstr];
        let orig_data = &e3[hdr.str_off + 8 + 12 * nstr..hdr.str_off + slen];
        let mut names = HashMap::with_capacity(nstr + 64);
        for i in 0..nstr {
            let roff = le32(recs, 12 * i) as usize;
            let ln = le32(recs, 12 * i + 8) as usize;
            names
                .entry(latin1_decode(&orig_data[roff..roff + ln]))
                .or_insert(i as u32);
        }
        Ok(Self {
            nstr,
            recs,
            orig_data,
            data: orig_data.to_vec(),
            added_recs: Vec::new(),
            names,
        })
    }

    fn orig_str(&self, i: usize) -> String {
        let roff = le32(self.recs, 12 * i) as usize;
        let ln = le32(self.recs, 12 * i + 8) as usize;
        latin1_decode(&self.orig_data[roff..roff + ln])
    }

    fn intern(&mut self, sv: &str) -> u32 {
        if let Some(&idx) = self.names.get(sv) {
            return idx;
        }
        let raw = latin1_encode(sv);
        let roff = self.data.len() as u32;
        self.added_recs.extend_from_slice(&roff.to_le_bytes());
        self.added_recs
            .extend_from_slice(&crc32(&raw).to_le_bytes());
        self.added_recs
            .extend_from_slice(&(raw.len() as u32).to_le_bytes());
        self.data.extend_from_slice(&raw);
        self.data.push(0);
        let idx = (self.nstr + self.added_recs.len() / 12 - 1) as u32;
        self.names.insert(sv.to_string(), idx);
        idx
    }

    fn encode(&self) -> Vec<u8> {
        let n_new = self.nstr + self.added_recs.len() / 12;
        let sec_len = 8 + 12 * n_new + self.data.len();
        let mut section = Vec::with_capacity(sec_len);
        section.extend_from_slice(&(n_new as u32).to_le_bytes());
        section.extend_from_slice(&(sec_len as u32).to_le_bytes());
        section.extend_from_slice(self.recs);
        section.extend_from_slice(&self.added_recs);
        section.extend_from_slice(&self.data);
        section
    }
}

struct TailParam {
    words: [u32; 8],
    meta: Option<Vec<u8>>,
}

struct TailModel {
    desc: [u32; 14],
    meta: Vec<u8>,
    states: Option<Vec<u8>>,
    params: Vec<TailParam>,
}

fn read_tail_models(e3: &[u8], hdr: &E3Header, base_end: usize) -> Vec<TailModel> {
    let mut out = Vec::new();
    for m_i in 864..hdr.mcnt {
        let off = hdr.mtab_off + 56 * m_i;
        let mut dm = [0u32; 14];
        for (j, slot) in dm.iter_mut().enumerate() {
            *slot = le32(e3, off + j * 4);
        }
        let m_meta = e3[dm[1] as usize..dm[1] as usize + 12 * dm[0] as usize].to_vec();
        let states = (dm[6] != 0 && (dm[10] as usize) >= base_end)
            .then(|| e3[dm[10] as usize..dm[10] as usize + 20 * dm[6] as usize].to_vec());
        let params = read_tail_params(e3, &dm, base_end);
        out.push(TailModel {
            desc: dm,
            meta: m_meta,
            states,
            params,
        });
    }
    out
}

fn read_tail_params(e3: &[u8], dm: &[u32; 14], base_end: usize) -> Vec<TailParam> {
    let mut items = Vec::with_capacity(dm[7] as usize);
    for p_i in 0..dm[7] as usize {
        let poff = dm[11] as usize + 32 * p_i;
        let mut w = [0u32; 8];
        for (j, slot) in w.iter_mut().enumerate() {
            *slot = le32(e3, poff + j * 4);
        }
        let meta = (w[0] != 0 && (w[1] as usize) >= base_end)
            .then(|| e3[w[1] as usize..w[1] as usize + 12 * w[0] as usize].to_vec());
        items.push(TailParam { words: w, meta });
    }
    items
}

pub struct E3AddReq<'a> {
    pub src: &'a E3Model,
    pub new_name: &'a str,
    pub display_name: &'a str,
    pub blob_index: u32,
    pub params: &'a [StudioParam],
    pub drop_meta: &'a [&'a str],
}

fn rewrite_meta_entry(rec: (u32, u32, u32), keys: (u32, u32)) -> Result<[u32; 3], String> {
    let (ks, kt, mut kv) = rec;
    let (i_key, i_disp) = keys;
    if ks == i_key {
        if kt != 7 {
            return Err("displayName is not a string record.".into());
        }
        kv = i_disp;
    }
    Ok([ks, kt, kv])
}

fn build_model_meta(
    e3: &[u8],
    strs: &E3Strings<'_>,
    ctx: (&E3AddReq<'_>, u32),
) -> Result<Vec<u8>, String> {
    let (req, i_disp) = ctx;
    let i_key = *strs
        .names
        .get("displayName")
        .ok_or_else(|| "Entry 3 missing displayName key.".to_string())?;
    let mut meta = Vec::new();
    for k in 0..req.src.words[0] as usize {
        let mo = req.src.words[1] as usize + 12 * k;
        let ks = le32(e3, mo);
        let kt = le32(e3, mo + 4);
        let kv = le32(e3, mo + 8);
        if (ks as usize) < strs.nstr && req.drop_meta.contains(&strs.orig_str(ks as usize).as_str())
        {
            continue;
        }
        for w in rewrite_meta_entry((ks, kt, kv), (i_key, i_disp))? {
            meta.extend_from_slice(&w.to_le_bytes());
        }
    }
    Ok(meta)
}

fn build_new_tail_model(
    e3: &[u8],
    strs: &mut E3Strings<'_>,
    ctx: (&E3AddReq<'_>, u32),
) -> Result<TailModel, String> {
    let (req, new_id) = ctx;
    let i_name = strs.intern(req.new_name);
    let i_disp = strs.intern(req.display_name);
    let meta = build_model_meta(e3, strs, (req, i_disp))?;

    let mut states = Vec::with_capacity(20 * req.params.len());
    for (k, p) in req.params.iter().enumerate() {
        let si = strs.intern(&p.state);
        for w in [0u32, 0x80b98, si, p.ptype, k as u32] {
            states.extend_from_slice(&w.to_le_bytes());
        }
    }
    let params = build_new_tail_params(strs, req.params);
    let mut desc = req.src.words;
    desc[0] = (meta.len() / 12) as u32;
    desc[2] = i_name;
    desc[3] = new_id;
    desc[6] = req.params.len() as u32;
    desc[7] = req.params.len() as u32;
    desc[13] = req.blob_index;
    Ok(TailModel {
        desc,
        meta,
        states: Some(states),
        params,
    })
}

fn encode_one_param_meta(strs: &mut E3Strings<'_>, p: &StudioParam) -> Vec<u8> {
    let mut pmeta_b = Vec::with_capacity(12 * p.meta.len());
    for pm in &p.meta {
        let ks = strs.intern(&pm.key);
        let kv = if pm.rtype == 7 {
            strs.intern(&pm.str_val)
        } else {
            pm.int_val
        };
        pmeta_b.extend_from_slice(&ks.to_le_bytes());
        pmeta_b.extend_from_slice(&pm.rtype.to_le_bytes());
        pmeta_b.extend_from_slice(&kv.to_le_bytes());
    }
    pmeta_b
}

fn build_new_tail_params(strs: &mut E3Strings<'_>, params: &[StudioParam]) -> Vec<TailParam> {
    let mut out = Vec::with_capacity(params.len());
    for p in params {
        let pmeta_b = encode_one_param_meta(strs, p);
        let ni = strs.intern(&p.name);
        out.push(TailParam {
            words: [
                p.meta.len() as u32,
                0,
                ni,
                p.raw[3],
                p.raw[4],
                p.raw[5],
                p.raw[6],
                p.raw[7],
            ],
            meta: Some(pmeta_b),
        });
    }
    out
}

fn push_padded_blob(tail: &mut Vec<u8>, cur_off: usize, bytes: &[u8]) -> u32 {
    let off = (cur_off + tail.len()) as u32;
    tail.extend_from_slice(bytes);
    let pad = align_up(tail.len(), 4) - tail.len();
    tail.resize(tail.len() + pad, 0);
    off
}

fn encode_tail_models(models: Vec<TailModel>, cur_off: usize) -> (Vec<u8>, Vec<u8>) {
    let mut tail_blobs = Vec::new();
    let mut desc_tail = Vec::new();
    for mut m in models {
        m.desc[1] = push_padded_blob(&mut tail_blobs, cur_off, &m.meta);
        if let Some(st) = m.states {
            m.desc[10] = push_padded_blob(&mut tail_blobs, cur_off, &st);
        }
        if !m.params.is_empty() {
            let resolved = encode_tail_params(&mut tail_blobs, cur_off, m.params);
            m.desc[11] = push_padded_blob(&mut tail_blobs, cur_off, &resolved);
        }
        for w in m.desc {
            desc_tail.extend_from_slice(&w.to_le_bytes());
        }
    }
    (desc_tail, tail_blobs)
}

fn encode_tail_params(tail: &mut Vec<u8>, cur_off: usize, params: Vec<TailParam>) -> Vec<u8> {
    let mut resolved = Vec::with_capacity(32 * params.len());
    for mut p in params {
        if let Some(mb) = p.meta {
            p.words[1] = push_padded_blob(tail, cur_off, &mb);
        }
        for w in p.words {
            resolved.extend_from_slice(&w.to_le_bytes());
        }
    }
    resolved
}

fn save_group_slots(e3: &[u8], hdr: &E3Header) -> Vec<(usize, usize, Vec<u32>)> {
    let mut saved = Vec::with_capacity(hdr.gcnt);
    for k in 0..hdr.gcnt {
        let rec = hdr.gtab_off + 32 * k;
        let lc = le32(e3, rec + 20) as usize;
        let lo = le32(e3, rec + 24) as usize;
        let lst = (0..lc).map(|j| le32(e3, lo + 4 * j)).collect();
        saved.push((k, lo, lst));
    }
    saved
}

fn write_group_list(out: &mut Vec<u8>, rec: usize, lst: &[u32]) {
    let new_lo = out.len() as u32;
    put_le32(out, rec + 20, lst.len() as u32);
    put_le32(out, rec + 24, new_lo);
    for &w in lst {
        out.extend_from_slice(&w.to_le_bytes());
    }
}

fn append_group_slots(
    out: &mut Vec<u8>,
    saved: Vec<(usize, usize, Vec<u32>)>,
    ctx: (usize, usize, u32, u32),
) {
    let (gtab_off, base_end, src_id, new_id) = ctx;
    for (k, lo, mut lst) in saved {
        let has_src = lst.contains(&src_id);
        if has_src {
            lst.push(new_id);
        }
        if has_src || lo >= base_end {
            write_group_list(out, gtab_off + 32 * k, &lst);
        }
    }
}

pub fn add_model_entry3(e3: &[u8], req: &E3AddReq<'_>) -> Result<(Vec<u8>, u32), String> {
    let mut hdr = E3Header::parse(e3)?;
    let mut strs = E3Strings::parse(e3, &hdr)?;
    if strs.names.contains_key(req.new_name) {
        return Err(format!(
            "String {:?} already exists in Entry 3.",
            req.new_name
        ));
    }
    let base_end = if hdr.str_off > 0x200 {
        hdr.str_off
    } else {
        align_up(e3.len(), 0x200)
    };
    let mut extra_models = read_tail_models(e3, &hdr, base_end);
    let new_id = hdr.mcnt as u32;
    extra_models.push(build_new_tail_model(e3, &mut strs, (req, new_id))?);

    let section = strs.encode();
    let saved_slots = save_group_slots(e3, &hdr);
    let new_mtab = align_up(base_end + section.len(), 0x200);
    let (desc_tail, tail_blobs) = encode_tail_models(extra_models, new_mtab + 56 * (hdr.mcnt + 1));

    let mut out = if base_end <= e3.len() {
        e3[..base_end].to_vec()
    } else {
        let mut v = e3.to_vec();
        v.resize(base_end, 0);
        v
    };
    out.extend_from_slice(&section);
    out.resize(new_mtab, 0);
    out.extend_from_slice(&e3[hdr.mtab_off..hdr.mtab_off + 56 * 864]);
    out.extend_from_slice(&desc_tail);
    out.extend_from_slice(&tail_blobs);
    out.resize(align_up(out.len(), 4), 0);

    append_group_slots(
        &mut out,
        saved_slots,
        (hdr.gtab_off, base_end, req.src.model_id, new_id),
    );
    write_e3_header(&mut out, &mut hdr, (base_end, section.len(), new_mtab))?;
    Ok((out, new_id))
}

fn write_e3_header(
    out: &mut [u8],
    hdr: &mut E3Header,
    layout: (usize, usize, usize),
) -> Result<(), String> {
    let (new_str_off, sec_len, new_mtab) = layout;
    hdr.words[2] = out.len() as u32;
    hdr.words[3] = new_str_off as u32;
    hdr.words[4] = crc32(&out[new_str_off..new_str_off + sec_len]);
    hdr.words[5] = sec_len as u32;
    hdr.words[6] = new_mtab as u32;
    hdr.words[7] = (hdr.mcnt + 1) as u32;
    for (i, w) in hdr.words.iter().enumerate() {
        put_le32(out, i * 4, *w);
    }
    if out.len() > E3_MAX {
        return Err(format!(
            "Entry 3 grew to {:#x} bytes, exceeding partition {E3_MAX:#x}.",
            out.len()
        ));
    }
    if out.len() > E3_SAFE_MAX {
        return Err(format!(
            "Entry 3 grew to {:#x} bytes, past safe limit {E3_SAFE_MAX:#x}.",
            out.len()
        ));
    }
    Ok(())
}
