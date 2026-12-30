// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Derived from proto/hxtra/tools/patch_studio.py
// (Copyright (C) 2026 Derek Bui & Sound Studio contributors, GPL-3.0-or-later;
// ported to Rust for open-sound-studio, 2026-12-30).
//! Sound Studio parameter metadata mapping to HX Stomp Entry 3 / Entry 4 parameter descriptors.

use super::ohx::{OhxInfo, OhxParam};
use super::patch::ascii_clean;
use std::collections::{BTreeMap, BTreeSet, HashMap};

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

fn round_py(v: f32) -> i64 {
    f64::from(v).round_ties_even() as i64
}

fn collect_ui_items(ui: &serde_json::Value) -> HashMap<usize, &serde_json::Value> {
    let mut ui_items = HashMap::new();
    let Some(pages) = ui.get("pages").and_then(|v| v.as_array()) else {
        return ui_items;
    };
    for page in pages {
        collect_page_items(page, &mut ui_items);
    }
    ui_items
}

fn collect_page_items<'a>(
    page: &'a serde_json::Value,
    out: &mut HashMap<usize, &'a serde_json::Value>,
) {
    let Some(items) = page.get("items").and_then(|v| v.as_array()) else {
        return;
    };
    for it in items {
        if it.get("widget").and_then(|v| v.as_str()) == Some("meter") {
            continue;
        }
        if let Some(p) = it.get("p").and_then(|v| v.as_u64()) {
            out.insert(p as usize, it);
        }
    }
}

struct ParamUi {
    label: String,
    short: String,
    unit: String,
    widget: String,
    options: Vec<String>,
    choices: BTreeMap<i64, String>,
}

fn opt_str<'a>(it: Option<&'a serde_json::Value>, key: &str) -> Option<&'a str> {
    it.and_then(|v| v.get(key))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
}

fn clean_or_default(raw: Option<&str>, limit: usize, fallback: String) -> String {
    let Some(s) = raw else {
        return fallback;
    };
    let c = ascii_clean(s, limit);
    if c.is_empty() {
        fallback
    } else {
        c
    }
}

