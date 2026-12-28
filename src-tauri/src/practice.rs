// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! The practice update: the real update program (hxupdate) against its model of a unit in this
//! computer's memory. Its transport is the model's; no USB device can be reached from here.

use hxpkg::Package;
use hxupdate::client::{self, Access, HostRecords, Log, Options, Session, SessionOpts};
use hxupdate::simdev::SimDevice;
use hxupdate::testpkg::synth_package;
use hxupdate::transport::Loopback;
use hxupdate::unit::{Boot, Cut, LoaderPolicy, Unit};
use hxupdate::{proto::Guesses, sweep};
use serde::Serialize;
use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const OLD: u32 = 1;
const NEW: u32 = 2;
/// After each part, so that a person can follow the run and stop it.
const PACE: Duration = Duration::from_millis(120);
/// Bytes of a chunk that arrive before the power goes.
const INSIDE: usize = 64;

/// As `NativeStep` in src/lib/updater.ts.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Step {
    pub stage: &'static str,
    pub record: Option<u32>,
    pub done: Option<f32>,
    pub line: Option<String>,
}
impl Step {
    // TRLC-LINKS: REQ-SND-751
    fn at(stage: &'static str, line: &str) -> Step {
        Step {
            stage,
            record: None,
            done: None,
            line: Some(line.to_string()),
        }
    }
}

type Say = Box<dyn Fn(Step)>;
thread_local! {
    /// The listener of the run on this thread: hxupdate reports to a plain function.
    static LISTENER: RefCell<Option<Say>> = const { RefCell::new(None) };
}
static STOP: AtomicBool = AtomicBool::new(false);

// TRLC-LINKS: REQ-SND-751
fn say(s: Step) {
    LISTENER.with_borrow(|l| {
        if let Some(f) = l {
            f(s);
        }
    });
}
// TRLC-LINKS: REQ-SND-751
fn written(record: u32, _done: usize, _total: usize) {
    say(Step {
        stage: "write",
        record: Some(record),
        done: Some(1.0),
        line: None,
    });
    std::thread::sleep(PACE);
}

/// Ends the run after the part that is being written.
// TRLC-LINKS: REQ-SND-751
pub fn stop() {
    STOP.store(true, Ordering::Relaxed);
}

