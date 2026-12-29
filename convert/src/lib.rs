// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! `soundconv` for the browser: a WAV or .nam file in, one of our containers out, and what the item
//! costs a DSP. A container of ours comes out as it went in, once it is checked. The page writes the
//! file and its name into a buffer it gets from [`alloc`], calls [`convert`] and reads the file or
//! the message at [`result`] and the cost from [`cycles`].
use soundconv::{irconv, nam, wav};
use soundpack::{limits, meta::Meta, Ir, Model, Provenance};
use std::cell::RefCell;

/// Samples that are kept of an impulse response: the most that a sound plays.
const LONGEST: usize = soundpack::module::MAX_IR_SAMPLES as usize;
/// Samples in the 1 MB that the unit takes, with room for the rest of the file.
const MOST: usize = 1_000_000 / 4;
/// Samples of the fade at the end of one that is cut.
const FADE: usize = 64;

/// What a file became.
#[derive(Debug, Default)]
pub struct Item {
    pub file: Vec<u8>,
    pub cost: Cost,
}
/// What an item adds to the sound that plays it: cycles of a block, and words of internal memory.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Cost {
    pub cycles: u32,
    pub words: u32,
}
thread_local! {
    static RESULT: RefCell<Item> = const { RefCell::new(Item { file: Vec::new(), cost: Cost { cycles: 0, words: 0 } }) };
}

/// A file the player picked says nothing about its licence: it is for this player's unit only.
// TRLC-LINKS: REQ-SND-728
fn personal(title: &str) -> Provenance {
    Provenance {
        title: title.into(),
        personal_use: true,
        ..Provenance::default()
    }
}

// TRLC-LINKS: REQ-SND-728
fn meta_of(title: &str, file: &str) -> Meta {
    let mut meta = Meta::new();
    meta.set("name", title);
    meta.set("source_file", file);
    meta
}

/// The cycles of an impulse response, whatever its length.
// TRLC-LINKS: REQ-SND-768
fn cost_of_ir(ir: &Ir) -> Result<Cost, String> {
    ir.check_for_unit().map_err(|e| e.to_string())?;
    Ok(Cost {
        cycles: limits::IR_CYCLES,
        words: 0,
    })
}

/// The cycles of a model that the unit can play.
// TRLC-LINKS: REQ-SND-768, REQ-SND-769
fn cost_of_model(model: &Model) -> Result<Cost, String> {
    let arch = &model.arch;
    let cost = limits::model_cycles(arch).zip(limits::model_words(arch));
    let cost = cost.map(|(cycles, words)| Cost { cycles, words });
    cost.ok_or_else(|| {
        "The unit cannot play a model of this size or kind. Choose the nano or the feather version of this capture, or train it again as one of them.".into()
    })
}

// TRLC-LINKS: REQ-SND-728
fn impulse_response(bytes: &[u8], title: &str, file: &str) -> Result<Item, String> {
    let sound = wav::parse(bytes).map_err(|e| e.to_string())?;
    let labels = irconv::Labels {
        meta: meta_of(title, file),
        provenance: personal(title),
    };
    let options = irconv::IrOptions {
        max_length: LONGEST.min(MOST / sound.channels.len().max(1)),
        fade_length: FADE,
        ..irconv::IrOptions::default()
    };
    let (ir, _) = irconv::convert(&sound, &options, labels)?;
    Ok(Item {
        cost: cost_of_ir(&ir)?,
        file: ir.to_bytes().map_err(|e| e.to_string())?,
    })
}

