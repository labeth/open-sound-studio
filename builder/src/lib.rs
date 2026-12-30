// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! `soundc` for the browser, with the simulator that measures a sound. The page calls [`build`] with
//! a request as JSON; Faust is another WebAssembly module, which this one asks for its C code through
//! the page (`host`). Texts go both ways in buffers of [`alloc`].
pub mod stomp;

use serde::{Deserialize, Serialize};
use soundc::faust::{patch_library, Faust, FaustOutput, Job};
use soundc::{Built, Lang, Request, Severity};
use std::cell::RefCell;
use std::collections::BTreeMap;

thread_local! {
    /// The module of the last build, and its report or the last text.
    static MODULE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static TEXT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    /// Cached stock HX Stomp 3.80.0 entries (Entries 0, 2, 3, 4) and last binary blob.
    static STOMP_STOCK: RefCell<Option<stomp::StockCache>> = const { RefCell::new(None) };
    static STOMP_BLOB: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// As `BuildRequest` in src/lib/unitbuild.ts.
#[derive(Deserialize)]
struct Asked {
    source: String,
    lang: String,
    name: String,
    ui: Option<String>,
    presets: Option<String>,
    experimental: bool,
    #[serde(default, alias = "blockSize")]
    block_size: Option<u32>,
}

/// What Faust is asked for, and what it gives.
#[derive(Serialize)]
struct Program<'a> {
    name: &'a str,
    source: &'a str,
    files: BTreeMap<&'a str, &'a str>,
    args: Vec<&'static str>,
}
#[derive(Deserialize)]
struct Compiled {
    c: String,
    json: String,
    /// Faust's message; empty when it worked.
    error: String,
}

#[derive(Serialize)]
struct Note {
    severity: &'static str,
    file: String,
    line: u32,
    col: u32,
    message: String,
}
#[derive(Serialize)]
struct Report {
    ok: bool,
    diagnostics: Vec<Note>,
}

#[cfg(target_arch = "wasm32")]
mod host {
    #[link(wasm_import_module = "host")]
    extern "C" {
        /// Runs Faust: takes a `Program` as JSON, leaves a `Compiled` as JSON in a buffer of
        /// `alloc`, and gives its address; `written` tells its length.
        fn faust(at: *const u8, len: usize) -> *mut u8;
        fn written() -> usize;
        /// So many blocks of so many are measured.
        fn measured(done: usize, of: usize);
    }
    // TRLC-LINKS: REQ-SND-730
    pub fn progress(done: usize, of: usize) {
        // SAFETY: two numbers; the page only shows them.
        unsafe { measured(done, of) }
    }
    // TRLC-LINKS: REQ-SND-729
    pub fn run(program: &[u8]) -> Vec<u8> {
        // SAFETY: the page keeps to the contract above, with a buffer nobody else has.
        unsafe {
            let at = faust(program.as_ptr(), program.len());
            super::taken(at, written())
        }
    }
}
/// Off the page there is no Faust; the tests build C.
#[cfg(not(target_arch = "wasm32"))]
mod host {
    // TRLC-LINKS: REQ-SND-729
    pub fn run(_: &[u8]) -> Vec<u8> {
        br#"{"c":"","json":"","error":"Faust runs in the page only."}"#.to_vec()
    }
    // TRLC-LINKS: REQ-SND-730
    pub fn progress(_: usize, _: usize) {}
}

struct Page;
impl Faust for Page {
    // TRLC-LINKS: REQ-SND-729
    fn compile(&self, job: &Job<'_>) -> Result<FaustOutput, String> {
        let files = &job.source.files;
        let program = Program {
            name: job.name,
            source: &job.source.text,
            files: files.iter().map(|f| (&*f.name, &*f.text)).collect(),
            args: job.program.args(),
        };
        let asked = serde_json::to_vec(&program).map_err(|e| e.to_string())?;
        let out: Compiled =
            serde_json::from_slice(&host::run(&asked)).map_err(|e| e.to_string())?;
        if out.error.is_empty() {
            Ok(FaustOutput {
                c: out.c,
                json: out.json,
            })
        } else {
            Err(out.error)
        }
    }
}

// TRLC-LINKS: REQ-SND-729
fn request(asked: Asked) -> Request {
    let lang = if asked.lang == "c" {
        Lang::C
    } else {
        Lang::Faust
    };
    Request {
        ui: asked.ui,
        presets: asked.presets,
        experimental: asked.experimental,
        block_size: asked.block_size.unwrap_or(soundpack::Module::DEFAULT_BLOCK),
        progress: host::progress,
        ..Request::new(asked.source, lang, asked.name)
    }
}

