// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! USB/IP client side of the bridge. Unlike `usbip::client::Client` (blocking request/reply),
//! it needs a bulk IN request outstanding while OUT requests are sent, so it owns the socket,
//! with one reader thread and a locked writer. Wire format from `usbip::proto`.

use std::collections::BTreeMap;
use std::io::{self, Read, Write};
use std::net::TcpStream;
use std::sync::{Arc, Mutex};
use usbip::proto::{self, DeviceRecord};

/// Class, subclass, protocol of the editor interface (docs/editor-protocol.md §2.1).
pub const EDITOR_TRIPLE: (u8, u8, u8) = (0xFF, 0x48, 0x01);
/// Size of each bulk IN request: the largest frame the editor accepts.
pub const IN_LEN: u32 = 65536;

struct Writer {
    s: TcpStream,
    seq: u32,
    devid: u32,
    /// seq → direction is IN (data follows in the reply).
    dirs: BTreeMap<u32, bool>,
}

/// One USB request block to submit.
struct Urb<'a> {
    ep: u8,
    dir_in: bool,
    flags: u32,
    len: u32,
    setup: [u8; 8],
    data: &'a [u8],
}

impl Urb<'_> {
    /// A control IN request on endpoint 0 reading up to `len` bytes.
    // TRLC-LINKS: REQ-SND-760
    fn control_in(setup: [u8; 8], len: u32) -> Self {
        Urb {
            ep: 0,
            dir_in: true,
            flags: 0,
            len,
            setup,
            data: &[],
        }
    }

    /// A control OUT request on endpoint 0 without a data stage.
    // TRLC-LINKS: REQ-SND-760
    fn control_out(setup: [u8; 8]) -> Self {
        Urb {
            ep: 0,
            dir_in: false,
            flags: 0,
            len: 0,
            setup,
            data: &[],
        }
    }

    /// A bulk IN request for one frame of at most [`IN_LEN`] bytes.
    // TRLC-LINKS: REQ-SND-762
    fn bulk_in(ep: u8) -> Self {
        Urb {
            ep,
            dir_in: true,
            flags: 0,
            len: IN_LEN,
            setup: [0; 8],
            data: &[],
        }
    }
}

impl Writer {
    // TRLC-LINKS: REQ-SND-760, REQ-SND-761, REQ-SND-762
    fn submit(&mut self, urb: Urb) -> io::Result<u32> {
        self.seq = self.seq.wrapping_add(1).max(1);
        let dir = if urb.dir_in {
            proto::DIR_IN
        } else {
            proto::DIR_OUT
        };
        let m = proto::CmdSubmit {
            seq: self.seq,
            devid: self.devid,
            dir,
            ep: (urb.ep & 0x0F) as u32,
            flags: urb.flags,
            length: urb.len,
            setup: urb.setup,
            data: urb.data,
            iso: &[],
        };
        self.dirs.insert(self.seq, urb.dir_in);
        self.s.write_all(&m.encode())?;
        Ok(self.seq)
    }
}

pub struct Link {
    w: Arc<Mutex<Writer>>,
    r: TcpStream,
    pub vid: u16,
    pub pid: u16,
    pub interface: u8,
    pub ep_out: u8,
    pub ep_in: u8,
}

/// A standard request's setup packet (USB 2.0 §9.3).
struct Setup {
    bm: u8,
    req: u8,
    val: u16,
    idx: u16,
    len: u16,
}

impl Setup {
    // TRLC-LINKS: REQ-SND-760
    fn encode(&self) -> [u8; 8] {
        let mut s = [0u8; 8];
        s[0] = self.bm;
        s[1] = self.req;
        s[2..4].copy_from_slice(&self.val.to_le_bytes());
        s[4..6].copy_from_slice(&self.idx.to_le_bytes());
        s[6..8].copy_from_slice(&self.len.to_le_bytes());
        s
    }
}

/// GET_DESCRIPTOR(CONFIGURATION 0), `len` bytes.
// TRLC-LINKS: REQ-SND-760
fn get_configuration(len: u16) -> [u8; 8] {
    Setup {
        bm: 0x80,
        req: 6,
        val: 0x0200,
        idx: 0,
        len,
    }
    .encode()
}

