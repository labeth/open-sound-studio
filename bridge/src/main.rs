// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! ohep-bridge: connects the browser editor (WebSocket, docs/editor-protocol.md §2.4) to the
//! simulated unit's editor interface over USB/IP (`helixlt-sim run --usbip ADDR`).
//!
//! It imports the exported device, finds the interface with the editor's class triple
//! (0xFF/0x48/0x01 by default) and its bulk endpoints from the configuration descriptor, sets
//! configuration 1, keeps one bulk IN request outstanding, and forwards: one WebSocket binary
//! message ⇄ one bulk transfer (OUT transfers end with a zero-length packet when needed).
//!
//!     ohep-bridge [--usbip 127.0.0.1:3240] [--busid 1-1] [--listen 127.0.0.1:8765]
//!                 [--class 0xff --subclass 0x48 --protocol 0x01] [--origin URL]...
//!
//! A page of another computer is refused, as any page in the browser can try to connect; `--origin
//! https://studio.example` lets the pages of that address in.

mod usb;
mod ws;

use std::net::{Shutdown, TcpListener};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

// TRLC-LINKS: REQ-SND-765
fn num(s: &str) -> u8 {
    let s = s.trim();
    let v = if let Some(h) = s.strip_prefix("0x") {
        u8::from_str_radix(h, 16)
    } else {
        s.parse()
    };
    v.unwrap_or_else(|_| {
        eprintln!("not a byte: {s}");
        std::process::exit(2)
    })
}

/// Command-line options.
struct Args {
    usbip_addr: String,
    busid: Option<String>,
    listen: String,
    triple: (u8, u8, u8),
    /// Pages of other computers that may connect.
    origins: Vec<String>,
}

impl Args {
    // ENGMODEL-LINKS: IF-SND-STU-BRIDGE-CLI, DO-SND-STU-BRIDGE-OPTIONS
    // TRLC-LINKS: REQ-SND-765
    fn parse() -> Self {
        let mut opts = Args {
            usbip_addr: "127.0.0.1:3240".to_string(),
            busid: None,
            listen: "127.0.0.1:8765".to_string(),
            triple: usb::EDITOR_TRIPLE,
            origins: Vec::new(),
        };
        let mut args = std::env::args().skip(1);
        while let Some(a) = args.next() {
            let v = || {
                args.next().unwrap_or_else(|| {
                    eprintln!("{a} needs a value");
                    std::process::exit(2)
                })
            };
            opts.set(&a, v);
        }
        opts
    }

    /// Apply option `a`; `v` takes its value from the command line.
    // TRLC-LINKS: REQ-SND-765
    fn set(&mut self, a: &str, mut v: impl FnMut() -> String) {
        match a {
            "--usbip" => self.usbip_addr = v(),
            "--busid" => self.busid = Some(v()),
            "--listen" => self.listen = v(),
            "--origin" => self
                .origins
                .push(v().trim_end_matches('/').to_ascii_lowercase()),
            _ => {
                let part = self.part_of_triple(a); // first: an unknown option has no value to ask for
                *part = num(&v());
            }
        }
    }

    /// The part of the USB interface's triple that option `a` names; the last of the options.
    // TRLC-LINKS: REQ-SND-765
    fn part_of_triple(&mut self, a: &str) -> &mut u8 {
        match a {
            "--class" => &mut self.triple.0,
            "--subclass" => &mut self.triple.1,
            "--protocol" => &mut self.triple.2,
            _ => {
                eprintln!("unknown argument {a}");
                std::process::exit(2);
            }
        }
    }
}

// TRLC-LINKS: REQ-SND-765, REQ-SND-760, REQ-SND-764
fn main() -> std::io::Result<()> {
    let Args {
        usbip_addr,
        busid,
        listen,
        triple,
        origins,
    } = Args::parse();
    let link = usb::Link::open(&usbip_addr, busid.as_deref(), triple)?;
    eprintln!(
        "bridge: device {:04x}:{:04x} interface {} EP OUT {:#04x} IN {:#04x}",
        link.vid, link.pid, link.interface, link.ep_out, link.ep_in
    );
    let server = TcpListener::bind(&listen)?;
    eprintln!("bridge: ws://{listen}/ohep");
    serve(server, link, &origins)
}