// TRLC-LINKS: REQ-SND-702, REQ-SND-729
fn report(built: Built) -> Report {
    let word = |s| match s {
        Severity::Error => "error",
        Severity::Warning => "warning",
        Severity::Info => "info",
    };
    let notes = built.diagnostics.into_iter().map(|d| Note {
        severity: word(d.severity),
        file: d.file,
        line: d.line,
        col: d.col,
        message: d.message,
    });
    Report {
        ok: built.ohx.is_some(),
        diagnostics: notes.collect(),
    }
}

/// A buffer of `len` bytes; the call that gets it takes it back.
// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// # Safety
/// `at` comes from [`alloc`] with this length and is not used afterwards.
// TRLC-LINKS: REQ-SND-729
unsafe fn taken(at: *mut u8, len: usize) -> Vec<u8> {
    // SAFETY: the caller's contract: this is the box that `alloc` gave away.
    unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(at, len)) }.into_vec()
}

/// Build a module. The report is the text afterwards, and [`module`] the file if there is one.
///
/// # Safety
/// `at` is a buffer of [`alloc`] with a request of `len` bytes.
// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub unsafe extern "C" fn build(at: *mut u8, len: usize) {
    // SAFETY: the caller's contract.
    let asked = unsafe { taken(at, len) };
    let mut built = match serde_json::from_slice(&asked) {
        Ok(asked) => soundc::build(&Page, &request(asked)),
        Err(e) => Built {
            diagnostics: vec![soundc::Diagnostic::error(e.to_string())],
            ..Built::default()
        },
    };
    MODULE.set(built.ohx.clone().unwrap_or_default());
    built.module = None;
    TEXT.set(serde_json::to_vec(&report(built)).unwrap_or_default());
}

/// A standard library of Faust as soundc uses it: the name and the text in one buffer. The new text
/// is the text afterwards.
///
/// # Safety
/// `at` is a buffer of [`alloc`] of `name + len` bytes.
// TRLC-LINKS: REQ-SND-701, REQ-SND-729
#[no_mangle]
pub unsafe extern "C" fn patch(at: *mut u8, name: usize, len: usize) {
    // SAFETY: the caller's contract.
    let both = unsafe { taken(at, name + len) };
    let (file, text) = both.split_at(name);
    let text = patch_library(
        &String::from_utf8_lossy(file),
        &String::from_utf8_lossy(text),
    );
    TEXT.set(text.into_bytes());
}

// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub extern "C" fn text() -> *const u8 {
    TEXT.with_borrow(Vec::as_ptr)
}
// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub extern "C" fn text_len() -> usize {
    TEXT.with_borrow(Vec::len)
}
// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub extern "C" fn module() -> *const u8 {
    MODULE.with_borrow(Vec::as_ptr)
}
// TRLC-LINKS: REQ-SND-729
#[no_mangle]
pub extern "C" fn module_len() -> usize {
    MODULE.with_borrow(Vec::len)
}

#[no_mangle]
pub extern "C" fn stomp_blob() -> *const u8 {
    STOMP_BLOB.with_borrow(Vec::as_ptr)
}

#[no_mangle]
pub extern "C" fn stomp_blob_len() -> usize {
    STOMP_BLOB.with_borrow(Vec::len)
}

#[derive(Serialize)]
struct StompStockReply {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    md5: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    unit: Option<String>,
}

/// Validate and unpack a stock HX Stomp 3.80.0 `.hxf` file; caches Entries 0, 2, 3, 4 in memory
/// and places the compact serialized cache in [`stomp_blob`] for IndexedDB persistence.
///
/// # Safety
/// `at` is a buffer of [`alloc`] of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn stomp_load_stock(at: *mut u8, len: usize) {
    // SAFETY: the caller's contract.
    let raw = unsafe { taken(at, len) };
    let reply = match stomp::StockCache::from_stock_hxf(&raw) {
        Ok(cache) => {
            let bin = cache.to_bytes();
            let md5 = cache.md5.clone();
            let unit = cache.unit.clone();
            STOMP_STOCK.set(Some(cache));
            STOMP_BLOB.set(bin);
            StompStockReply {
                ok: true,
                error: None,
                md5: Some(md5),
                unit: Some(unit),
            }
        }
        Err(error) => {
            STOMP_BLOB.set(Vec::new());
            StompStockReply {
                ok: false,
                error: Some(error),
                md5: None,
                unit: None,
            }
        }
    };
    TEXT.set(serde_json::to_vec(&reply).unwrap_or_default());
}