/// SET_CONFIGURATION(`value`).
// TRLC-LINKS: REQ-SND-760
fn set_configuration(value: u8) -> [u8; 8] {
    Setup {
        bm: 0x00,
        req: 9,
        val: value as u16,
        idx: 0,
        len: 0,
    }
    .encode()
}

/// The descriptors of a configuration descriptor set, up to the first one whose bLength is
/// below 2 or runs past the end.
// TRLC-LINKS: REQ-SND-760
fn descriptors(cfg: &[u8]) -> impl Iterator<Item = &[u8]> {
    let mut i = 0;
    std::iter::from_fn(move || {
        if i + 2 > cfg.len() {
            return None;
        }
        let len = cfg[i] as usize;
        if len < 2 || i + len > cfg.len() {
            return None;
        }
        let d = &cfg[i..i + len];
        i += len;
        Some(d)
    })
}

/// State of the interface search: the matching interface and its bulk endpoints so far.
#[derive(Default)]
struct Search {
    cur: Option<u8>,
    out: Option<u8>,
    inp: Option<u8>,
}

impl Search {
    // TRLC-LINKS: REQ-SND-760
    fn found(&self) -> Option<(u8, u8, u8)> {
        Some((self.cur?, self.out?, self.inp?))
    }

    /// An interface descriptor: ends a complete match, else starts a new candidate.
    // TRLC-LINKS: REQ-SND-760
    fn interface(&mut self, d: &[u8], triple: (u8, u8, u8)) -> Option<(u8, u8, u8)> {
        if let Some(f) = self.found() {
            return Some(f);
        }
        self.cur = ((d[5], d[6], d[7]) == triple).then_some(d[2]);
        self.out = None;
        self.inp = None;
        None
    }

    /// An endpoint descriptor: the first bulk OUT and bulk IN of a matching interface count.
    // TRLC-LINKS: REQ-SND-760
    fn endpoint(&mut self, d: &[u8]) {
        let bulk = d.len() >= 7 && d[3] & 3 == 2;
        if !bulk || self.cur.is_none() {
            return;
        }
        if d[2] & 0x80 != 0 {
            self.inp = self.inp.or(Some(d[2]));
        } else {
            self.out = self.out.or(Some(d[2]));
        }
    }
}

/// Find `(interface, bulk OUT ep, bulk IN ep)` for the class triple in a configuration
/// descriptor set (USB 2.0 §9.6.5–9.6.6).
// TRLC-LINKS: REQ-SND-760
pub fn find_interface(cfg: &[u8], triple: (u8, u8, u8)) -> Option<(u8, u8, u8)> {
    let mut search = Search::default();
    for d in descriptors(cfg) {
        let hit = match d[1] {
            4 if d.len() >= 9 => search.interface(d, triple),
            5 => {
                search.endpoint(d);
                None
            }
            _ => None,
        };
        if hit.is_some() {
            return hit;
        }
    }
    search.found()
}

/// The busid to import: the given one, or the first exported device with the triple.
// TRLC-LINKS: REQ-SND-760
fn resolve_busid(addr: &str, busid: Option<&str>, triple: (u8, u8, u8)) -> io::Result<String> {
    match busid {
        Some(b) => Ok(b.to_string()),
        None => usbip::client::devlist(addr)?
            .into_iter()
            .find(|d| d.interfaces.contains(&triple))
            .map(|d| d.busid)
            .ok_or_else(|| {
                io::Error::new(
                    io::ErrorKind::NotFound,
                    "no exported device has the editor interface",
                )
            }),
    }
}

