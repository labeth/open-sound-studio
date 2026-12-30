// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! In-browser HX Stomp 3.80.0 firmware patcher and RAM-run planner (`HX_NAM_SLOTS=0`).
//!
//! Produces the exact same L6IA entries, `.hxf` bytes, SDRAM regions, and eMMC CRC checks as
//! `HX_NAM_SLOTS=0 python3 hxtra/tools/patch_studio.py` + `hxtra/tools/hxf_ram.py plan`,
//! entirely inside WebAssembly with no server and no native compiler installation.

pub mod entry0;
pub mod entry2;
pub mod entry3;
pub mod entry4;
pub mod hxf;
pub mod link;
pub mod md5;
pub mod ohx;
pub mod params;
pub mod patch;
pub mod ramplan;

use hxf::{
    get_entry_raw, get_entry_swapped, pack_hxf, parse_l6ia, rebuild_l6ia, swap32, unpack_stock_hxf,
    verify_l6ia,
};
use link::{link_studio_zero_slots, parse_ohx, validate_ohx};
use patch::{patch_studio_entries, LinkedBundle, PatchedEntries, StockEntries, E3_SAFE_MAX};
use ramplan::{plan_ram_run, RamPlan, RamRegion};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const CACHE_MAGIC: &[u8; 4] = b"HXS1";

/// Compact cached representation of the user's stock HX Stomp 3.80.0 `.hxf`: only the 4 entries
/// touched by Sound Studio patching (Entries 0, 2 raw, 3, 4; ~14 MiB total). Kept locally in
/// the browser's IndexedDB so the user selects their `.hxf` once and rebuilds stay fast.
#[derive(Clone)]
pub struct StockCache {
    pub md5: String,
    pub unit: String,
    pub e0: Vec<u8>,
    pub e2_raw: Vec<u8>,
    pub e3: Vec<u8>,
    pub e4: Vec<u8>,
}

impl StockCache {
    pub fn from_stock_hxf(raw_hxf: &[u8]) -> Result<Self, String> {
        let unpacked = unpack_stock_hxf(raw_hxf)?;
        let entries = parse_l6ia(&unpacked.l6ia)?;
        if entries.len() != 15 {
            return Err(format!(
                "Expected 15 L6IA entries in stock firmware, found {}.",
                entries.len()
            ));
        }
        let unit = if unpacked.product == hxf::PRODUCT_STOMP_XL {
            "HX Stomp XL"
        } else {
            "HX Stomp"
        };
        Ok(Self {
            md5: unpacked.md5_hex,
            unit: unit.into(),
            e0: get_entry_swapped(&unpacked.l6ia, &entries, 0)?,
            e2_raw: get_entry_raw(&unpacked.l6ia, &entries, 2)?.to_vec(),
            e3: get_entry_swapped(&unpacked.l6ia, &entries, 3)?,
            e4: get_entry_swapped(&unpacked.l6ia, &entries, 4)?,
        })
    }

    /// Binary format for IndexedDB persistence:
    /// `[b"HXS1"][32-byte ASCII md5][u32 e0][u32 e2_raw][u32 e3][u32 e4][e0][e2_raw][e3][e4]`
    pub fn to_bytes(&self) -> Vec<u8> {
        let total = 4 + 32 + 16 + self.e0.len() + self.e2_raw.len() + self.e3.len() + self.e4.len();
        let mut out = Vec::with_capacity(total);
        out.extend_from_slice(CACHE_MAGIC);
        let mut md5_b = [0u8; 32];
        let src = self.md5.as_bytes();
        let n = src.len().min(32);
        md5_b[..n].copy_from_slice(&src[..n]);
        out.extend_from_slice(&md5_b);
        for slice in [&self.e0, &self.e2_raw, &self.e3, &self.e4] {
            out.extend_from_slice(&(slice.len() as u32).to_le_bytes());
        }
        out.extend_from_slice(&self.e0);
        out.extend_from_slice(&self.e2_raw);
        out.extend_from_slice(&self.e3);
        out.extend_from_slice(&self.e4);
        out
    }