/// Restore a previously cached stock HX Stomp 3.80.0 entry bundle (`HXS1`) from IndexedDB.
///
/// # Safety
/// `at` is a buffer of [`alloc`] of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn stomp_load_cache(at: *mut u8, len: usize) {
    // SAFETY: the caller's contract.
    let raw = unsafe { taken(at, len) };
    let reply = match stomp::StockCache::from_bytes(&raw) {
        Ok(cache) => {
            let md5 = cache.md5.clone();
            let unit = cache.unit.clone();
            STOMP_STOCK.set(Some(cache));
            StompStockReply {
                ok: true,
                error: None,
                md5: Some(md5),
                unit: Some(unit),
            }
        }
        Err(error) => StompStockReply {
            ok: false,
            error: Some(error),
            md5: None,
            unit: None,
        },
    };
    TEXT.set(serde_json::to_vec(&reply).unwrap_or_default());
}

/// Build the HX Stomp RAM-run plan (SDRAM regions + eMMC checks) from the loaded stock cache
/// and a compiled `.ohx` module. The caller packs `[ohx][opts_json]` into one buffer of [`alloc`].
/// JSON manifest goes to [`text`]; concatenated region bytes go to [`stomp_blob`].
///
/// # Safety
/// `at` is a buffer of [`alloc`] of `ohx_len + opts_len` bytes.
#[no_mangle]
pub unsafe extern "C" fn stomp_build_ram(at: *mut u8, ohx_len: usize, opts_len: usize) {
    // SAFETY: the caller's contract.
    let both = unsafe { taken(at, ohx_len + opts_len) };
    let (ohx, opts_raw) = both.split_at(ohx_len);
    let opts: stomp::StompOpts = serde_json::from_slice(opts_raw).unwrap_or_default();
    let res = STOMP_STOCK.with_borrow(|slot| match slot.as_ref() {
        Some(stock) => stomp::build_ram_from_cache(stock, ohx, &opts),
        None => Err("Load your stock HX Stomp 3.80.0 .hxf firmware first.".into()),
    });
    match res {
        Ok((rep, blob)) => {
            STOMP_BLOB.set(blob);
            TEXT.set(serde_json::to_vec(&rep).unwrap_or_default());
        }
        Err(error) => {
            STOMP_BLOB.set(Vec::new());
            let rep = stomp::RamBuildReport {
                ok: false,
                error: Some(error),
                unit: None,
                display_name: None,
                category: None,
                preset_id: None,
                dsp_cost: None,
                e2_bytes: None,
                e3_bytes: None,
                overlay_sectors: None,
                total_bytes: None,
                regions: Vec::new(),
                checks: Vec::new(),
            };
            TEXT.set(serde_json::to_vec(&rep).unwrap_or_default());
        }
    }
}

/// Full `.hxf` -> patched `.hxf` build (used by offline verification tests to assert exact
/// byte-for-byte identity with the CLI build). The caller packs `[u32 hxf_len][u32 ohx_len][hxf][ohx][opts_json]`
/// into one buffer of [`alloc`]. Returns JSON `{ ok, error }` in [`text`] and packed `.hxf` in [`stomp_blob`].
///
/// # Safety
/// `at` is a buffer of [`alloc`] of `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn stomp_patch_hxf(at: *mut u8, len: usize) {
    // SAFETY: the caller's contract.
    let buf = unsafe { taken(at, len) };
    let res = if buf.len() < 8 {
        Err("Truncated stomp_patch_hxf request.".into())
    } else {
        let hxf_len = stomp::hxf::le32(&buf, 0) as usize;
        let ohx_len = stomp::hxf::le32(&buf, 4) as usize;
        let hxf_end = 8usize.saturating_add(hxf_len);
        let ohx_end = hxf_end.saturating_add(ohx_len);
        if ohx_end > buf.len() {
            Err("Invalid lengths in stomp_patch_hxf request.".into())
        } else {
            let opts: stomp::StompOpts =
                serde_json::from_slice(&buf[ohx_end..]).unwrap_or_default();
            stomp::patch_full_hxf(&buf[8..hxf_end], &buf[hxf_end..ohx_end], &opts)
        }
    };
    let reply = match res {
        Ok((_l6ia, patched_hxf, _plan)) => {
            STOMP_BLOB.set(patched_hxf);
            StompStockReply {
                ok: true,
                error: None,
                md5: None,
                unit: None,
            }
        }
        Err(error) => {
            STOMP_BLOB.set(Vec::new());
            StompStockReply {
                ok: false,
                error: Some(error),
                md5: None,
                unit: None,
            }
        }
    };
    TEXT.set(serde_json::to_vec(&reply).unwrap_or_default());
}

