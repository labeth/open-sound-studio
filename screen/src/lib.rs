// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! `render` of `ohfw-screen` for the browser. The page writes its input into a buffer it gets from
//! [`alloc`], and reads 800 x 480 RGBA pixels back.
use ohfw_screen::{render, State, HEIGHT, WIDTH};
use std::cell::RefCell;

struct Frame {
    unit: Vec<u16>,
    rgba: Vec<u8>,
}

thread_local! {
    static FRAME: RefCell<Frame> = RefCell::new(Frame {
        unit: vec![0; WIDTH * HEIGHT],
        rgba: vec![255; WIDTH * HEIGHT * 4],
    });
}

/// A buffer of `len` bytes, aligned for `f32`, that lives until the page goes away.
// TRLC-LINKS: REQ-SND-707
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::leak(vec![0u32; len.div_ceil(4)].into_boxed_slice())
        .as_mut_ptr()
        .cast()
}

/// What stands in front of the data: the sizes of its four parts, and what to show.
#[repr(C)]
#[derive(Clone, Copy)]
struct Head {
    ui_bytes: u32,
    param_bytes: u32,
    values: u32,
    meters: u32,
    page: u32,
    /// The control that was turned last, or -1.
    touched: i32,
    /// The mark of a sound that does not reach its goals yet; else 0.
    unfinished: u32,
}

/// The parts of the input, checked for their place in the buffer only.
struct Input<'a> {
    ui: &'a [u8],
    params: &'a [u8],
    values: &'a [f32],
    meters: &'a [f32],
}

impl Input<'_> {
    /// # Safety
    /// `head` is followed by the bytes it announces: the panel (padded to four bytes), the
    /// parameters, the values and the meters.
    // TRLC-LINKS: REQ-SND-707
    unsafe fn after(head: *const Head) -> Self {
        // SAFETY: the caller's contract covers every part, and all of them lie at multiples of four.
        unsafe {
            let h = *head;
            let ui = head.add(1).cast::<u8>();
            let params = ui.add((h.ui_bytes as usize).next_multiple_of(4));
            let numbers = params.add(h.param_bytes as usize).cast::<f32>();
            Input {
                ui: std::slice::from_raw_parts(ui, h.ui_bytes as usize),
                params: std::slice::from_raw_parts(params, h.param_bytes as usize),
                values: std::slice::from_raw_parts(numbers, h.values as usize),
                meters: std::slice::from_raw_parts(
                    numbers.add(h.values as usize),
                    h.meters as usize,
                ),
            }
        }
    }
}

/// Five bits to eight, with the top bits repeated, as the display does.
// TRLC-LINKS: REQ-SND-707
fn wide(pixel: u16, shift: u16) -> u8 {
    let v = (pixel >> shift & 31) as u8;
    v << 3 | v >> 2
}

// TRLC-LINKS: REQ-SND-707
fn to_rgba(unit: &[u16], rgba: &mut [u8]) {
    for (&p, o) in unit.iter().zip(rgba.chunks_exact_mut(4)) {
        o[..3].copy_from_slice(&[wide(p, 10), wide(p, 5), wide(p, 0)]);
    }
}

/// Draw a page. Returns the address of the RGBA pixels, or null if the description is refused.
///
/// # Safety
/// `head` comes from [`alloc`] and is laid out as [`Input::after`] says.
// TRLC-LINKS: REQ-SND-707
#[no_mangle]
pub unsafe extern "C" fn draw(head: *const u8) -> *const u8 {
    let head = head.cast::<Head>();
    // SAFETY: the caller's contract.
    let (h, input) = unsafe { (*head, Input::after(head)) };
    let state = State {
        values: input.values,
        meters: input.meters,
        page: h.page as usize,
        touched: usize::try_from(h.touched).ok(),
        marks: if h.unfinished == 0 { "" } else { "unfinished" },
        ..State::default()
    };
    FRAME.with(|f| {
        let f = &mut *f.borrow_mut();
        match render((input.ui, input.params), &state, &mut f.unit) {
            Ok(()) => {
                to_rgba(&f.unit, &mut f.rgba);
                f.rgba.as_ptr()
            }
            Err(_) => std::ptr::null(),
        }
    })
}