    pub fn from_bytes(raw: &[u8]) -> Result<Self, String> {
        if raw.len() < 52 || &raw[..4] != CACHE_MAGIC {
            return Err("Invalid cached HX Stomp firmware data.".into());
        }
        let md5 = String::from_utf8_lossy(&raw[4..36]).into_owned();
        if md5 != hxf::STOCK_STOMP_MD5 {
            return Err("Cached firmware MD5 does not match stock HX Stomp 3.80.0.".into());
        }
        let l0 = hxf::le32(raw, 36) as usize;
        let l2 = hxf::le32(raw, 40) as usize;
        let l3 = hxf::le32(raw, 44) as usize;
        let l4 = hxf::le32(raw, 48) as usize;
        if 52 + l0 + l2 + l3 + l4 != raw.len() {
            return Err("Cached HX Stomp firmware data is truncated.".into());
        }
        let mut o = 52;
        let e0 = raw[o..o + l0].to_vec();
        o += l0;
        let e2_raw = raw[o..o + l2].to_vec();
        o += l2;
        let e3 = raw[o..o + l3].to_vec();
        o += l3;
        let e4 = raw[o..o + l4].to_vec();
        Ok(Self {
            md5,
            unit: "HX Stomp".into(),
            e0,
            e2_raw,
            e3,
            e4,
        })
    }
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StompOpts {
    #[serde(default)]
    pub allow_stereo_fold: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionMeta {
    pub addr: u32,
    pub label: String,
    pub offset: usize,
    pub length: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RamBuildReport {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preset_id: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dsp_cost: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub e2_bytes: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub e3_bytes: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overlay_sectors: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_bytes: Option<usize>,
    #[serde(default)]
    pub regions: Vec<RegionMeta>,
    #[serde(default)]
    pub checks: Vec<[u32; 4]>,
}

fn pack_plan_regions(
    plan_regions: Vec<RamRegion>,
    total_bytes: usize,
) -> (Vec<RegionMeta>, Vec<u8>) {
    let mut blob = Vec::with_capacity(total_bytes);
    let mut regions = Vec::with_capacity(plan_regions.len());
    for r in plan_regions {
        let offset = blob.len();
        let length = r.bytes.len();
        blob.extend_from_slice(&r.bytes);
        regions.push(RegionMeta {
            addr: r.addr,
            label: r.label,
            offset,
            length,
        });
    }
    (regions, blob)
}

fn make_ram_report(plan: RamPlan, patched: &PatchedEntries) -> (RamBuildReport, Vec<u8>) {
    let (regions, blob) = pack_plan_regions(plan.regions, plan.summary.total_bytes);
    let rep = RamBuildReport {
        ok: true,
        error: None,
        unit: Some(plan.summary.unit),
        display_name: Some(patched.display_name.clone()),
        category: Some(patched.category.into()),
        preset_id: Some(patched.preset_id),
        dsp_cost: Some(patched.dsp_cost),
        e2_bytes: Some(patched.e2_bytes),
        e3_bytes: Some(patched.e3_bytes),
        overlay_sectors: Some(plan.summary.overlay_sectors),
        total_bytes: Some(plan.summary.total_bytes),
        regions,
        checks: plan.checks,
    };
    (rep, blob)
}

fn link_and_patch(
    stock: &StockEntries<'_>,
    ohx_bytes: &[u8],
    opts: &StompOpts,
) -> Result<PatchedEntries, String> {
    let info = parse_ohx(ohx_bytes)?;
    let spec = validate_ohx(&info, opts.allow_stereo_fold)?;
    let (linked, pm_base, dm_aligned) = link_studio_zero_slots(&info, &spec)?;
    patch_studio_entries(
        stock,
        &LinkedBundle {
            info: &info,
            spec: &spec,
            linked: &linked,
            pm_base,
            dm_aligned,
        },
    )
}

/// Build the exact RAM-run plan (SDRAM regions + eMMC checks) from cached stock entries and `.ohx`.
pub fn build_ram_from_cache(
    stock: &StockCache,
    ohx_bytes: &[u8],
    opts: &StompOpts,
) -> Result<(RamBuildReport, Vec<u8>), String> {
    let entries = StockEntries {
        e0: &stock.e0,
        e2_raw: &stock.e2_raw,
        e3: &stock.e3,
        e4: &stock.e4,
    };
    let patched = link_and_patch(&entries, ohx_bytes, opts)?;
    let stock_e2_swapped = swap32(&stock.e2_raw);
    let plan = plan_ram_run(
        &stock.e0,
        &patched.e0,
        &[
            (2, &stock_e2_swapped, &patched.e2_swapped),
            (3, &stock.e3, &patched.e3),
            (4, &stock.e4, &patched.e4),
        ],
    )?;
    Ok(make_ram_report(plan, &patched))
}

/// Full `.hxf` -> patched L6IA + patched `.hxf` + RAM-run plan (used to prove exact byte-for-byte
/// equality with `HX_NAM_SLOTS=0 python3 hxtra/tools/patch_studio.py` + `hxf_ram.py plan`).
pub fn patch_full_hxf(
    stock_hxf: &[u8],
    ohx_bytes: &[u8],
    opts: &StompOpts,
) -> Result<(Vec<u8>, Vec<u8>, RamPlan), String> {
    let unpacked = unpack_stock_hxf(stock_hxf)?;
    let entries = parse_l6ia(&unpacked.l6ia)?;
    let stock_e0 = get_entry_swapped(&unpacked.l6ia, &entries, 0)?;
    let stock_e2_raw = get_entry_raw(&unpacked.l6ia, &entries, 2)?;
    let stock_e2_swapped = swap32(stock_e2_raw);
    let stock_e3 = get_entry_swapped(&unpacked.l6ia, &entries, 3)?;
    let stock_e4 = get_entry_swapped(&unpacked.l6ia, &entries, 4)?;
    let stock = StockEntries {
        e0: &stock_e0,
        e2_raw: stock_e2_raw,
        e3: &stock_e3,
        e4: &stock_e4,
    };
    let patched = link_and_patch(&stock, ohx_bytes, opts)?;

    let mut replaced = BTreeMap::new();
    replaced.insert(0u32, patched.e0.clone());
    replaced.insert(2u32, patched.e2_swapped.clone());
    replaced.insert(3u32, patched.e3.clone());
    replaced.insert(4u32, patched.e4.clone());
    let new_l6ia = rebuild_l6ia(&unpacked.l6ia, &replaced)?;
    verify_l6ia(&new_l6ia, Some(E3_SAFE_MAX))?;
    let new_hxf = pack_hxf(&new_l6ia, stock_hxf)?;

    let plan = plan_ram_run(
        &stock_e0,
        &patched.e0,
        &[
            (2, &stock_e2_swapped, &patched.e2_swapped),
            (3, &stock_e3, &patched.e3),
            (4, &stock_e4, &patched.e4),
        ],
    )?;
    Ok((new_l6ia, new_hxf, plan))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_hxf_matches(our_l6ia: &[u8], our_hxf: &[u8], cli_hxf: &[u8]) {
        let cli_unpacked = hxf::unpack_any_hxf(cli_hxf, None).expect("unpack cli hxf");
        assert_eq!(our_l6ia, cli_unpacked.l6ia.as_slice(), "L6IA bytes differ!");
        let our_chunks = hxf::parse_hxf_chunks(our_hxf).expect("parse our chunks");
        let cli_chunks = hxf::parse_hxf_chunks(cli_hxf).expect("parse cli chunks");
        assert_eq!(our_chunks.len(), cli_chunks.len());
        for (oc, cc) in our_chunks.iter().zip(cli_chunks.iter()) {
            assert_eq!(oc.id, cc.id);
            if &oc.id != b"data" {
                assert_eq!(oc.body, cc.body, "HXF chunk {:?} differs!", oc.id);
            }
        }
        let our_rt = hxf::unpack_any_hxf(our_hxf, None).expect("round-trip unpack");
        assert_eq!(our_rt.l6ia, cli_unpacked.l6ia, "Round-trip L6IA differs!");
    }

    fn assert_plan_matches(rep: &RamBuildReport, blob: &[u8], ctx: (&RamPlan, &str)) {
        let (plan, cli_plan_dir) = ctx;
        let cli_meta: serde_json::Value = serde_json::from_slice(
            &std::fs::read(std::path::Path::new(cli_plan_dir).join("plan.json"))
                .expect("read cli plan.json"),
        )
        .expect("parse cli plan.json");
        let cli_regions = cli_meta["regions"].as_array().expect("cli regions");
        assert_eq!(rep.regions.len(), cli_regions.len());
        assert_eq!(plan.regions.len(), cli_regions.len());
        for (i, (r, cr)) in rep.regions.iter().zip(cli_regions.iter()).enumerate() {
            assert_eq!(u64::from(r.addr), cr["addr"].as_u64().unwrap());
            let cli_bytes = std::fs::read(
                std::path::Path::new(cli_plan_dir).join(cr["file"].as_str().unwrap()),
            )
            .expect("read cli region");
            assert_eq!(
                &blob[r.offset..r.offset + r.length],
                cli_bytes.as_slice(),
                "Region {i} differs!"
            );
            assert_eq!(
                plan.regions[i].bytes, cli_bytes,
                "Full-plan region {i} differs!"
            );
        }
        let cli_checks: Vec<[u32; 4]> =
            serde_json::from_value(cli_meta["checks"].clone()).expect("cli checks");
        assert_eq!(rep.checks, cli_checks, "eMMC checks differ!");
    }

    #[test]
    fn matches_cli_build_byte_for_byte_when_firmware_given() {
        let Ok(stock_path) = std::env::var("STOMP_TEST_STOCK_HXF") else {
            return;
        };
        let ohx = std::fs::read(std::env::var("STOMP_TEST_OHX").expect("STOMP_TEST_OHX")).unwrap();
        let stock_hxf = std::fs::read(&stock_path).expect("read stock hxf");
        let cli_hxf = std::fs::read(std::env::var("STOMP_TEST_CLI_HXF").unwrap()).unwrap();
        let cli_plan_dir = std::env::var("STOMP_TEST_CLI_PLAN").expect("STOMP_TEST_CLI_PLAN");
        let opts = StompOpts {
            allow_stereo_fold: std::env::var("STOMP_TEST_FOLD").is_ok_and(|v| v == "1"),
        };

        let (our_l6ia, our_hxf, plan) =
            patch_full_hxf(&stock_hxf, &ohx, &opts).expect("patch_full_hxf");
        assert_hxf_matches(&our_l6ia, &our_hxf, &cli_hxf);

        let cache = StockCache::from_stock_hxf(&stock_hxf).expect("from_stock_hxf");
        let restored = StockCache::from_bytes(&cache.to_bytes()).expect("from_bytes");
        let (rep, blob) =
            build_ram_from_cache(&restored, &ohx, &opts).expect("build_ram_from_cache");
        assert!(rep.ok);
        assert_plan_matches(&rep, &blob, (&plan, &cli_plan_dir));

        if let Ok(out_hxf) = std::env::var("STOMP_TEST_OUT_HXF") {
            std::fs::write(&out_hxf, &our_hxf).expect("write out hxf");
        }
    }
}