#[cfg(test)]
mod tests {
    use super::*;

    const GAIN_C: &str = r#"/*
 * declare name "Studio Gain";
 * declare author "open-sound-studio";
 * declare license "GPL-3.0-or-later";
 * declare version "1.0.0";
 * declare helix_class "utility";
 * declare helix_module "org.openhelix.utility.studiogain";
 */
#include "block.h"

typedef struct {
    float gain;
} gain_st;

static const blk_param gain_params[] = {
    { 0.0f, 2.0f, 0.5f, 0u },
};

static int gain_init(void *s) {
    gain_st *g = (gain_st *)s;
    g->gain = 0.5f;
    return 1;
}

static void gain_param(void *s, uint32_t id, float v) {
    gain_st *g = (gain_st *)s;
    if (id == 0u) g->gain = v;
}

static void gain_process(void *s, float *const *in, float *const *out, uint32_t n) {
    gain_st *g = (gain_st *)s;
    const float *x = in[0];
    float *y = out[0];
    float k = g->gain;
    uint32_t i;
    for (i = 0u; i < n; i++) {
        y[i] = x[i] * k;
    }
}

const blk_class module_class = {
    0u,
    1u, 1u, 1u,
    gain_params,
    (uint32_t)sizeof(gain_st),
    gain_init,
    gain_param,
    gain_process,
    0,
    0,
    0
};
"#;

    const GAIN_UI: &str = r#"{
  "name": "Studio Gain",
  "inputs": 1,
  "outputs": 1,
  "ui": [
    {
      "type": "vgroup",
      "label": "Studio Gain",
      "items": [
        {
          "type": "hslider",
          "label": "Gain",
          "shortname": "Gain",
          "address": "/Studio_Gain/Gain",
          "init": 0.5,
          "min": 0.0,
          "max": 2.0,
          "step": 0.01
        }
      ]
    }
  ]
}"#;

    fn run_ffi(json: &str) -> (serde_json::Value, Vec<u8>) {
        let bytes = json.as_bytes();
        let at = alloc(bytes.len());
        // SAFETY: `alloc` returned a unique buffer of `bytes.len()` bytes; `build` takes ownership.
        unsafe {
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), at, bytes.len());
            build(at, bytes.len());
            let rep = std::slice::from_raw_parts(text(), text_len()).to_vec();
            let ohx = std::slice::from_raw_parts(module(), module_len()).to_vec();
            (serde_json::from_slice(&rep).unwrap(), ohx)
        }
    }

    fn maybe_write_test_ohx(want_block: u32, ohx: &[u8]) {
        if want_block == 16 {
            if let Ok(dir) = std::env::var("STUDIO_BUILDER_TEST_OUT") {
                std::fs::write(std::path::Path::new(&dir).join("studio_gain_b16.ohx"), ohx)
                    .expect("write test ohx");
            }
        }
    }

    #[test]
    fn builds_block_16_and_default_32_modules() {
        for (req_block, want_block) in [(None, 32u32), (Some(16u32), 16u32)] {
            let req = serde_json::json!({
                "source": GAIN_C,
                "lang": "c",
                "name": "studio_gain",
                "ui": GAIN_UI,
                "presets": null,
                "experimental": false,
                "blockSize": req_block,
            });
            let (rep, ohx) = run_ffi(&req.to_string());
            assert_eq!(rep["ok"], true, "build failed: {rep}");
            let m = soundpack::Module::from_bytes(&ohx).expect("valid ohx");
            assert_eq!(m.block_size(), want_block);
            assert_eq!(m.image.n_in, 1);
            assert_eq!(m.image.n_out, 1);
            assert_eq!(m.params.len(), 1);
            maybe_write_test_ohx(want_block, &ohx);
        }
    }

    #[test]
    fn rejects_unsupported_block_size() {
        let req = serde_json::json!({
            "source": GAIN_C,
            "lang": "c",
            "name": "studio_gain",
            "ui": GAIN_UI,
            "presets": null,
            "experimental": false,
            "blockSize": 24,
        });
        let (rep, ohx) = run_ffi(&req.to_string());
        assert_eq!(rep["ok"], false);
        assert!(ohx.is_empty());
    }
}
