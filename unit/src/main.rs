// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! The unit's own application (open-helixlt-firmware) without its hardware, for the tests of the
//! studio (e2e/firmware.spec.ts). It reads lines and answers each with lines, `ok` last:
//!
//!     frame HEX        a frame of the editor protocol; `frame HEX` for each frame of the unit
//!     pedal N POSITION pedal 1 or 2 at 0..1; `param NUMBER VALUE` for what the DSPs are told

use ohfw_app::bench::Unit;
use ohfw_app::editor::{Editor, Identity};
use ohfw_app::engine::wire::{op, Msg};
use ohfw_app::fixture::MemFiles;
use std::io::{BufRead, Write};

/// Passes of the main loop in which a request must be answered.
const PASSES: usize = 5000;

struct Desk {
    unit: Unit,
    editor: Editor,
}

impl Desk {
    // TRLC-LINKS: REQ-SND-766
    fn new() -> Desk {
        let who = Identity {
            firmware: "on a computer",
            serial: 1,
        };
        let (unit, mut editor) = (Unit::with(MemFiles::default()), Editor::new(who));
        editor.connected(&unit.app);
        Desk { unit, editor }
    }

    /// The answer to a frame, and the events that came with it.
    // TRLC-LINKS: REQ-SND-766
    fn frame(&mut self, f: &[u8]) -> Vec<Vec<u8>> {
        let to = (&mut self.unit.app, &mut self.unit.files);
        let mut out = Vec::from_iter(self.editor.handle(f, to));
        for _ in 0..PASSES {
            self.unit.wait(1);
            let to = (&mut self.unit.app, &mut self.unit.files);
            let more = self.editor.service(to);
            if more.is_none() && !self.editor.is_busy() {
                break;
            }
            out.extend(more);
        }
        out
    }

    /// The parameters that the DSPs get when a pedal has moved.
    // TRLC-LINKS: REQ-SND-766
    fn pedal(&mut self, n: usize, at: f32) -> Vec<(u32, f32)> {
        self.unit.app.pedal(n - 1, at);
        let sent = self.unit.wait(20);
        sent.iter().flatten().filter_map(parameter).collect()
    }

    // TRLC-LINKS: REQ-SND-766
    fn answer(&mut self, line: &str) -> Option<Vec<String>> {
        let words: Vec<&str> = line.split_whitespace().collect();
        match words[..] {
            ["frame", hex] => {
                let out = self.frame(&bytes(hex)?);
                Some(out.iter().map(|f| format!("frame {}", text(f))).collect())
            }
            ["pedal", n, at] => {
                let n = n.parse().ok().filter(|n| (1..=2).contains(n))?;
                let out = self.pedal(n, at.parse().ok()?);
                Some(out.iter().map(|(k, v)| format!("param {k} {v}")).collect())
            }
            _ => None,
        }
    }
}

/// Number and value, when a message sets a parameter (operand 0 is the tag).
// TRLC-LINKS: REQ-SND-766
fn parameter(m: &Msg) -> Option<(u32, f32)> {
    match m.operands[..] {
        [_, k, v, _] if m.op == op::PARAM_SET => Some((k, f32::from_bits(v))),
        _ => None,
    }
}

// TRLC-LINKS: REQ-SND-766
fn bytes(hex: &str) -> Option<Vec<u8>> {
    let pairs = hex.as_bytes().chunks(2).map(std::str::from_utf8);
    pairs
        .map(|p| u8::from_str_radix(p.ok()?, 16).ok())
        .collect()
}
// TRLC-LINKS: REQ-SND-766
fn text(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

// TRLC-LINKS: REQ-SND-766
fn main() -> std::io::Result<()> {
    let mut desk = Desk::new();
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let line = line?;
        let said = desk.answer(&line);
        for l in said.ok_or_else(|| std::io::Error::other(format!("cannot read: {line}")))? {
            writeln!(out, "{l}")?;
        }
        writeln!(out, "ok")?;
        out.flush()?;
    }
    Ok(())
}