fn parse_options(it: Option<&serde_json::Value>) -> Vec<String> {
    it.and_then(|v| v.get("options"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|x| x.as_str().map_or_else(|| x.to_string(), str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

fn parse_choices(it: Option<&serde_json::Value>) -> BTreeMap<i64, String> {
    let mut map = BTreeMap::new();
    let Some(arr) = it.and_then(|v| v.get("choices")).and_then(|v| v.as_array()) else {
        return map;
    };
    for ch in arr {
        let Some(pair) = ch.as_array().filter(|p| p.len() >= 2) else {
            continue;
        };
        if let Some(num) = pair[1].as_f64() {
            let lbl = pair[0]
                .as_str()
                .map_or_else(|| pair[0].to_string(), str::to_string);
            map.insert(num.round_ties_even() as i64, ascii_clean(&lbl, 16));
        }
    }
    map
}

fn extract_param_ui(k: usize, p: &OhxParam, it: Option<&serde_json::Value>) -> ParamUi {
    let is_tempo = (p.flags & 4) != 0;
    let def_label = if is_tempo {
        "Tempo".to_string()
    } else {
        format!("Param {}", k + 1)
    };
    let def_short = if is_tempo {
        "Tempo".to_string()
    } else {
        format!("P{}", k + 1)
    };
    let label = clean_or_default(opt_str(it, "label"), 20, def_label);
    let short = clean_or_default(opt_str(it, "short").or(Some(&label)), 8, def_short);
    let unit_def = if is_tempo { "bpm" } else { "" };
    let unit = opt_str(it, "unit").unwrap_or(unit_def).trim().to_string();
    let widget = opt_str(it, "widget").unwrap_or("").trim().to_string();
    ParamUi {
        label,
        short,
        unit,
        widget,
        options: parse_options(it),
        choices: parse_choices(it),
    }
}

fn unique_param_name(k: usize, label: &str, used: &mut BTreeSet<String>) -> String {
    let base = format!("StudioP{}_{}", k + 1, slug(label));
    let mut name = base.clone();
    let mut suffix = 2u32;
    while used.contains(&name) {
        name = format!("{base}_{suffix}");
        suffix += 1;
    }
    used.insert(name.clone());
    name
}

type ParamEncoding = (u32, u32, u32, u32, Vec<StudioParamMeta>);

fn is_toggle_ui(ui: &ParamUi) -> bool {
    if ui.widget == "toggle" || ui.widget == "switch" {
        return true;
    }
    ui.widget != "menu" && ui.choices.is_empty() && ui.options.len() <= 2
}

fn is_bool_param(p: &OhxParam, ui: &ParamUi) -> bool {
    let binary_int = (p.flags & 2) != 0 && p.min == 0.0 && p.max == 1.0;
    binary_int && is_toggle_ui(ui)
}

fn pick_bool_label(ui: &ParamUi, key: i64, fallback: &str) -> String {
    let idx = key as usize;
    ui.choices
        .get(&key)
        .filter(|s| !s.is_empty())
        .cloned()
        .or_else(|| {
            ui.options
                .get(idx)
                .map(|s| ascii_clean(s, 12))
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| fallback.into())
}

fn encode_bool_param(p: &OhxParam, ui: &ParamUi) -> ParamEncoding {
    let meta = vec![
        meta_str("displayName", ui.label.clone()),
        meta_str("displayNameShort", ui.short.clone()),
        meta_str("false", pick_bool_label(ui, 0, "Off")),
        meta_str("true", pick_bool_label(ui, 1, "On")),
    ];
    (1, 0, 0, u32::from(p.default >= 0.5), meta)
}

fn encode_list_param(p: &OhxParam, ui: &ParamUi) -> ParamEncoding {
    let mn_i = round_py(p.min);
    let mx_i = round_py(p.max);
    let df_i = round_py(p.default);
    let mut meta = vec![
        meta_str("displayName", ui.label.clone()),
        meta_str("displayNameShort", ui.short.clone()),
        meta_str("displayType", "list".into()),
    ];
    for (idx, v) in (mn_i..=mx_i).enumerate() {
        let opt = ui
            .choices
            .get(&v)
            .filter(|s| !s.is_empty())
            .cloned()
            .or_else(|| {
                ui.options
                    .get(idx)
                    .map(|s| ascii_clean(s, 16))
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or_else(|| v.to_string());
        meta.push(meta_str(&v.to_string(), opt));
    }
    (2, mn_i as u32, mx_i as u32, df_i as u32, meta)
}

fn encode_float_param(p: &OhxParam, ui: &ParamUi) -> ParamEncoding {
    let ul = ui.unit.to_lowercase();
    let dtype = if ul == "hz" {
        "hz"
    } else if ul == "db" {
        "db"
    } else if ui.unit == "%" && p.min == 0.0 && p.max == 1.0 {
        "percent"
    } else {
        "tenths"
    };
    let meta = vec![
        meta_str("displayName", ui.label.clone()),
        meta_str("displayNameShort", ui.short.clone()),
        meta_str("displayType", dtype.into()),
    ];
    (
        3,
        p.min.to_bits(),
        p.max.to_bits(),
        p.default.to_bits(),
        meta,
    )
}

fn is_list_param(p: &OhxParam, ui: &ParamUi) -> bool {
    if (p.flags & 2) == 0 {
        return false;
    }
    !ui.choices.is_empty() || !ui.options.is_empty() || (round_py(p.max) - round_py(p.min)) <= 32
}

fn encode_param(p: &OhxParam, ui: &ParamUi) -> ParamEncoding {
    if is_bool_param(p, ui) {
        return encode_bool_param(p, ui);
    }
    if is_list_param(p, ui) {
        encode_list_param(p, ui)
    } else {
        encode_float_param(p, ui)
    }
}

pub fn studio_params(info: &OhxInfo) -> Vec<StudioParam> {
    let ui_items = collect_ui_items(&info.ui);
    let mut out = Vec::with_capacity(info.params.len());
    let mut used_names = BTreeSet::new();
    for (k, p) in info.params.iter().enumerate() {
        let ui = extract_param_ui(k, p, ui_items.get(&k).copied());
        let pname = unique_param_name(k, &ui.label, &mut used_names);
        let (ty, mn_w, mx_w, df_w, meta) = encode_param(p, &ui);
        let slot = (k + 1) as u32;
        let op = match ty {
            2 => 0x0b,
            1 => 0x0d,
            _ => 0x0a,
        };
        out.push(StudioParam {
            slot,
            pid: (5 + k) as u32,
            state: format!("{pname}State"),
            name: pname,
            ptype: ty,
            op,
            raw: [0, 0, 0, ty, slot, mn_w, mx_w, df_w],
            meta,
            default_word: df_w,
        });
    }
    out
}
