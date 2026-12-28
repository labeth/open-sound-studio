// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! The USB link to a unit with the open firmware: one frame per transfer over the vendor
//! interface of docs/editor-protocol.md §2.1, found by its class and never by its number.

use nusb::descriptors::TransferType;
use nusb::transfer::{Buffer, Bulk, In, Out, TransferError};
use nusb::{Device, Endpoint, Interface, MaybeFuture};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

/// Class, subclass and protocol of the interface.
const STUDIO: (u8, u8, u8) = (0xFF, 0x48, 0x01);
/// Larger than any frame, and a multiple of each packet size.
const LARGEST: usize = 65536 + 512;
const SEND: Duration = Duration::from_secs(5);
/// How often the reader looks whether the link was closed.
const LOOK: Duration = Duration::from_millis(100);
/// So many stalls without a frame between them, and the link has ended.
const STALLS: usize = 3;

/// As the messages of src/lib/nativeusb.ts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Message {
    Frame(Vec<u8>),
    Closed(bool),
}

/// The way to the unit and the way from it.
type Ends = (Endpoint<Bulk, Out>, Endpoint<Bulk, In>);

/// An open unit; dropping it ends the reader and gives the interface back.
pub struct Link {
    to: Endpoint<Bulk, Out>,
    open: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
}
impl std::fmt::Debug for Link {
    // TRLC-LINKS: REQ-SND-752
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Link").field("open", &self.open).finish()
    }
}

impl Link {
    /// Opens the unit that is plugged in. `on` gets each frame, and says whether it takes more.
    // TRLC-LINKS: REQ-SND-752
    pub fn open(on: impl Fn(Message) -> bool + Send + 'static) -> Result<Link, String> {
        let (_device, interface) = find()?;
        let (to, from) = ends(&interface)?;
        let open = Arc::new(AtomicBool::new(true));
        let goes_on = Arc::clone(&open);
        let reader = thread::spawn(move || {
            read(from, &goes_on, &on);
            on(Message::Closed(true));
        });
        let reader = Some(reader);
        Ok(Link { to, open, reader })
    }
    // TRLC-LINKS: REQ-SND-752
    pub fn send(&mut self, frame: &[u8]) -> Result<(), String> {
        self.put(frame)?;
        match needs_end(frame.len(), self.to.max_packet_size()) {
            true => self.put(&[]),
            false => Ok(()),
        }
    }
    // TRLC-LINKS: REQ-SND-752
    fn put(&mut self, data: &[u8]) -> Result<(), String> {
        let done = self.to.transfer_blocking(Buffer::from(data), SEND);
        if done.status == Err(TransferError::Stall) {
            // so that the next request can go; this one fails either way
            let _cleared = self.to.clear_halt().wait();
        }
        done.status
            .map_err(|e| format!("The unit took no data: {e}"))
    }
}
impl Drop for Link {
    // TRLC-LINKS: REQ-SND-734, REQ-SND-752
    fn drop(&mut self) {
        self.open.store(false, Ordering::Relaxed);
        // The reader has a share of the interface: until it is gone, nobody can open the unit again.
        if let Some(r) = self.reader.take() {
            let _ended = r.join();
        }
    }
}

/// A transfer that ends with a whole packet needs an empty one after it.
// TRLC-LINKS: REQ-SND-752
fn needs_end(len: usize, packet: usize) -> bool {
    len.is_multiple_of(packet)
}

// TRLC-LINKS: REQ-SND-752
fn find() -> Result<(Device, Interface), String> {
    let all = nusb::list_devices().wait().map_err(|e| e.to_string())?;
    let (info, number) = all
        .filter_map(|d| {
            let number = d
                .interfaces()
                .find(|i| (i.class(), i.subclass(), i.protocol()) == STUDIO)?
                .interface_number();
            Some((d, number))
        })
        .next()
        .ok_or("No unit with the open firmware is plugged in.")?;
    let device = info.open().wait().map_err(|e| e.to_string())?;
    let interface = device
        .claim_interface(number)
        .wait()
        .map_err(|e| format!("The unit is in use by another program: {e}"))?;
    Ok((device, interface))
}
// TRLC-LINKS: REQ-SND-752
fn ends(i: &Interface) -> Result<Ends, String> {
    let d = i.descriptor().ok_or("The unit has no studio interface.")?;
    let bulk = |input: bool| {
        d.endpoints()
            .find(|e| e.transfer_type() == TransferType::Bulk && (e.address() & 0x80 != 0) == input)
            .map(|e| e.address())
            .ok_or("The studio interface of the unit is not complete.")
    };
    let to = i.endpoint(bulk(false)?).map_err(|e| e.to_string())?;
    let from = i.endpoint(bulk(true)?).map_err(|e| e.to_string())?;
    Ok((to, from))
}
// TRLC-LINKS: REQ-SND-734, REQ-SND-752
fn read(mut from: Endpoint<Bulk, In>, open: &AtomicBool, on: &impl Fn(Message) -> bool) {
    let mut stalls = 0;
    from.submit(Buffer::new(LARGEST));
    while open.load(Ordering::Relaxed) {
        let Some(c) = from.wait_next_complete(LOOK) else {
            continue;
        };
        stalls = match c.status {
            Ok(()) => 0,
            // A stalled pipe fails each transfer at once until it is cleared.
            Err(TransferError::Stall) if stalls < STALLS && from.clear_halt().wait().is_ok() => {
                stalls + 1
            }
            Err(_) => return,
        };
        let frame = c.buffer[..].to_vec();
        if !frame.is_empty() && !on(Message::Frame(frame)) {
            return;
        }
        from.submit(Buffer::new(LARGEST));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // TRLC-LINKS: REQ-SND-752
    #[test]
    fn only_whole_packets_need_an_end() {
        assert!(needs_end(512, 512));
        assert!(!needs_end(513, 512));
        assert!(needs_end(128, 64));
    }
    // TRLC-LINKS: REQ-SND-752
    #[test]
    fn messages_are_what_the_page_expects() {
        let text = |m| serde_json::to_string(&m).unwrap();
        assert_eq!(text(Message::Frame(vec![1, 2])), r#"{"frame":[1,2]}"#);
        assert_eq!(text(Message::Closed(true)), r#"{"closed":true}"#);
    }
}
