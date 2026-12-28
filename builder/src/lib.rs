// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! `soundc` for the browser, with the simulator that measures a sound. The page calls [`build`] with
//! a request as JSON; Faust is another WebAssembly module, which this one asks for its C code through
//! the page (`host`). Texts go both ways in buffers of [`alloc`].
use serde::{Deserialize, Serialize};
use soundc::faust::{patch_library, Faust, FaustOutput, Job};
use soundc::{Built, Lang, Request, Severity};
use std::cell::RefCell;
use std::collections::BTreeMap;

thread_local! {
    /// The module of the last build, and its report or the last text.
    static MODULE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static TEXT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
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