// TRLC-LINKS: REQ-SND-728
/// The unit runs a model at its own rate, and has no way to run it at another.
// TRLC-LINKS: REQ-SND-939
fn at_the_units_rate(model: Model) -> Result<Model, String> {
    let rate = model.header.sample_rate;
    if rate == 48_000.0 {
        return Ok(model);
    }
    Err(format!(
        "This model was made for {} kHz, and would sound wrong at the unit's 48 kHz. Train or export it again at 48 kHz.",
        rate / 1000.0
    ))
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-939
fn amp_model(bytes: &[u8], title: &str, file: &str) -> Result<Item, String> {
    let text = std::str::from_utf8(bytes).map_err(|_| "This is not a model file.")?;
    let mut model = at_the_units_rate(nam::import(text, personal(title))?.model)?;
    model.meta.set("name", title);
    model.meta.set("source_file", file);
    Ok(Item {
        cost: cost_of_model(&model)?,
        file: model.to_bytes().map_err(|e| e.to_string())?,
    })
}

/// A container of ours, unchanged.
// TRLC-LINKS: REQ-SND-728, REQ-SND-768
fn own(bytes: &[u8]) -> Result<Item, String> {
    let cost = if bytes.starts_with(b"OHSI") {
        cost_of_ir(&Ir::from_bytes(bytes).map_err(|e| e.to_string())?)?
    } else {
        let model = Model::from_bytes(bytes).map_err(|e| e.to_string())?;
        cost_of_model(&at_the_units_rate(model)?)?
    };
    let file = bytes.to_vec();
    Ok(Item { file, cost })
}

/// The item made of a file, chosen by the ending of its name.
// TRLC-LINKS: REQ-SND-728
pub fn converted(bytes: &[u8], file: &str) -> Result<Item, String> {
    let (title, ending) = file.rsplit_once('.').unwrap_or((file, ""));
    match ending.to_ascii_lowercase().as_str() {
        "wav" => impulse_response(bytes, title, file),
        "nam" => amp_model(bytes, title, file),
        "ohi" | "ohm" => own(bytes),
        _ => Err("Impulse responses are WAV or .ohi files, models are .nam or .ohm files.".into()),
    }
}

/// A buffer of `len` bytes that [`convert`] takes back.
// TRLC-LINKS: REQ-SND-728
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// Convert the file in a buffer: its bytes, then its name. Returns 1 for a file at [`result`], 0
/// for a message there.
///
/// # Safety
/// `input` comes from [`alloc`] with a length of `bytes + name`, and is not used afterwards.
// TRLC-LINKS: REQ-SND-728
#[no_mangle]
pub unsafe extern "C" fn convert(input: *mut u8, bytes: usize, name: usize) -> u32 {
    let whole = std::ptr::slice_from_raw_parts_mut(input, bytes + name);
    // SAFETY: the caller's contract: this is the box that `alloc` gave away.
    let whole = unsafe { Box::from_raw(whole) };
    let (file, label) = whole.split_at(bytes);
    let made = converted(file, &String::from_utf8_lossy(label));
    let ok = made.is_ok();
    RESULT.set(made.unwrap_or_else(|message| Item {
        file: message.into_bytes(),
        cost: Cost::default(),
    }));
    ok.into()
}

/// The last file or message.
// TRLC-LINKS: REQ-SND-728
#[no_mangle]
pub extern "C" fn result() -> *const u8 {
    RESULT.with_borrow(|r| r.file.as_ptr())
}

/// Its length.
// TRLC-LINKS: REQ-SND-728
#[no_mangle]
pub extern "C" fn result_len() -> usize {
    RESULT.with_borrow(|r| r.file.len())
}

/// What the last file costs per block; 0 after a message.
// TRLC-LINKS: REQ-SND-768
#[no_mangle]
pub extern "C" fn cycles() -> u32 {
    RESULT.with_borrow(|r| r.cost.cycles)
}

/// And of internal memory.
// TRLC-LINKS: REQ-SND-768
#[no_mangle]
pub extern "C" fn words() -> u32 {
    RESULT.with_borrow(|r| r.cost.words)
}

#[cfg(test)]
mod tests {
    use super::*;
    use soundpack::model::Arch;

    /// 16-bit mono PCM at 48 kHz: a click and its decay.
    // TRLC-LINKS: REQ-SND-728
    fn click() -> Vec<u8> {
        let data: Vec<u8> = (0..480)
            .flat_map(|i| (20000_i16 >> (i / 16).min(15)).to_le_bytes())
            .collect();
        let mut b = b"RIFF".to_vec();
        b.extend((36 + data.len() as u32).to_le_bytes());
        b.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        b.extend(48000_u32.to_le_bytes());
        b.extend(96000_u32.to_le_bytes());
        b.extend(b"\x02\0\x10\0data");
        b.extend((data.len() as u32).to_le_bytes());
        b.extend(data);
        b
    }

    const NANO: &[u8] = include_bytes!("../../../open-sharc-sounds/crates/sound-bench/models/clean-amp-nano.nam");

    // TRLC-LINKS: REQ-SND-728
    #[test]
    fn a_wav_file_becomes_an_impulse_response_for_this_player_only() {
        let ir = Ir::from_bytes(&converted(&click(), "My Cab.WAV").unwrap().file).unwrap();
        assert_eq!(ir.meta.get("name"), Some("My Cab"));
        assert!(ir.provenance.personal_use && !ir.provenance.redistributable);
    }

    // TRLC-LINKS: REQ-SND-728
    #[test]
    fn a_nam_file_becomes_a_model_with_its_name() {
        let model = Model::from_bytes(&converted(NANO, "Clean 1.5.nam").unwrap().file).unwrap();
        assert_eq!(model.meta.get("name"), Some("Clean 1.5"));
        assert!(model.provenance.personal_use);
    }

    // TRLC-LINKS: REQ-SND-768
    #[test]
    fn an_item_costs_what_the_limits_say_and_our_own_file_stays_as_it_is() {
        for (bytes, name, own) in [(NANO, "a.nam", "a.ohm"), (&click(), "a.wav", "a.ohi")] {
            let made = converted(bytes, name).unwrap();
            let again = converted(&made.file, own).unwrap();
            assert_eq!((&again.file, again.cost), (&made.file, made.cost));
        }
        let model = Model::from_bytes(&converted(NANO, "a.nam").unwrap().file).unwrap();
        let nano = limits::model_cycles(&model.arch);
        assert!(nano.is_some_and(|c| c > 0));
        let cost = converted(NANO, "a.nam").unwrap().cost;
        assert_eq!(Some(cost.cycles), nano);
        assert_eq!(Some(cost.words), limits::model_words(&model.arch));
        let short = converted(&click(), "a.wav").unwrap();
        assert_eq!(short.cost.cycles, limits::IR_CYCLES);
    }

    // TRLC-LINKS: REQ-SND-939
    #[test]
    fn a_model_for_another_rate_is_refused_with_what_to_do() {
        let text = std::str::from_utf8(NANO).unwrap();
        let other = text.replace("\"sample_rate\": 48000.0", "\"sample_rate\": 44100.0");
        let mut model = Model::from_bytes(&converted(NANO, "a.nam").unwrap().file).unwrap();
        model.header.sample_rate = 44_100.0;
        for (bytes, name) in [
            (other.into_bytes(), "a.nam"),
            (model.to_bytes().unwrap(), "a.ohm"),
        ] {
            let why = converted(&bytes, name).err().unwrap();
            assert!(
                why.contains("44.1 kHz") && why.contains("again at 48 kHz"),
                "{why}"
            );
        }
    }

    // TRLC-LINKS: REQ-SND-769
    #[test]
    fn a_model_of_another_shape_is_refused_with_what_to_do() {
        let mut model = Model::from_bytes(&converted(NANO, "a.nam").unwrap().file).unwrap();
        if let Arch::WaveNet(w) = &mut model.arch {
            w.arrays[0].dilations[0] += 1;
        }
        let e = cost_of_model(&model).unwrap_err();
        assert!(e.contains("Choose the nano or the feather version"), "{e}");
    }

    // TRLC-LINKS: REQ-SND-728, REQ-SND-768
    #[test]
    fn a_long_response_costs_as_much_as_a_short_one_and_stays_small_enough_to_send() {
        let samples = 2 * LONGEST;
        let mut long = click()[..44].to_vec();
        long.extend((0..samples).flat_map(|i| ((i % 7 * 3000) as u16).to_le_bytes()));
        long[40..44].copy_from_slice(&(2 * samples as u32).to_le_bytes());
        let made = converted(&long, "Hall.wav").unwrap();
        let ir = Ir::from_bytes(&made.file).unwrap();
        assert_eq!(ir.len(), LONGEST);
        assert!(ir.channels[0][LONGEST - 1].abs() < 0.05, "it fades out");
        assert_eq!(made.cost.cycles, limits::IR_CYCLES);
        assert_eq!(converted(&made.file, "a.ohi").unwrap().cost, made.cost);
        let mut stereo = long.clone();
        stereo[22] = 2;
        stereo[28..32].copy_from_slice(&192_000_u32.to_le_bytes());
        stereo[32] = 4;
        stereo.extend_from_within(44..);
        stereo[40..44].copy_from_slice(&(4 * samples as u32).to_le_bytes());
        let both = converted(&stereo, "Hall.wav").unwrap();
        assert!(both.file.len() > made.file.len() && both.file.len() < 1 << 20);
    }

    // TRLC-LINKS: REQ-SND-728
    #[test]
    fn damaged_and_other_files_are_refused_with_a_reason() {
        for (bytes, name) in [
            (&click()[..30], "a.wav"),
            (b"{}".as_slice(), "a.nam"),
            (b"\xff".as_slice(), "a.nam"),
            (b"".as_slice(), "a.mp3"),
        ] {
            assert!(!converted(bytes, name).unwrap_err().is_empty());
        }
    }

    // TRLC-LINKS: REQ-SND-728
    #[test]
    fn the_page_gets_the_file_through_the_buffer() {
        let input = [click().as_slice(), b"b.wav"].concat();
        let at = alloc(input.len());
        // SAFETY: the buffer is as long as the input, which goes back to `convert` whole.
        let (ok, out) = unsafe {
            std::ptr::copy_nonoverlapping(input.as_ptr(), at, input.len());
            let ok = convert(at, input.len() - 5, 5);
            (ok, std::slice::from_raw_parts(result(), result_len()))
        };
        assert_eq!((ok, cycles() > 0), (1, true));
        assert!(out.starts_with(b"OHSI"));
    }
}