type Sink = Arc<Mutex<Option<std::net::TcpStream>>>;

/// Forward one completed IN transfer to the connected editor, if any.
// TRLC-LINKS: REQ-SND-762
fn to_editor(sink: &Sink, data: &[u8]) {
    if let Some(s) = sink.lock().unwrap().as_mut() {
        let _ = ws::write_frame(s, 0x2, data);
    }
}

/// Forward the editor's binary messages until it closes; an error is a lost USB/IP link.
// ENGMODEL-LINKS: DO-SND-EDITOR-MESSAGE
// TRLC-LINKS: REQ-SND-761, REQ-SND-764
fn relay(s: &mut std::net::TcpStream, out: &usb::Sender) -> std::io::Result<()> {
    loop {
        match ws::read_message(s) {
            Ok(ws::Message::Binary(b)) => out
                .send(&b)
                .inspect_err(|e| eprintln!("bridge: USB/IP link lost: {e}"))?,
            Ok(ws::Message::Text(_)) => {}
            Ok(ws::Message::Close) | Err(_) => return Ok(()),
        }
    }
}

/// The unit is gone: the editor learns it now, and not when its next request gets no answer.
// TRLC-LINKS: REQ-SND-764
fn hang_up(sink: &Sink) {
    if let Some(s) = sink.lock().unwrap().take() {
        let _ = s.shutdown(Shutdown::Both);
    }
}
// TRLC-LINKS: REQ-SND-764
fn still_there(over: &AtomicBool) -> std::io::Result<()> {
    match over.load(Ordering::SeqCst) {
        true => Err(std::io::Error::other("the simulated unit is gone")),
        false => Ok(()),
    }
}