/// Updates the model of a unit to a package, or to a made-up one. With `cut` its power goes in the
/// middle and the update is done again.
// TRLC-LINKS: REQ-SND-750, REQ-SND-751
pub fn run(package: Option<&[u8]>, cut: bool, on: impl Fn(Step) + 'static) -> Result<(), String> {
    STOP.store(false, Ordering::Relaxed);
    LISTENER.set(Some(Box::new(on)));
    let result = steps(package, cut);
    LISTENER.set(None);
    result
}
// TRLC-LINKS: REQ-SND-751
fn steps(package: Option<&[u8]>, cut: bool) -> Result<(), String> {
    say(Step::at("check", "Reading the package and its checksums"));
    let pkg = match package {
        Some(b) => Package::parse(b).map_err(|e| format!("This is not an update package: {e}"))?,
        None => synth_package(NEW, NEW),
    };
    let mut dev = old_unit();
    if cut {
        dev.unit.cut = Some(middle(&pkg));
        dev = lose_power(dev, &pkg)?;
    }
    say(Step::at("ask", "Asking the unit what it holds"));
    let (mut dev, result) = update(dev, &pkg, Some(written));
    result.map_err(|e| e.to_string())?;
    say(Step::at("restart", "The unit restarts"));
    let boot = dev.unit.boot();
    say(Step::at("verify", "Reading back every part"));
    if !matches!(boot, Boot::Normal { .. }) || !sweep::holds(&dev.unit, &pkg) {
        return Err(format!(
            "The model of the unit did not start normally: {boot:?}"
        ));
    }
    say(Step {
        line: None,
        ..Step::at("done", "")
    });
    Ok(())
}
// TRLC-LINKS: REQ-SND-751
fn old_unit() -> SimDevice {
    let mut unit = Unit::new(LoaderPolicy::Record0Only);
    unit.install(&synth_package(OLD, OLD));
    SimDevice::new(unit)
}
/// Half-way through the chunks that a whole update sends, found by doing one unseen.
// TRLC-LINKS: REQ-SND-751
fn middle(pkg: &Package) -> Cut {
    let (dev, _whole) = update(old_unit(), pkg, None);
    Cut::InsideChunk(dev.unit.chunks_accepted / 2, INSIDE)
}
// TRLC-LINKS: REQ-SND-751
fn in_update_mode(parts: usize) -> String {
    let left = match parts {
        1 => "one part is".into(),
        n => format!("{n} parts are"),
    };
    format!("The unit starts in update mode, because {left} not complete")
}
// TRLC-LINKS: REQ-SND-751
fn lose_power(dev: SimDevice, pkg: &Package) -> Result<SimDevice, String> {
    say(Step::at("ask", "Asking the unit what it holds"));
    let (mut dev, _cut_off) = update(dev, pkg, Some(written));
    if STOP.load(Ordering::Relaxed) {
        return Err("Stopped".into());
    }
    say(Step::at("write", "Power off in the middle of a part"));
    dev.reset_link();
    match dev.unit.boot() {
        Boot::UpdateMode { invalid, .. } => {
            say(Step::at("restart", &in_update_mode(invalid.len())));
            Ok(dev)
        }
        other => Err(format!(
            "The model of the unit did not start in update mode: {other:?}"
        )),
    }
}
// TRLC-LINKS: REQ-SND-751
fn update(
    dev: SimDevice,
    pkg: &Package,
    progress: Option<fn(u32, usize, usize)>,
) -> (SimDevice, Result<client::Written, client::Error>) {
    let mut t = Loopback::new(dev);
    let result = session(&mut t, pkg, progress);
    (t.dev, result)
}
// TRLC-LINKS: REQ-SND-751
fn session(
    t: &mut Loopback,
    pkg: &Package,
    progress: Option<fn(u32, usize, usize)>,
) -> Result<client::Written, client::Error> {
    let opts = SessionOpts {
        access: Access::ReadWrite,
        log: Log::default(),
    };
    let mut s = Session::connect(t, Guesses::default(), opts)?;
    s.stop = Some(&STOP);
    let o = Options {
        end: true,
        progress,
        send_progress: false,
        sim_fast: false,
        host: HostRecords::Write,
        rescue_unit: false,
        record0_first: false,
    };
    client::update(&mut s, pkg, &o)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex, MutexGuard};

    /// Runs share the stop flag, so they take turns.
    static TURN: Mutex<()> = Mutex::new(());
    // TRLC-LINKS: REQ-SND-751
    fn turn() -> MutexGuard<'static, ()> {
        TURN.lock().unwrap_or_else(|e| e.into_inner())
    }
    // TRLC-LINKS: REQ-SND-751
    fn practised(package: Option<&[u8]>, cut: bool) -> (Result<(), String>, Vec<Step>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let to = Arc::clone(&seen);
        let result = run(package, cut, move |s| to.lock().unwrap().push(s));
        let steps = seen.lock().unwrap().clone();
        (result, steps)
    }

    // TRLC-LINKS: REQ-SND-751
    #[test]
    fn every_part_is_written_and_the_main_program_last() {
        let _turn = turn();
        let (result, steps) = practised(None, false);
        assert_eq!(result, Ok(()));
        let parts: Vec<u32> = steps.iter().filter_map(|s| s.record).collect();
        assert_eq!(parts.len(), 16);
        assert_eq!(parts[14..], [1, 0]);
        assert_eq!(steps.last().unwrap().stage, "done");
    }
    // TRLC-LINKS: REQ-SND-751
    #[test]
    fn after_a_power_cut_the_unit_asks_again_and_is_complete() {
        let _turn = turn();
        let (result, steps) = practised(None, true);
        assert_eq!(result, Ok(()));
        let asked = steps.iter().filter(|s| s.stage == "ask").count();
        assert_eq!(asked, 2);
    }
    // TRLC-LINKS: REQ-SND-751
    #[test]
    fn one_part_and_several_parts_are_named_in_good_english() {
        let said = [1, 9].map(in_update_mode);
        assert!(said[0].ends_with("because one part is not complete"));
        assert!(said[1].ends_with("because 9 parts are not complete"));
    }
    // TRLC-LINKS: REQ-SND-750, REQ-SND-751
    #[test]
    fn another_file_is_refused_before_anything_is_written() {
        let _turn = turn();
        let (result, steps) = practised(Some(b"no package"), false);
        assert!(result.unwrap_err().contains("not an update package"));
        assert_eq!(steps.len(), 1);
    }
    // TRLC-LINKS: REQ-SND-751
    #[test]
    fn a_stopped_run_does_not_end_as_done() {
        let _turn = turn();
        let result = run(None, false, |s| {
            if s.record.is_some() {
                stop();
            }
        });
        assert!(result.is_err());
    }
}