/// OP_REQ_IMPORT the device `busid`; returns the connection and the device record.
// TRLC-LINKS: REQ-SND-760
fn import(addr: &str, busid: &str) -> io::Result<(TcpStream, DeviceRecord)> {
    let mut s = TcpStream::connect(addr)?;
    s.set_nodelay(true)?;
    let mut req = proto::VERSION.to_be_bytes().to_vec();
    req.extend(proto::OP_REQ_IMPORT.to_be_bytes());
    req.extend(0u32.to_be_bytes());
    let mut b = busid.as_bytes().to_vec();
    b.resize(32, 0);
    req.extend(b);
    s.write_all(&req)?;
    let mut h = [0u8; 8];
    s.read_exact(&mut h)?;
    if u32::from_be_bytes(h[4..8].try_into().unwrap()) != 0 {
        return Err(io::Error::new(
            io::ErrorKind::ConnectionRefused,
            "import refused",
        ));
    }
    let mut d = vec![0u8; 312];
    s.read_exact(&mut d)?;
    let dev = DeviceRecord::decode(&d)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bad device record"))?;
    Ok((s, dev))
}

/// The imported device before the reader thread starts: requests are answered in order.
struct Session {
    w: Writer,
    r: TcpStream,
}

impl Session {
    // TRLC-LINKS: REQ-SND-760
    fn control_in(&mut self, st: [u8; 8], len: u32) -> io::Result<Vec<u8>> {
        let seq = self.w.submit(Urb::control_in(st, len))?;
        let ret = proto::read_ret(&mut self.r, |q| q == seq)?;
        self.w.dirs.remove(&ret.seq);
        if ret.status != 0 {
            return Err(io::Error::other(format!(
                "control request failed ({})",
                ret.status
            )));
        }
        Ok(ret.data)
    }

    /// The whole configuration descriptor set: its 9-byte head, then wTotalLength bytes.
    // TRLC-LINKS: REQ-SND-760
    fn configuration(&mut self) -> io::Result<Vec<u8>> {
        let head = self.control_in(get_configuration(9), 9)?;
        if head.len() < 4 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "short configuration descriptor",
            ));
        }
        let total = u16::from_le_bytes([head[2], head[3]]);
        self.control_in(get_configuration(total), total as u32)
    }

    // SET_CONFIGURATION(bConfigurationValue), as a host driver would.
    // TRLC-LINKS: REQ-SND-760
    fn set_configuration(&mut self, value: u8) -> io::Result<()> {
        let seq = self.w.submit(Urb::control_out(set_configuration(value)))?;
        let ret = proto::read_ret(&mut self.r, |_| false)?;
        self.w.dirs.remove(&seq);
        if ret.status != 0 {
            return Err(io::Error::other(format!(
                "SET_CONFIGURATION failed ({})",
                ret.status
            )));
        }
        Ok(())
    }
}

impl Link {
    /// Import the device (by busid, or the first exporting the triple) and locate the interface.
    // TRLC-LINKS: REQ-SND-760
    pub fn open(addr: &str, busid: Option<&str>, triple: (u8, u8, u8)) -> io::Result<Link> {
        let busid = resolve_busid(addr, busid, triple)?;
        let (s, dev) = import(addr, &busid)?;
        let w = Writer {
            s: s.try_clone()?,
            seq: 0,
            devid: dev.devid(),
            dirs: BTreeMap::new(),
        };
        let mut session = Session { w, r: s };
        let cfg = session.configuration()?;
        let (interface, ep_out, ep_in) = find_interface(&cfg, triple).ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::NotFound,
                "editor interface not in the configuration",
            )
        })?;
        session.set_configuration(cfg[5])?;
        Ok(Link {
            w: Arc::new(Mutex::new(session.w)),
            r: session.r,
            vid: dev.vid,
            pid: dev.pid,
            interface,
            ep_out,
            ep_in,
        })
    }

    /// Start the reader thread; `deliver` gets each completed IN transfer. Returns the sender.
    // ENGMODEL-LINKS: DO-SND-STU-USB-TRANSFER
    // TRLC-LINKS: REQ-SND-762
    pub fn start(
        self,
        deliver: impl FnMut(Vec<u8>) + Send + 'static,
        ended: impl FnOnce() + Send + 'static,
    ) -> io::Result<Sender> {
        let w = self.w.clone();
        let ep_in = self.ep_in;
        let in_seq = w.lock().unwrap().submit(Urb::bulk_in(ep_in))?;
        let reader = Reader {
            w: w.clone(),
            r: self.r,
            ep_in,
            in_seq,
            deliver,
        };
        std::thread::spawn(move || {
            reader.run();
            ended();
        });
        Ok(Sender {
            w,
            ep_out: self.ep_out,
        })
    }
}