/// Accept editor connections one at a time and forward frames.
// ENGMODEL-LINKS: IF-SND-STU-BRIDGE-WS
// TRLC-LINKS: REQ-SND-763, REQ-SND-764
pub fn serve(server: TcpListener, link: usb::Link, origins: &[String]) -> std::io::Result<()> {
    let sink: Sink = Arc::new(Mutex::new(None));
    let sink2 = sink.clone();
    let (sink3, over) = (sink.clone(), Arc::new(AtomicBool::new(false)));
    let over2 = over.clone();
    let deliver = move |data: Vec<u8>| to_editor(&sink2, &data);
    let out = link.start(deliver, move || {
        over2.store(true, Ordering::SeqCst);
        hang_up(&sink3);
    })?;
    for conn in server.incoming() {
        still_there(&over)?;
        let Ok(mut s) = conn else {
            continue;
        };
        if let Err(e) = ws::handshake(&mut s, origins) {
            eprintln!("bridge: {e}");
            continue;
        }
        let _ = s.set_nodelay(true);
        *sink.lock().unwrap() = Some(s.try_clone()?);
        still_there(&over)?;
        relay(&mut s, &out)?;
        still_there(&over)?;
        *sink.lock().unwrap() = None;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::time::Duration;
    use usbip::host::SLOT_PS;
    use usbip::server::{ExportConfig, Exporter};
    use usbip::testdev::{ModelDevice, VendorReply};

    /// Client-side (masked) WebSocket frame.
    fn client_frame(data: &[u8]) -> Vec<u8> {
        let mut f = vec![0x82];
        if data.len() < 126 {
            f.push(0x80 | data.len() as u8);
        } else {
            f.push(0x80 | 126);
            f.extend((data.len() as u16).to_be_bytes());
        }
        let mask = [0x12, 0x34, 0x56, 0x78];
        f.extend(mask);
        f.extend(data.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
        f
    }

    fn read_server_frame(s: &mut TcpStream) -> Vec<u8> {
        let mut h = [0u8; 2];
        s.read_exact(&mut h).unwrap();
        assert_eq!(h[0], 0x82);
        let mut n = (h[1] & 0x7F) as usize;
        if n == 126 {
            let mut b = [0u8; 2];
            s.read_exact(&mut b).unwrap();
            n = u16::from_be_bytes(b) as usize;
        }
        let mut d = vec![0u8; n];
        s.read_exact(&mut d).unwrap();
        d
    }

    /// Export a model device (vendor bulk handler that answers every transfer with its bytes
    /// reversed) on a free port; returns its address.
    fn spawn_reversing_device() -> String {
        let mut exp = Exporter::bind("127.0.0.1:0", ExportConfig::default()).unwrap();
        let addr = exp.local_addr().unwrap().to_string();
        std::thread::spawn(move || {
            let mut dev = ModelDevice::new().with_vendor(Box::new(|d: &[u8]| VendorReply {
                transfers: vec![d.iter().rev().copied().collect()],
                disconnect: false,
            }));
            let mut t = 0;
            loop {
                exp.advance(t, &mut dev);
                t += SLOT_PS;
                if t % (SLOT_PS * 64) == 0 {
                    std::thread::yield_now();
                }
            }
        });
        addr
    }

    /// Wait for the device to be exported.
    fn open_link(addr: &str) -> usb::Link {
        for _ in 0..200 {
            match usb::Link::open(addr, None, (0xFF, 0, 0)) {
                Ok(l) => return l,
                Err(_) => std::thread::sleep(Duration::from_millis(25)),
            }
        }
        panic!("device exported")
    }

    /// Ask for a WebSocket as a page of `origin` does; the answer up to the blank line.
    fn ask(ws_addr: std::net::SocketAddr, origin: &str) -> (TcpStream, String) {
        let mut c = TcpStream::connect(ws_addr).unwrap();
        c.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        write!(
            c,
            "GET /ohep HTTP/1.1\r\nHost: x\r\nOrigin: {origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        .unwrap();
        let mut resp = Vec::new();
        while !resp.ends_with(b"\r\n\r\n") {
            let mut b = [0u8; 1];
            c.read_exact(&mut b).unwrap();
            resp.push(b[0]);
        }
        (c, String::from_utf8(resp).unwrap())
    }

    /// Connect to the bridge and complete the WebSocket handshake.
    fn connect_editor(ws_addr: std::net::SocketAddr) -> TcpStream {
        let (c, resp) = ask(ws_addr, "http://127.0.0.1:4174");
        assert!(resp.starts_with("HTTP/1.1 101") && resp.contains("s3pPLMBiTxaQ9kYGzzhZRbK+xOo="));
        c
    }

    /// Browser ⇄ bridge ⇄ USB/IP ⇄ simulated USB host ⇄ model device (vendor bulk handler that
    /// answers every transfer with its bytes reversed).
    // TRLC-LINKS: REQ-SND-693, REQ-SND-760, REQ-SND-761, REQ-SND-762, REQ-SND-763
    #[test]
    fn end_to_end_through_usbip() {
        let addr = spawn_reversing_device();
        let link = open_link(&addr);
        assert_eq!((link.ep_out, link.ep_in), (0x01, 0x81));
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let ws_addr = server.local_addr().unwrap();
        std::thread::spawn(move || serve(server, link, &[]));

        // A page of somewhere else gets nothing, and the next one is served all the same.
        let (_, refused) = ask(ws_addr, "https://elsewhere.example");
        assert!(refused.starts_with("HTTP/1.1 403"), "{refused}");
        let mut c = connect_editor(ws_addr);
        // A short transfer and one of exactly 512 bytes (ends with a zero-length packet).
        for len in [100usize, 512, 1500] {
            let msg: Vec<u8> = (0..len).map(|i| (i * 7) as u8).collect();
            c.write_all(&client_frame(&msg)).unwrap();
            let back = read_server_frame(&mut c);
            assert_eq!(
                back,
                msg.iter().rev().copied().collect::<Vec<_>>(),
                "len {len}"
            );
        }
    }
}
