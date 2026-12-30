// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from hxtra tools/kit_patch_amp.py and tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! Patching HX Stomp 3.80.0 L6IA Entries 0, 2, 3, and 4 for one Sound Studio (`.ohx`) mono FX block.

use super::hxf::{crc32, fix_internal_crcs, le32, put_le32};
use super::link::{build_ldr_blocks, OhxInfo, StudioSpec, PRIM_ADDR, PRIM_ID};
use std::collections::{BTreeMap, BTreeSet, HashMap};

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

const SHARC_BLOB0_BASE: u32 = 0x21c400;
const SHARC_BLOB0_MAX_WORDS: usize = 0x0008_ee00;
const E0_BLIST_SLOTS: usize = 76;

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

fn fx_category_name(cat: u32) -> Option<&'static str> {
    Some(match cat {
        2 => "distortion",
        3 => "dynamics",
        4 => "eq",
        5 => "modulation",
        6 => "delay",
        7 => "reverb",
        8 => "pitch",
        9 => "filter",
        10 => "wah",
        16 => "volume",
        _ => return None,
    })
}

/// CRC-32 of the stock Entry 3 template model name for each HX Stomp FX category (matched by hash).
fn fx_clone_crc32(cat: u32) -> Option<u32> {
    Some(match cat {
        2 => 0xc373_8187,
        3 => 0xc599_63c0,
        4 => 0xb90d_2060,
        5 => 0xc42a_363e,
        6 => 0x5ca4_0584,
        7 => 0x8492_f7bc,
        8 => 0x553d_53e1,
        9 => 0x7d59_4a5d,
        10 => 0x58d2_8fe8,
        16 => 0x4aee_7fa6,
        _ => return None,
    })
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

fn slug(text: &str) -> String {
    let s: String = text
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(12)
        .collect();
    if s.is_empty() {
        "P".into()
    } else {
        s
    }
}

fn align_up(n: usize, a: usize) -> usize {
    (n + a - 1) & !(a - 1)
}

fn f2u(v: f32) -> u32 {
    v.to_bits()
}

fn round_py(v: f32) -> i64 {
    // Match Python round() for IEEE floats (round half to even)
    let f = f64::from(v);
    f.round_ties_even() as i64
}

fn u32_vec_from_le(bytes: &[u8]) -> Vec<u32> {
    bytes
        .chunks_exact(4)
        .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}

fn le_bytes_from_u32(words: &[u32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(words.len() * 4);
    for &w in words {
        out.extend_from_slice(&w.to_le_bytes());
    }
    out
}

fn latin1_encode(s: &str) -> Vec<u8> {
    s.chars().map(|c| (c as u32 & 0xff) as u8).collect()
}

fn latin1_decode(b: &[u8]) -> String {
    b.iter().map(|&x| x as char).collect()
}

// ------------------------------------------------------------------ Studio parameters

#[derive(Clone, Debug)]
pub struct StudioParamMeta {
    pub key: String,
    pub rtype: u32,
    pub str_val: String,
    pub int_val: u32,
}

#[derive(Clone, Debug)]
pub struct StudioParam {
    pub slot: u32,
    pub pid: u32,
    pub name: String,
    pub ptype: u32,
    pub op: u32,
    pub raw: [u32; 8],
    pub meta: Vec<StudioParamMeta>,
    pub state: String,
    pub default_word: u32,
}

fn meta_str(k: &str, v: String) -> StudioParamMeta {
    StudioParamMeta {
        key: k.into(),
        rtype: 7,
        str_val: v,
        int_val: 0,
    }
}

pub fn studio_params(info: &OhxInfo) -> Vec<StudioParam> {
    let mut ui_items: HashMap<usize, &serde_json::Value> = HashMap::new();
    if let Some(pages) = info.ui.get("pages").and_then(|v| v.as_array()) {
        for page in pages {
            if let Some(items) = page.get("items").and_then(|v| v.as_array()) {
                for it in items {
                    if it.get("widget").and_then(|v| v.as_str()) != Some("meter") {
                        if let Some(p) = it.get("p").and_then(|v| v.as_u64()) {
                            ui_items.insert(p as usize, it);
                        }
                    }
                }
            }
        }
    }

    let mut out = Vec::new();
    let mut used_names: BTreeSet<String> = BTreeSet::new();
    for (k, p) in info.params.iter().enumerate() {
        let it = ui_items.get(&k).copied();
        let is_tempo = (p.flags & 4) != 0;
        let default_label = if is_tempo {
            "Tempo".to_string()
        } else {
            format!("Param {}", k + 1)
        };
        let default_short = if is_tempo {
            "Tempo".to_string()
        } else {
            format!("P{}", k + 1)
        };
        let raw_label = it
            .and_then(|v| v.get("label"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&default_label);
        let label = {
            let c = ascii_clean(raw_label, 20);
            if c.is_empty() {
                default_label.clone()
            } else {
                c
            }
        };
        let raw_short = it
            .and_then(|v| v.get("short"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&label);
        let short = {
            let c = ascii_clean(raw_short, 8);
            if c.is_empty() {
                default_short.clone()
            } else {
                c
            }
        };
        let unit = it
            .and_then(|v| v.get("unit"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(if is_tempo { "bpm" } else { "" })
            .trim()
            .to_string();
        let widget = it
            .and_then(|v| v.get("widget"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let options: Vec<String> = it
            .and_then(|v| v.get("options"))
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .map(|x| {
                        x.as_str()
                            .map(str::to_string)
                            .unwrap_or_else(|| x.to_string())
                    })
                    .collect()
            })
            .unwrap_or_default();
        let mut choice_map: BTreeMap<i64, String> = BTreeMap::new();
        if let Some(choices) = it.and_then(|v| v.get("choices")).and_then(|v| v.as_array()) {
            for ch in choices {
                if let Some(pair) = ch.as_array() {
                    if pair.len() >= 2 {
                        let c_lbl = pair[0]
                            .as_str()
                            .map(str::to_string)
                            .unwrap_or_else(|| pair[0].to_string());
                        if let Some(num) = pair[1].as_f64() {
                            choice_map
                                .insert(num.round_ties_even() as i64, ascii_clean(&c_lbl, 16));
                        }
                    }
                }
            }
        }

        let base_name = format!("StudioP{}_{}", k + 1, slug(&label));
        let mut pname = base_name.clone();
        let mut suffix = 2u32;
        while used_names.contains(&pname) {
            pname = format!("{base_name}_{suffix}");
            suffix += 1;
        }
        used_names.insert(pname.clone());

        let is_int = (p.flags & 2) != 0;
        let mn_i = round_py(p.min);
        let mx_i = round_py(p.max);
        let df_i = round_py(p.default);

        let (ty, mn_w, mx_w, df_w, meta) = if is_int
            && p.min == 0.0
            && p.max == 1.0
            && (widget == "toggle"
                || widget == "switch"
                || (widget != "menu" && choice_map.is_empty() && options.len() <= 2))
        {
            let f_lbl = choice_map
                .get(&0)
                .filter(|s| !s.is_empty())
                .cloned()
                .or_else(|| {
                    options
                        .first()
                        .map(|s| ascii_clean(s, 12))
                        .filter(|s| !s.is_empty())
                })
                .unwrap_or_else(|| "Off".into());
            let t_lbl = choice_map
                .get(&1)
                .filter(|s| !s.is_empty())
                .cloned()
                .or_else(|| {
                    options
                        .get(1)
                        .map(|s| ascii_clean(s, 12))
                        .filter(|s| !s.is_empty())
                })
                .unwrap_or_else(|| "On".into());
            let meta = vec![
                meta_str("displayName", label.clone()),
                meta_str("displayNameShort", short.clone()),
                meta_str("false", f_lbl),
                meta_str("true", t_lbl),
            ];
            (1u32, 0u32, 0u32, u32::from(p.default >= 0.5), meta)
        } else if is_int && (!choice_map.is_empty() || !options.is_empty() || (mx_i - mn_i) <= 32) {
            let mut meta = vec![
                meta_str("displayName", label.clone()),
                meta_str("displayNameShort", short.clone()),
                meta_str("displayType", "list".into()),
            ];
            for (idx, v) in (mn_i..=mx_i).enumerate() {
                let opt = choice_map
                    .get(&v)
                    .filter(|s| !s.is_empty())
                    .cloned()
                    .or_else(|| {
                        options
                            .get(idx)
                            .map(|s| ascii_clean(s, 16))
                            .filter(|s| !s.is_empty())
                    })
                    .unwrap_or_else(|| v.to_string());
                meta.push(meta_str(&v.to_string(), opt));
            }
            (2u32, mn_i as u32, mx_i as u32, df_i as u32, meta)
        } else {
            let ul = unit.to_lowercase();
            let dtype = if ul == "hz" {
                "hz"
            } else if ul == "db" {
                "db"
            } else if unit == "%" && p.min == 0.0 && p.max == 1.0 {
                "percent"
            } else {
                "tenths"
            };
            let meta = vec![
                meta_str("displayName", label.clone()),
                meta_str("displayNameShort", short.clone()),
                meta_str("displayType", dtype.into()),
            ];
            (3u32, f2u(p.min), f2u(p.max), f2u(p.default), meta)
        };

        let slot = (k + 1) as u32;
        let pid = (5 + k) as u32;
        let op = match ty {
            3 => 0x0a,
            2 => 0x0b,
            1 => 0x0d,
            _ => 0x0a,
        };
        let raw = [0, 0, 0, ty, slot, mn_w, mx_w, df_w];
        out.push(StudioParam {
            slot,
            pid,
            state: format!("{pname}State"),
            name: pname,
            ptype: ty,
            op,
            raw,
            meta,
            default_word: df_w,
        });
    }
    out
}

// ------------------------------------------------------------------ Entry 3 parser & patcher

#[derive(Clone, Debug)]
struct E3Param {
    slot: u32,
}

#[derive(Clone, Debug)]
struct E3Model {
    words: [u32; 14],
    model_id: u32,
    name: String,
    meta_category: Option<String>,
    params: Vec<E3Param>,
    blob_index: u32,
}

struct E3Info {
    models: Vec<E3Model>,
}

fn parse_entry3_full(e3: &[u8]) -> Result<E3Info, String> {
    if e3.len() < 40 {
        return Err("Entry 3 truncated.".into());
    }
    let magic = le32(e3, 0);
    if magic != 0x4023_245e {
        return Err(format!("Bad Entry 3 magic {magic:#x}."));
    }
    let str_off = le32(e3, 12) as usize;
    let mtab_off = le32(e3, 24) as usize;
    let mcnt = le32(e3, 28) as usize;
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
    let mut models = Vec::with_capacity(mcnt);
    for i in 0..mcnt {
        let off = mtab_off + i * 56;
        let mut m = [0u32; 14];
        for (j, slot) in m.iter_mut().enumerate() {
            *slot = le32(e3, off + j * 4);
        }
        let mut meta_category = None;
        for k in 0..m[0] as usize {
            let mo = m[1] as usize + k * 12;
            let ks = le32(e3, mo) as usize;
            let kt = le32(e3, mo + 4);
            let kv = le32(e3, mo + 8) as usize;
            if kt == 7 && kv < strings.len() && strings[ks] == "category" {
                meta_category = Some(strings[kv].clone());
            }
        }
        let mut params = Vec::with_capacity(m[7] as usize);
        for p in 0..m[7] as usize {
            let poff = m[11] as usize + p * 32;
            params.push(E3Param {
                slot: le32(e3, poff + 16),
            });
        }
        models.push(E3Model {
            words: m,
            model_id: m[3],
            name: strings[m[2] as usize].clone(),
            meta_category,
            params,
            blob_index: m[13],
        });
    }
    Ok(E3Info { models })
}

fn find_model_by_crc32<'a>(
    info: &'a E3Info,
    target_crc: u32,
    label: &str,
) -> Result<&'a E3Model, String> {
    info.models
        .iter()
        .find(|m| crc32(m.name.as_bytes()) == target_crc)
        .ok_or_else(|| format!("Expected {label} template model not found in Entry 3."))
}

fn add_model_entry3(
    e3: &[u8],
    src: &E3Model,
    new_name: &str,
    display_name: &str,
    blob_index: u32,
    params: &[StudioParam],
    drop_meta: &[&str],
) -> Result<(Vec<u8>, u32), String> {
    let mut h = [0u32; 10];
    for (i, slot) in h.iter_mut().enumerate() {
        *slot = le32(e3, i * 4);
    }
    let tsize = h[2] as usize;
    let str_off = h[3] as usize;
    let str_len = h[5] as usize;
    let mtab_off = h[6] as usize;
    let mcnt = h[7] as usize;
    let gtab_off = h[8] as usize;
    let gcnt = h[9] as usize;
    if tsize != e3.len() {
        return Err("Entry 3 size field does not match its length.".into());
    }

    let nstr = le32(e3, str_off) as usize;
    let slen = le32(e3, str_off + 4) as usize;
    if slen != str_len {
        return Err("Entry 3 string length mismatch.".into());
    }
    let recs = &e3[str_off + 8..str_off + 8 + 12 * nstr];
    let mut data = e3[str_off + 8 + 12 * nstr..str_off + slen].to_vec();
    let mut names: HashMap<String, u32> = HashMap::with_capacity(nstr + 64);
    for i in 0..nstr {
        let roff = le32(recs, 12 * i) as usize;
        let ln = le32(recs, 12 * i + 8) as usize;
        names
            .entry(latin1_decode(&data[roff..roff + ln]))
            .or_insert(i as u32);
    }
    if names.contains_key(new_name) {
        return Err(format!("String {new_name:?} already exists in Entry 3."));
    }
    let mut added_recs: Vec<u8> = Vec::new();
    let orig_data = &e3[str_off + 8 + 12 * nstr..str_off + slen];
    let data_str = |i: usize| -> String {
        let roff = le32(recs, 12 * i) as usize;
        let ln = le32(recs, 12 * i + 8) as usize;
        latin1_decode(&orig_data[roff..roff + ln])
    };
    let i_key = *names
        .get("displayName")
        .ok_or_else(|| "Entry 3 missing displayName key.".to_string())?;
    let mut intern = |sv: &str| -> u32 {
        if let Some(&idx) = names.get(sv) {
            return idx;
        }
        let raw = latin1_encode(sv);
        let roff = data.len() as u32;
        let c = crc32(&raw);
        let ln = raw.len() as u32;
        added_recs.extend_from_slice(&roff.to_le_bytes());
        added_recs.extend_from_slice(&c.to_le_bytes());
        added_recs.extend_from_slice(&ln.to_le_bytes());
        data.extend_from_slice(&raw);
        data.push(0);
        let idx = (nstr + added_recs.len() / 12 - 1) as u32;
        names.insert(sv.to_string(), idx);
        idx
    };

    let base_end = if str_off > 0x200 {
        str_off
    } else {
        align_up(e3.len(), 0x200)
    };

    type ParamItem = (u32, u32, u32, u32, u32, u32, u32, u32, Option<Vec<u8>>);
    type TailModel = ([u32; 14], Vec<u8>, Option<Vec<u8>>, Vec<ParamItem>);

    let mut extra_models: Vec<TailModel> = Vec::new();
    for m_i in 864..mcnt {
        let off = mtab_off + 56 * m_i;
        let mut dm = [0u32; 14];
        for (j, slot) in dm.iter_mut().enumerate() {
            *slot = le32(e3, off + j * 4);
        }
        let m_meta = e3[dm[1] as usize..dm[1] as usize + 12 * dm[0] as usize].to_vec();
        let m_states = if dm[6] != 0 && (dm[10] as usize) >= base_end {
            Some(e3[dm[10] as usize..dm[10] as usize + 20 * dm[6] as usize].to_vec())
        } else {
            None
        };
        let mut p_items = Vec::new();
        for p_i in 0..dm[7] as usize {
            let poff = dm[11] as usize + 32 * p_i;
            let pm_cnt = le32(e3, poff);
            let pm_off = le32(e3, poff + 4);
            let p_name_idx = le32(e3, poff + 8);
            let p_type = le32(e3, poff + 12);
            let p_slot = le32(e3, poff + 16);
            let p_min = le32(e3, poff + 20);
            let p_max = le32(e3, poff + 24);
            let p_def = le32(e3, poff + 28);
            let pmeta_b = if pm_cnt != 0 && (pm_off as usize) >= base_end {
                Some(e3[pm_off as usize..pm_off as usize + 12 * pm_cnt as usize].to_vec())
            } else {
                None
            };
            p_items.push((
                pm_cnt, pm_off, p_name_idx, p_type, p_slot, p_min, p_max, p_def, pmeta_b,
            ));
        }
        extra_models.push((dm, m_meta, m_states, p_items));
    }

    let i_name = intern(new_name);
    let i_disp = intern(display_name);

    let new_id = mcnt as u32;
    let mut d = src.words;
    let mut meta = Vec::new();
    for k in 0..d[0] as usize {
        let mo = d[1] as usize + 12 * k;
        let ks = le32(e3, mo);
        let kt = le32(e3, mo + 4);
        let mut kv = le32(e3, mo + 8);
        if ks == i_key {
            if kt != 7 {
                return Err("displayName is not a string record.".into());
            }
            kv = i_disp;
        }
        if (ks as usize) < nstr && drop_meta.contains(&data_str(ks as usize).as_str()) {
            continue;
        }
        meta.extend_from_slice(&ks.to_le_bytes());
        meta.extend_from_slice(&kt.to_le_bytes());
        meta.extend_from_slice(&kv.to_le_bytes());
    }
    d[0] = (meta.len() / 12) as u32;

    let mut m_states = Vec::with_capacity(20 * params.len());
    for (k, p) in params.iter().enumerate() {
        let si = intern(&p.state);
        for w in [0u32, 0x80b98, si, p.ptype, k as u32] {
            m_states.extend_from_slice(&w.to_le_bytes());
        }
    }
    d[6] = params.len() as u32;

    let mut p_items = Vec::with_capacity(params.len());
    for p in params {
        let mut pmeta_b = Vec::with_capacity(12 * p.meta.len());
        for pm in &p.meta {
            let ks = intern(&pm.key);
            let kv = if pm.rtype == 7 {
                intern(&pm.str_val)
            } else {
                pm.int_val
            };
            pmeta_b.extend_from_slice(&ks.to_le_bytes());
            pmeta_b.extend_from_slice(&pm.rtype.to_le_bytes());
            pmeta_b.extend_from_slice(&kv.to_le_bytes());
        }
        let ni = intern(&p.name);
        p_items.push((
            p.meta.len() as u32,
            0u32,
            ni,
            p.raw[3],
            p.raw[4],
            p.raw[5],
            p.raw[6],
            p.raw[7],
            Some(pmeta_b),
        ));
    }
    d[7] = params.len() as u32;
    d[2] = i_name;
    d[3] = new_id;
    d[13] = blob_index;
    extra_models.push((d, meta, Some(m_states), p_items));

    let n_new = nstr + added_recs.len() / 12;
    let sec_len = 8 + 12 * n_new + data.len();
    let mut section = Vec::with_capacity(sec_len);
    section.extend_from_slice(&(n_new as u32).to_le_bytes());
    section.extend_from_slice(&(sec_len as u32).to_le_bytes());
    section.extend_from_slice(recs);
    section.extend_from_slice(&added_recs);
    section.extend_from_slice(&data);

    let mut saved_slots: Vec<(usize, usize, Vec<u32>)> = Vec::with_capacity(gcnt);
    for k in 0..gcnt {
        let rec = gtab_off + 32 * k;
        let lc = le32(e3, rec + 20) as usize;
        let lo = le32(e3, rec + 24) as usize;
        let mut lst = Vec::with_capacity(lc);
        for j in 0..lc {
            lst.push(le32(e3, lo + 4 * j));
        }
        saved_slots.push((k, lo, lst));
    }

    let new_str_off = base_end;
    let new_mtab = align_up(new_str_off + section.len(), 0x200);
    let cur_off = new_mtab + 56 * (mcnt + 1);
    let mut tail_blobs: Vec<u8> = Vec::new();
    let mut desc_tail: Vec<u8> = Vec::new();
    for (mut dm, m_meta, m_states, p_items) in extra_models {
        dm[1] = (cur_off + tail_blobs.len()) as u32;
        tail_blobs.extend_from_slice(&m_meta);
        let pad = align_up(tail_blobs.len(), 4) - tail_blobs.len();
        tail_blobs.resize(tail_blobs.len() + pad, 0);
        if let Some(st) = m_states {
            dm[10] = (cur_off + tail_blobs.len()) as u32;
            tail_blobs.extend_from_slice(&st);
            let pad = align_up(tail_blobs.len(), 4) - tail_blobs.len();
            tail_blobs.resize(tail_blobs.len() + pad, 0);
        }
        if !p_items.is_empty() {
            let mut resolved_p = Vec::with_capacity(32 * p_items.len());
            for (pm_cnt, mut pm_off, p_name_idx, p_type, p_slot, p_min, p_max, p_def, pmeta_b) in
                p_items
            {
                if let Some(mb) = pmeta_b {
                    pm_off = (cur_off + tail_blobs.len()) as u32;
                    tail_blobs.extend_from_slice(&mb);
                    let pad = align_up(tail_blobs.len(), 4) - tail_blobs.len();
                    tail_blobs.resize(tail_blobs.len() + pad, 0);
                }
                for w in [
                    pm_cnt, pm_off, p_name_idx, p_type, p_slot, p_min, p_max, p_def,
                ] {
                    resolved_p.extend_from_slice(&w.to_le_bytes());
                }
            }
            dm[11] = (cur_off + tail_blobs.len()) as u32;
            tail_blobs.extend_from_slice(&resolved_p);
            let pad = align_up(tail_blobs.len(), 4) - tail_blobs.len();
            tail_blobs.resize(tail_blobs.len() + pad, 0);
        }
        for w in dm {
            desc_tail.extend_from_slice(&w.to_le_bytes());
        }
    }

    let mut out = if base_end <= e3.len() {
        e3[..base_end].to_vec()
    } else {
        let mut v = e3.to_vec();
        v.resize(base_end, 0);
        v
    };
    out.extend_from_slice(&section);
    out.resize(new_mtab, 0);
    out.extend_from_slice(&e3[mtab_off..mtab_off + 56 * 864]);
    out.extend_from_slice(&desc_tail);
    out.extend_from_slice(&tail_blobs);
    let pad = align_up(out.len(), 4) - out.len();
    out.resize(out.len() + pad, 0);

    for (k, lo, mut lst) in saved_slots {
        let rec = gtab_off + 32 * k;
        let has_src = lst.contains(&src.model_id);
        if has_src {
            lst.push(new_id);
        }
        if has_src || lo >= base_end {
            let new_lo = out.len() as u32;
            put_le32(&mut out, rec + 20, lst.len() as u32);
            put_le32(&mut out, rec + 24, new_lo);
            for w in lst {
                out.extend_from_slice(&w.to_le_bytes());
            }
        }
    }

    h[2] = out.len() as u32;
    h[3] = new_str_off as u32;
    h[4] = crc32(&out[new_str_off..new_str_off + section.len()]);
    h[5] = section.len() as u32;
    h[6] = new_mtab as u32;
    h[7] = (mcnt + 1) as u32;
    for (i, w) in h.iter().enumerate() {
        put_le32(&mut out, i * 4, *w);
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
    Ok((out, new_id))
}

// ------------------------------------------------------------------ Entry 4 patcher

fn stock_prims_in_use(e4: &[u8]) -> BTreeSet<u32> {
    let w = u32_vec_from_le(e4);
    let dir_off = w[3] as usize;
    let ln = w[dir_off] as usize;
    let off = w[dir_off + 1] as usize;
    let b0 = &w[off..off + ln];
    let mut used = BTreeSet::new();
    let rcnt = b0[0x0a] as usize;
    let roff = b0[0x0b] as usize;
    for k in 0..rcnt {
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

fn sharc_blob0_check(b0: &[u32], max_words: usize) -> Result<(), String> {
    if b0.len() > max_words {
        return Err(format!(
            "Blob 0 is {:#x} words, exceeding SHARC buffer {max_words:#x}.",
            b0.len()
        ));
    }
    let mut w = b0.to_vec();
    let size = w.len();
    let base = SHARC_BLOB0_BASE;
    let rel = |a: u32| (a - base) as usize;

    let check_members = |w: &mut [u32], tab: u32, n: usize, where_s: &str| -> Result<(), String> {
        for m in 0..n {
            let r = rel(tab) + 20 * m;
            for (ln, off_i) in [(w[r + 7], 8), (w[r + 9], 10), (2 * w[r + 11], 12)] {
                if (w[r + off_i] as usize) + (ln as usize) > size {
                    return Err(format!("{where_s} member {m}: field {off_i} past end."));
                }
                w[r + off_i] += base;
            }
            let k = (w[r + 1] >> 1) as usize;
            if 3 * k + (w[r + 2] as usize) > size {
                return Err(format!("{where_s} member {m}: connection list past end."));
            }
            w[r + 2] += base;
            for j in 0..k {
                let c = rel(w[r + 2]) + 3 * j;
                if ((w[c] & !1) as usize) + (w[c + 1] as usize) > size {
                    return Err(format!("{where_s} member {m} connection {j} past end."));
                }
                w[c + 1] += base;
            }
        }
        Ok(())
    };

    if (w[1] as usize) + (w[2] as usize) > size {
        return Err("Blob 0 header field 2 past end.".into());
    }
    w[2] += base;
    if 7 * (w[0x0f] as usize) + (w[0x10] as usize) > size {
        return Err("Blob 0 composite table past end.".into());
    }
    w[0x10] += base;
    if 20 * (w[0x0a] as usize) + (w[0x0b] as usize) > size {
        return Err("Blob 0 root member table past end.".into());
    }
    w[0x0b] += base;
    let rtab = w[0x0b];
    let rcnt = w[0x0a] as usize;
    check_members(&mut w, rtab, rcnt, "root")?;
    if 4 * (w[0x0c] as usize) + (w[0x0d] as usize) > size {
        return Err("Blob 0 field 0xd past end.".into());
    }
    w[0x0d] += base;
    let ncomp = w[0x0f] as usize;
    let ctab = w[0x10];
    for i in 0..ncomp {
        let h = rel(ctab) + 7 * i;
        if 20 * (w[h + 2] as usize) + (w[h + 3] as usize) > size {
            return Err(format!(
                "Blob 0 composite {:#x} members past end.",
                0x600000 + i
            ));
        }
        w[h + 3] += base;
        let mtab = w[h + 3];
        let mcnt = w[h + 2] as usize;
        check_members(&mut w, mtab, mcnt, "composite")?;
        if 4 * (w[h + 4] as usize) + (w[h + 5] as usize) > size {
            return Err(format!(
                "Blob 0 composite {:#x} ports past end.",
                0x600000 + i
            ));
        }
        w[h + 5] += base;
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

    let dst_idx = n_comp;
    let new_ctab = b0.len();
    let dst_start = new_ctab + 7 * (n_comp + 1);
    let delta = dst_start as i64 - src_start as i64;

    let mut slice_w = b0[src_start..src_end].to_vec();
    for m in 0..src_hdr[2] as usize {
        let rbase = 20 * m;
        let c_rel = (slice_w[rbase + 2] as usize) - src_start;
        for j in 0..(slice_w[rbase + 1] >> 1) as usize {
            let v = slice_w[c_rel + 3 * j + 1] as usize;
            if v < src_start || v > src_end {
                return Err("Composite connection offset out of range.".into());
            }
            slice_w[c_rel + 3 * j + 1] = (v as i64 + delta) as u32;
        }
        for col in [2, 8, 10, 12] {
            let v = slice_w[rbase + col] as usize;
            if v < src_start || v > src_end {
                return Err("Composite member offset out of range.".into());
            }
            slice_w[rbase + col] = (v as i64 + delta) as u32;
        }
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
    Ok((b0, 0x600000 + dst_idx as u32))
}

fn fx_host_member(
    b0: &mut [u32],
    comp_id: u32,
    prim_id: u32,
    dm_words: u32,
    pm_words: u32,
    sdram_words: u32,
) -> Result<(), String> {
    let ct = b0[0x10] as usize;
    let base = ct + 7 * ((comp_id - 0x600000) as usize);
    let n_mem = b0[base + 2];
    if n_mem != 3 {
        return Err(format!(
            "Composite {comp_id:#x} has {n_mem} members; expected 3."
        ));
    }
    let r = (b0[base + 3] as usize) + 20;
    let width = b0[r + 7];
    if b0[r + 6] >= 0x600000 || width != 1 || b0[r + 9] != 1 || b0[r + 1] != 0 {
        return Err("FX host member 1 is not a 1-in/1-out primitive.".into());
    }
    if dm_words > 0x38b || pm_words > 0x14e || sdram_words > 0x60400 {
        return Err("Instance DM/PM/SDRAM exceeds mono FX budget.".into());
    }
    b0[r + 6] = prim_id;
    b0[r + 11] = 0;
    for k in 15..20 {
        b0[r + k] = 0;
    }
    b0[r + 13] = dm_words;
    b0[r + 14] = pm_words;
    b0[r + 15] = sdram_words;
    Ok(())
}

fn nam_host_blob(comp_id: u32, params: &[StudioParam]) -> Vec<u32> {
    let n = params.len() as u32;
    let a_off = 0x18u32;
    let data_off = a_off + 10 * 2 * n;
    let c_off = data_off + 3 * n;
    let d_off = c_off + 4 * n;
    let e_off = d_off + 4 * n;
    let end = e_off + 4 * n;

    let mut pm: Vec<u32> = Vec::with_capacity(end as usize);
    pm.extend_from_slice(&[
        a_off,
        0,
        c_off,
        0,
        c_off,
        0,
        d_off,
        0,
        e_off,
        0,
        end,
        0, //
        5 * n,
        2 * n,
        3 * n,
        3 * n,
        n,
        n, //
        2 * n,
        0,
        n,
        n,
        n,
        0,
    ]);
    for (k, p) in params.iter().enumerate() {
        pm.extend_from_slice(&[data_off, 0, k as u32, p.op, 1, 2, 0, 0, 1, 0]);
    }
    for k in 0..n {
        pm.extend_from_slice(&[data_off + 3 * k, 0, n + k, 1, 0, 3, 3, 3, 0, 0]);
    }
    for p in params {
        pm.extend_from_slice(&[0x0e, p.pid, 1]);
    }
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
    debug_assert_eq!(pm.len(), end as usize);

    let v0 = 0x10u32;
    let tree = v0 + 2 * 2 * n;
    let pmo = tree + 4;
    let pin = pmo + pm.len() as u32;
    let ini = pin + 4 * 2 * n;
    let sub = ini + 2 * 3 * n;

    let mut b: Vec<u32> = Vec::with_capacity(sub as usize);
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

fn add_model_entry4(
    e4: &[u8],
    src_blob_index: usize,
    params: &[StudioParam],
    prim_id: u32,
    dm_words: u32,
    pm_words: u32,
    sdram_words: u32,
) -> Result<(Vec<u8>, u32, u32), String> {
    let mut w4 = u32_vec_from_le(e4);
    if w4.len() < 6 || w4[0] != 0x2826_7e5e || w4[1] != 4 || w4[5] as usize != w4.len() {
        return Err("Invalid Entry 4 header.".into());
    }
    let nblobs = w4[2] as usize;
    let dir_off = w4[3] as usize;
    if src_blob_index >= nblobs {
        return Err("Entry 4 source blob index out of range.".into());
    }
    let mut dir_pairs: Vec<(u32, u32)> = (0..nblobs)
        .map(|k| (w4[dir_off + 2 * k], w4[dir_off + 2 * k + 1]))
        .collect();
    let (src_ln, src_off) = dir_pairs[src_blob_index];
    let src_blob = &w4[src_off as usize..(src_off + src_ln) as usize];
    let tl = src_blob[2] as usize;
    let src_comp_id = src_blob[tl + 1];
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
    fx_host_member(
        &mut b0_words,
        new_comp_id,
        prim_id,
        dm_words,
        pm_words,
        sdram_words,
    )?;
    sharc_blob0_check(&b0_words, SHARC_BLOB0_MAX_WORDS)?;
    let new_blob = nam_host_blob(new_comp_id, params);
    added_blobs.push(new_blob);

    if dir_off > 6 {
        w4.truncate(dir_off);
    }
    let new_blob_idx = nblobs as u32;
    let new_nblobs = nblobs + 1;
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
    let out = le_bytes_from_u32(&w4);
    if out.len() > E4_MAX {
        return Err(format!(
            "Entry 4 grew to {:#x}, exceeding partition {E4_MAX:#x}.",
            out.len()
        ));
    }
    Ok((out, new_blob_idx, new_comp_id))
}

fn pmap_slots_without_param(e4: &[u8], blob_index: usize, params: &[E3Param]) -> Vec<u32> {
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

// ------------------------------------------------------------------ Entry 0 patcher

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

fn parse_e0_segments(e0: &[u8]) -> Result<Vec<E0Seg>, String> {
    if e0.len() < 0x34 {
        return Err("Entry 0 too short.".into());
    }
    let magic = le32(e0, 0);
    let size = le32(e0, 4) as usize;
    let ver = le32(e0, 12);
    let nsegs = le32(e0, 16) as usize;
    if magic != 0x230b_0c5e || ver != 2 || nsegs != 7 || size != e0.len() {
        return Err("Unexpected Entry 0 header.".into());
    }
    let mut segs = Vec::with_capacity(nsegs);
    let mut off = 0x34usize;
    for _ in 0..nsegs {
        let slen = le32(e0, off) as usize;
        let dst = le32(e0, off + 4);
        let next_off = le32(e0, off + 8) as usize;
        if next_off != off + 12 + slen || next_off > e0.len() {
            return Err("Entry 0 segment desync.".into());
        }
        segs.push(E0Seg {
            hdr_off: off,
            poff: off + 12,
            slen,
            dst,
            next_off,
        });
        off = next_off;
    }
    Ok(segs)
}

fn e0_vaddr_to_foff(segs: &[E0Seg], va: u32, len: usize) -> Result<usize, String> {
    for s in segs {
        if s.dst <= va && (va - s.dst) as usize + len <= s.slen {
            return Ok(s.poff + (va - s.dst) as usize);
        }
    }
    Err(format!("Entry 0 address {va:#x} (+{len}) not mapped."))
}

fn fx_source_check(e0: &[u8], src: &E3Model, category: u32) -> Result<(), String> {
    let want =
        fx_category_name(category).ok_or_else(|| format!("Invalid FX category {category}."))?;
    if src.meta_category.as_deref() != Some(want) {
        return Err(format!(
            "Source model {} is not in category {want}.",
            src.name
        ));
    }
    let segs = parse_e0_segments(e0)?;
    let a = e0_device(segs[6].dst)?;
    let vu32 = |va: u32| -> Result<u32, String> { Ok(le32(e0, e0_vaddr_to_foff(&segs, va, 4)?)) };
    let ni = src.words[2];
    let t2 = vu32(a.tab2_base_ptr)?;
    let (_, n2) = decode_thumb_movw(&e0[e0_vaddr_to_foff(&segs, a.tab2_cnt_insn, 4)?..])?;
    let mut row_kind = None;
    for i in 0..u32::from(n2) {
        let rva = t2 + 44 * i;
        if vu32(rva)? == ni {
            let fo = e0_vaddr_to_foff(&segs, rva, 44)?;
            row_kind = Some(e0[fo + 22]);
            break;
        }
    }
    if row_kind != Some(0) {
        return Err(format!("Source model {} is not mono in Table 2.", src.name));
    }
    let mut found = Vec::new();
    for idx in 0..E0_BLIST_SLOTS as u32 {
        let lp = vu32(a.blist_ptr_tab + 4 * idx)?;
        let lc = vu32(a.blist_cnt_tab + 4 * idx)?;
        if lp == 0 || lc == 0 {
            continue;
        }
        for k in 0..lc {
            let fo = e0_vaddr_to_foff(&segs, lp + 48 * k, 12)?;
            let mi = le32(e0, fo + 4);
            let ci = le32(e0, fo + 8) as i32;
            if mi == ni {
                found.push((idx / 4, idx % 4, ci));
            }
        }
    }
    if found.len() != 1 || found[0] != (category, 0, -1) {
        return Err(format!(
            "Source model {} browser list check failed: {found:?}.",
            src.name
        ));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn add_model_entry0(
    e0_in: &[u8],
    src_name_idx: u32,
    new_name_idx: u32,
    display_name: &str,
    short_name: &str,
    preset_id: u32,
    dsp_cost: u32,
    n_params: u32,
    folder: (u32, &str),
) -> Result<Vec<u8>, String> {
    let mut e0 = e0_in.to_vec();
    let segs = parse_e0_segments(&e0)?;
    let a = e0_device(segs[6].dst)?;

    let vread = |buf: &[u8], va: u32, ln: usize| -> Result<Vec<u8>, String> {
        let fo = e0_vaddr_to_foff(&segs, va, ln)?;
        Ok(buf[fo..fo + ln].to_vec())
    };
    let vwrite = |buf: &mut [u8], va: u32, data: &[u8]| -> Result<(), String> {
        let fo = e0_vaddr_to_foff(&segs, va, data.len())?;
        buf[fo..fo + data.len()].copy_from_slice(data);
        Ok(())
    };
    let vu32 = |buf: &[u8], va: u32| -> Result<u32, String> {
        Ok(le32(buf, e0_vaddr_to_foff(&segs, va, 4)?))
    };

    // 1. Static Model Table
    let tab1_addr = vu32(&e0, a.tab1_base_ptrs[0])?;
    for &pva in &a.tab1_base_ptrs[1..] {
        if vu32(&e0, pva)? != tab1_addr {
            return Err("Entry 0 Table 1 pointer mismatch.".into());
        }
    }
    let (rd_cnt, tab1_cnt) = decode_thumb_movw(&vread(&e0, a.tab1_cnt_insn, 4)?)?;
    if vu32(&e0, a.tab1_end_ptr)? != tab1_addr + 12 * u32::from(tab1_cnt) {
        return Err("Entry 0 Table 1 end pointer mismatch.".into());
    }
    for &iva in &a.tab1_cnt_m1_insns {
        let (_, c_m1) = decode_thumb_movw(&vread(&e0, iva, 4)?)?;
        if c_m1 != tab1_cnt - 1 {
            return Err("Entry 0 Table 1 count-1 mismatch.".into());
        }
    }
    let mut tab1_raw = vread(&e0, tab1_addr, 12 * usize::from(tab1_cnt))?;
    let mut used_pids = BTreeSet::new();
    let mut found_src = false;
    for i in 0..usize::from(tab1_cnt) {
        let m_idx = le32(&tab1_raw, 12 * i);
        let pid = u16::from_le_bytes([tab1_raw[12 * i + 4], tab1_raw[12 * i + 5]]) as u32;
        used_pids.insert(pid);
        if m_idx == new_name_idx {
            return Err("Entry 0 Table 1 already has new_name_idx.".into());
        }
        if m_idx == src_name_idx {
            found_src = true;
        }
    }
    if !found_src {
        return Err("Source model not found in Entry 0 Table 1.".into());
    }
    if preset_id == 0 || preset_id > 832 || used_pids.contains(&preset_id) {
        return Err(format!("Invalid or already-used preset ID {preset_id}."));
    }
    tab1_raw.extend_from_slice(&new_name_idx.to_le_bytes());
    tab1_raw.extend_from_slice(&(preset_id as u16).to_le_bytes());
    tab1_raw.extend_from_slice(&0u16.to_le_bytes());
    tab1_raw.extend_from_slice(&dsp_cost.to_le_bytes());
    let new_tab1_cnt = tab1_cnt + 1;

    // 2. UI Model Info Table
    let tab2_addr = vu32(&e0, a.tab2_base_ptr)?;
    if vu32(&e0, a.tab2_p5_ptr)? != tab2_addr + 5 {
        return Err("Entry 0 Table 2 +5 pointer mismatch.".into());
    }
    let (rd_t2, tab2_cnt) = decode_thumb_movw(&vread(&e0, a.tab2_cnt_insn, 4)?)?;
    let mut tab2_raw = vread(&e0, tab2_addr, 44 * usize::from(tab2_cnt))?;
    let mut src_row: Option<Vec<u8>> = None;
    for i in 0..usize::from(tab2_cnt) {
        let row = &tab2_raw[44 * i..44 * (i + 1)];
        if le32(row, 0) == src_name_idx {
            src_row = Some(row.to_vec());
            break;
        }
    }
    let mut src_row =
        src_row.ok_or_else(|| "Source model not found in Entry 0 Table 2.".to_string())?;
    let mut sname_bytes = latin1_encode(short_name);
    sname_bytes.truncate(16);
    sname_bytes.resize(16, 0);
    put_le32(&mut src_row, 0, new_name_idx);
    src_row[4..20].copy_from_slice(&sname_bytes);
    put_le32(&mut src_row, 24, n_params);
    put_le32(&mut src_row, 28, n_params);
    put_le32(&mut src_row, 32, n_params);
    put_le32(&mut src_row, 36, 0);
    put_le32(&mut src_row, 40, 0);
    tab2_raw.extend_from_slice(&src_row);
    let new_tab2_cnt = tab2_cnt + 1;

    // 3. UI Browser Lists
    let mut dname_bytes = latin1_encode(display_name);
    dname_bytes.truncate(25);
    dname_bytes.resize(26, 0);
    let mut reloc_lists: Vec<(u32, u32, Vec<u8>)> = Vec::new();
    let mut btype_folder: Option<Vec<u8>> = None;
    for idx in 0..E0_BLIST_SLOTS as u32 {
        let lptr = vu32(&e0, a.blist_ptr_tab + 4 * idx)?;
        let lcnt = vu32(&e0, a.blist_cnt_tab + 4 * idx)?;
        if lptr == 0 || lcnt == 0 {
            continue;
        }
        let mut lraw = vread(&e0, lptr, 48 * lcnt as usize)?;
        let mut matched: Option<(Vec<u8>, i32)> = None;
        for k in 0..lcnt as usize {
            let item = &lraw[48 * k..48 * (k + 1)];
            let btype = le32(item, 0);
            let m_idx = le32(item, 4);
            let c_idx = le32(item, 8) as i32;
            let u12 = u16::from_le_bytes([item[12], item[13]]);
            if m_idx == src_name_idx {
                let mut m_item = item.to_vec();
                let new_u12 = if c_idx == -1 { preset_id as u16 } else { u12 };
                put_le32(&mut m_item, 0, btype);
                put_le32(&mut m_item, 4, new_name_idx);
                put_le32(&mut m_item, 8, c_idx as u32);
                m_item[12..14].copy_from_slice(&new_u12.to_le_bytes());
                m_item[14..40].copy_from_slice(&dname_bytes);
                put_le32(&mut m_item, 40, 1);
                put_le32(&mut m_item, 44, 0);
                matched = Some((m_item, c_idx));
                break;
            }
        }
        if let Some((m_item, c_idx)) = matched {
            if idx / 4 == folder.0 {
                if btype_folder.is_none() && c_idx == -1 {
                    btype_folder = Some(m_item);
                }
            } else {
                lraw.extend_from_slice(&m_item);
                reloc_lists.push((idx, lcnt + 1, lraw));
            }
        }
    }
    let btype_folder = btype_folder
        .ok_or_else(|| "Source model not found in target browser category.".to_string())?;
    let (cat, fname) = folder;
    let nsub = vu32(&e0, a.subcat_cnt + 4 * cat)?;
    let mut fbytes = latin1_encode(fname);
    fbytes.truncate(25);
    fbytes.resize(26, 0);
    let mut existing = None;
    for s in 0..nsub {
        if vread(&e0, a.subcat_names + 104 * cat + 26 * s, 26)? == fbytes {
            existing = Some(s);
            break;
        }
    }
    if let Some(sub) = existing {
        let idx = 4 * cat + sub;
        let lptr = vu32(&e0, a.blist_ptr_tab + 4 * idx)?;
        let lcnt = vu32(&e0, a.blist_cnt_tab + 4 * idx)?;
        let mut lraw = vread(&e0, lptr, 48 * lcnt as usize)?;
        lraw.extend_from_slice(&btype_folder);
        reloc_lists.push((idx, lcnt + 1, lraw));
    } else {
        let sub = nsub;
        if sub >= 4 || vu32(&e0, a.blist_ptr_tab + 4 * (4 * cat + sub))? != 0 {
            return Err(format!("Category {cat} has no free browser folder."));
        }
        vwrite(&mut e0, a.subcat_cnt + 4 * cat, &(sub + 1).to_le_bytes())?;
        vwrite(&mut e0, a.subcat_names + 104 * cat + 26 * sub, &fbytes)?;
        reloc_lists.push((4 * cat + sub, 1, btype_folder));
    }

    // 4. Append relocated tables to seg[6]
    let s6 = segs[6];
    let cur_va = s6.dst + s6.slen as u32;
    let mut appended = Vec::new();
    let new_tab1_addr = cur_va + appended.len() as u32;
    appended.extend_from_slice(&tab1_raw);
    let new_tab2_addr = cur_va + appended.len() as u32;
    appended.extend_from_slice(&tab2_raw);
    let mut blist_addrs = Vec::new();
    for (idx, new_cnt, lbytes) in reloc_lists {
        let l_va = cur_va + appended.len() as u32;
        appended.extend_from_slice(&lbytes);
        blist_addrs.push((idx, new_cnt, l_va));
    }

    for &pva in &a.tab1_base_ptrs {
        vwrite(&mut e0, pva, &new_tab1_addr.to_le_bytes())?;
    }
    vwrite(
        &mut e0,
        a.tab1_end_ptr,
        &(new_tab1_addr + tab1_raw.len() as u32).to_le_bytes(),
    )?;
    vwrite(
        &mut e0,
        a.tab1_cnt_insn,
        &encode_thumb_movw(rd_cnt, new_tab1_cnt),
    )?;
    for &iva in &a.tab1_cnt_m1_insns {
        let (rd_i, _) = decode_thumb_movw(&vread(&e0, iva, 4)?)?;
        vwrite(&mut e0, iva, &encode_thumb_movw(rd_i, new_tab1_cnt - 1))?;
    }
    vwrite(&mut e0, a.tab2_base_ptr, &new_tab2_addr.to_le_bytes())?;
    vwrite(&mut e0, a.tab2_p5_ptr, &(new_tab2_addr + 5).to_le_bytes())?;
    vwrite(
        &mut e0,
        a.tab2_cnt_insn,
        &encode_thumb_movw(rd_t2, new_tab2_cnt),
    )?;
    for (idx, new_cnt, l_va) in blist_addrs {
        vwrite(&mut e0, a.blist_ptr_tab + 4 * idx, &l_va.to_le_bytes())?;
        vwrite(&mut e0, a.blist_cnt_tab + 4 * idx, &new_cnt.to_le_bytes())?;
    }

    let new_s6_slen = s6.slen + appended.len();
    let new_s6_next_off = s6.poff + new_s6_slen;
    let mut out_e0 = e0[..s6.next_off].to_vec();
    out_e0.extend_from_slice(&appended);
    let pad = (4 - (out_e0.len() % 4)) % 4;
    out_e0.resize(out_e0.len() + pad, 0);
    put_le32(&mut out_e0, s6.hdr_off, new_s6_slen as u32);
    put_le32(&mut out_e0, s6.hdr_off + 4, s6.dst);
    put_le32(&mut out_e0, s6.hdr_off + 8, new_s6_next_off as u32);
    let out_e0_len = out_e0.len() as u32;
    put_le32(&mut out_e0, 4, out_e0_len);
    let out_e0 = fix_internal_crcs(&out_e0);
    if out_e0.len() > E0_MAX {
        return Err(format!(
            "Entry 0 grew to {:#x}, exceeding partition {E0_MAX:#x}.",
            out_e0.len()
        ));
    }
    Ok(out_e0)
}

// ------------------------------------------------------------------ Entry 2 patcher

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

fn scan_e2_hooked(e2_raw: &[u8]) -> BTreeSet<u32> {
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

const SHARC_HEAP6_BASE: u32 = 0x0030_d100;
const SHARC_HEAP6_END: u32 = 0x0032_4497;
const BLOB0_STOCK_CRC32: u32 = 0xf49e_d5fc;
const BLOB0_EXPANDED_CRC32: u32 = 0xd86e_63e8;
const HEAP6_STOCK_CRC32: u32 = 0xba66_2816;
const HEAP6_MID_CRC32: u32 = 0x8895_9780;
const HEAP6_EXPANDED_CRC32: u32 = 0x9d15_9c12;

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

fn expand_sharc_blob0_buffer(e2_raw: &[u8]) -> Result<Vec<u8>, String> {
    let mut w = u32_vec_from_le(e2_raw);
    if w.len() <= 41976 {
        return Err("Entry 2 too short for Blob 0 buffer expansion.".into());
    }
    let pair_crc = crc32_words(&[w[37192], w[37193]]);
    if pair_crc != BLOB0_STOCK_CRC32 && pair_crc != BLOB0_EXPANDED_CRC32 {
        return Err("Unexpected Entry 2 Blob 0 buffer size words.".into());
    }
    let (mut hi, mut lo) = (w[37192], w[37193]);
    patch_sharc_imm32(&mut hi, &mut lo, SHARC_BLOB0_MAX_WORDS as u32);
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

fn inject_sharc_ldr_blocks(e2_raw: &[u8], new_blocks: &[u32]) -> Result<Vec<u8>, String> {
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

// ------------------------------------------------------------------ Top-level entry patcher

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

/// Patch stock Entries `{0, 2 (raw, non-swapped!), 3, 4}` for the validated `.ohx` and linked SHARC image.
/// Note: `stock_e0`, `stock_e3`, `stock_e4` are little-endian (swapped); `stock_e2_raw` is raw
/// L6IA payload bytes (which are already little-endian SHARC LDR words before `l6ia::swap32`).
#[allow(clippy::too_many_arguments)]
pub fn patch_studio_entries(
    stock_e0: &[u8],
    stock_e2_raw: &[u8],
    stock_e3: &[u8],
    stock_e4: &[u8],
    info: &OhxInfo,
    spec: &StudioSpec,
    linked: &super::link::LinkedStudio,
    pm_base: u32,
    dm_aligned: u32,
) -> Result<PatchedEntries, String> {
    let e3_info = parse_entry3_full(stock_e3)?;
    if e3_info.models.iter().any(|m| m.name == MODEL_NAME) {
        return Err(format!("{MODEL_NAME} is already in this image."));
    }
    if stock_prims_in_use(stock_e4).contains(&PRIM_ID) {
        return Err(format!("Primitive {PRIM_ID:#06x} is already in use."));
    }

    let params = studio_params(info);
    let cat = spec.hx_cat;
    let clone_crc = fx_clone_crc32(cat).ok_or_else(|| format!("Unsupported FX category {cat}."))?;
    let src = find_model_by_crc32(&e3_info, clone_crc, "category")?;
    let hm = find_model_by_crc32(&e3_info, HOST_MODEL_CRC32, "host")?;
    fx_source_check(stock_e0, src, cat)?;

    let (new_e4, blob, _comp) = add_model_entry4(
        stock_e4,
        hm.blob_index as usize,
        &params,
        PRIM_ID,
        spec.dm_words,
        spec.pm_words,
        spec.sdram_words,
    )?;

    let (new_e3, model_id) = add_model_entry3(
        stock_e3,
        src,
        MODEL_NAME,
        &spec.display_name,
        blob,
        &params,
        FX_MODEL_META_DROP,
    )?;
    let chk = parse_entry3_full(&new_e3)?;
    let m = &chk.models[model_id as usize];
    let orphans = pmap_slots_without_param(&new_e4, blob as usize, &m.params);
    if !orphans.is_empty() {
        return Err(format!("Orphaned parameter map slots: {orphans:?}."));
    }

    let new_e0 = add_model_entry0(
        stock_e0,
        src.words[2],
        m.words[2],
        &spec.display_name,
        &spec.short_name,
        DEFAULT_PRESET_ID,
        spec.dsp_cost,
        params.len() as u32,
        (cat, DEFAULT_FOLDER),
    )?;

    let hooked = scan_e2_hooked(stock_e2_raw);
    if hooked.contains(&PRIM_ADDR) {
        return Err(format!(
            "Primitive {PRIM_ID:#06x} is already hooked in Entry 2."
        ));
    }
    let e2_exp = expand_sharc_blob0_buffer(stock_e2_raw)?;
    let ldr_words = build_ldr_blocks(linked, pm_base)?;
    let e2_patched_raw = inject_sharc_ldr_blocks(&e2_exp, &ldr_words)?;
    let e2_bytes = e2_patched_raw.len();
    let e2_swapped = super::hxf::swap32(&e2_patched_raw);

    Ok(PatchedEntries {
        e0: new_e0,
        e2_swapped,
        e3_bytes: new_e3.len(),
        e3: new_e3,
        e4: new_e4,
        preset_id: DEFAULT_PRESET_ID,
        category: fx_category_name(cat).unwrap_or("modulation"),
        display_name: spec.display_name.clone(),
        dsp_cost: spec.dsp_cost,
        pm_base,
        dm_base: dm_aligned,
        entry_pc: linked.entry,
        e2_bytes,
    })
}