/// The reader thread: completes requests and keeps one bulk IN request outstanding.
struct Reader<F> {
    w: Arc<Mutex<Writer>>,
    r: TcpStream,
    ep_in: u8,
    in_seq: u32,
    deliver: F,
}

impl<F: FnMut(Vec<u8>)> Reader<F> {
    // TRLC-LINKS: REQ-SND-762
    fn run(mut self) {
        while self.step().is_some() {}
    }

    /// The next reply, or None when the connection closed.
    // TRLC-LINKS: REQ-SND-762, REQ-SND-764
    fn read(&mut self) -> Option<proto::Ret> {
        let w = &self.w;
        let dirs = |q: u32| w.lock().unwrap().dirs.get(&q).copied().unwrap_or(false);
        match proto::read_ret(&mut self.r, dirs) {
            Ok(x) => Some(x),
            Err(e) => {
                eprintln!("bridge: USB/IP connection closed: {e}");
                None
            }
        }
    }

    /// Handle one reply; None ends the thread.
    // TRLC-LINKS: REQ-SND-762
    fn step(&mut self) -> Option<()> {
        let ret = self.read()?;
        self.w.lock().unwrap().dirs.remove(&ret.seq);
        if ret.seq == self.in_seq {
            return self.completed_in(ret);
        }
        if ret.status != 0 {
            eprintln!("bridge: bulk OUT status {}", ret.status);
        }
        Some(())
    }

    /// The bulk IN request completed: deliver its data and submit the next one.
    // ENGMODEL-LINKS: DO-SND-STU-USB-TRANSFER
    // TRLC-LINKS: REQ-SND-762
    fn completed_in(&mut self, ret: proto::Ret) -> Option<()> {
        if ret.status == 0 && !ret.data.is_empty() {
            (self.deliver)(ret.data);
        } else if ret.status != 0 {
            eprintln!("bridge: bulk IN status {}", ret.status);
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        let urb = Urb::bulk_in(self.ep_in);
        self.in_seq = self.w.lock().unwrap().submit(urb).ok()?;
        Some(())
    }
}

pub struct Sender {
    w: Arc<Mutex<Writer>>,
    ep_out: u8,
}

impl Sender {
    /// One frame as one bulk OUT transfer, ended by a ZLP when its length is a packet multiple.
    // ENGMODEL-LINKS: DO-SND-STU-USB-TRANSFER
    // TRLC-LINKS: REQ-SND-761
    pub fn send(&self, data: &[u8]) -> io::Result<()> {
        let urb = Urb {
            ep: self.ep_out,
            dir_in: false,
            flags: proto::URB_ZERO_PACKET,
            len: data.len() as u32,
            setup: [0; 8],
            data,
        };
        self.w.lock().unwrap().submit(urb).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // TRLC-LINKS: REQ-SND-760
    #[test]
    fn finds_editor_interface() {
        let mut c = vec![9, 2, 0, 0, 2, 1, 0, 0x80, 50];
        // interface 0: audio (ignored)
        c.extend([9, 4, 0, 0, 1, 1, 1, 0, 0]);
        c.extend([7, 5, 0x81, 2, 0, 2, 0]);
        // interface 3: editor triple, bulk OUT 0x05 / IN 0x85 (plus an interrupt EP ignored)
        c.extend([9, 4, 3, 0, 3, 0xFF, 0x48, 0x01, 0]);
        c.extend([7, 5, 0x86, 3, 8, 0, 1]);
        c.extend([7, 5, 0x05, 2, 0, 2, 0]);
        c.extend([7, 5, 0x85, 2, 0, 2, 0]);
        assert_eq!(find_interface(&c, EDITOR_TRIPLE), Some((3, 0x05, 0x85)));
        assert_eq!(find_interface(&c, (0xFF, 0, 0)), None);
        assert_eq!(find_interface(&c[..20], EDITOR_TRIPLE), None);
    }
}
