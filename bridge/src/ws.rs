// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! Minimal WebSocket server side (RFC 6455): opening handshake, binary/close/ping frames,
//! fragmentation. Enough for one editor connection; no extensions, no TLS (localhost only).

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::TcpStream;

const GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/// Largest message accepted from the browser (an OHEP frame is at most 64 KiB + header).
pub const MAX_MESSAGE: usize = 1 << 20;

/// SHA-1 (FIPS 180-4), only for the handshake's accept key.
// TRLC-LINKS: REQ-SND-763
pub fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
    for block in sha1_pad(data).chunks(64) {
        sha1_compress(&mut h, block);
    }
    let mut out = [0u8; 20];
    for (i, v) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&v.to_be_bytes());
    }
    out
}

/// The message with SHA-1 padding: 0x80, zeros to 56 mod 64, the bit length.
// TRLC-LINKS: REQ-SND-763
fn sha1_pad(data: &[u8]) -> Vec<u8> {
    let mut m = data.to_vec();
    let bits = (data.len() as u64).wrapping_mul(8);
    m.push(0x80);
    while m.len() % 64 != 56 {
        m.push(0);
    }
    m.extend_from_slice(&bits.to_be_bytes());
    m
}

/// The 80-word message schedule of one 64-byte block.
// TRLC-LINKS: REQ-SND-763
fn sha1_schedule(block: &[u8]) -> [u32; 80] {
    let mut w = [0u32; 80];
    for i in 0..16 {
        w[i] = u32::from_be_bytes(block[4 * i..4 * i + 4].try_into().unwrap());
    }
    for i in 16..80 {
        w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
    }
    w
}

/// Round function and constant of round `i` for the working state [a, b, c, d, e].
// TRLC-LINKS: REQ-SND-763
fn sha1_fk(i: usize, [_, b, c, d, _]: [u32; 5]) -> (u32, u32) {
    match i {
        0..=19 => ((b & c) | (!b & d), 0x5A827999),
        20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
        40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
        _ => (b ^ c ^ d, 0xCA62C1D6),
    }
}

/// Process one 64-byte block into the hash state.
// TRLC-LINKS: REQ-SND-763
fn sha1_compress(h: &mut [u32; 5], block: &[u8]) {
    let w = sha1_schedule(block);
    let [mut a, mut b, mut c, mut d, mut e] = *h;
    for (i, wi) in w.iter().enumerate() {
        let (f, k) = sha1_fk(i, [a, b, c, d, e]);
        let t = a
            .rotate_left(5)
            .wrapping_add(f)
            .wrapping_add(e)
            .wrapping_add(k)
            .wrapping_add(*wi);
        e = d;
        d = c;
        c = b.rotate_left(30);
        b = a;
        a = t;
    }
    for (x, y) in h.iter_mut().zip([a, b, c, d, e]) {
        *x = x.wrapping_add(y);
    }
}

// TRLC-LINKS: REQ-SND-763
pub fn base64(data: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::new();
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        s.push(A[(n >> 18) as usize & 63] as char);
        s.push(A[(n >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 {
            A[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        s.push(if c.len() > 2 {
            A[n as usize & 63] as char
        } else {
            '='
        });
    }
    s
}

// TRLC-LINKS: REQ-SND-763
pub fn accept_key(key: &str) -> String {
    base64(&sha1(format!("{}{GUID}", key.trim()).as_bytes()))
}

/// Hosts of the pages that this computer itself serves, and of the native app.
const OWN_HOSTS: [&str; 4] = ["localhost", "127.0.0.1", "[::1]", "tauri.localhost"];

/// The host of an origin such as `http://127.0.0.1:4174`; `None` when it is not one.
// TRLC-LINKS: REQ-SND-693
fn host_of(origin: &str) -> Option<&str> {
    let (_, rest) = origin.split_once("://")?;
    let end = match rest.rsplit_once(':') {
        Some((host, port)) if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => {
            host.len()
        }
        _ => rest.len(),
    };
    Some(&rest[..end])
}

/// May the page of this origin reach the unit? A browser lets every page open a WebSocket to this
/// computer and names the page's origin; a program that is not a browser names none.
// TRLC-LINKS: REQ-SND-693
fn may_connect(origin: Option<&str>, allowed: &[String]) -> bool {
    let Some(o) = origin else { return true };
    allowed.iter().any(|a| a == o) || host_of(o).is_some_and(|h| OWN_HOSTS.contains(&h))
}

/// The upgrade headers of the opening handshake.
#[derive(Default)]
struct UpgradeHeaders {
    key: Option<String>,
    origin: Option<String>,
    upgrade: bool,
}

impl UpgradeHeaders {
    /// Note one header line.
    // TRLC-LINKS: REQ-SND-763
    fn note(&mut self, line: &str) {
        let Some((k, v)) = line.split_once(':') else {
            return;
        };
        match k.trim().to_ascii_lowercase().as_str() {
            "sec-websocket-key" => self.key = Some(v.trim().to_string()),
            "origin" => self.origin = Some(v.trim().to_ascii_lowercase()),
            "upgrade" => self.upgrade = v.trim().eq_ignore_ascii_case("websocket"),
            _ => {}
        }
    }

    /// Read header lines up to the blank line (or end of stream).
    // TRLC-LINKS: REQ-SND-763
    fn read(r: &mut impl BufRead) -> io::Result<Self> {
        let mut headers = Self::default();
        loop {
            let mut l = String::new();
            if r.read_line(&mut l)? == 0 || l == "\r\n" || l == "\n" {
                return Ok(headers);
            }
            if l.len() > 8192 {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "header too long",
                ));
            }
            headers.note(&l);
        }
    }
}

/// Answer a request that is not served, and say why to the caller.
// TRLC-LINKS: REQ-SND-693, REQ-SND-763
fn refuse(stream: &mut TcpStream, status: &str, why: String) -> io::Result<String> {
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    )?;
    Err(io::Error::new(io::ErrorKind::InvalidData, why))
}

/// Read the HTTP upgrade request and answer it. Returns the request path. Pages of this computer,
/// and those of the `allowed` origins, may connect.
// TRLC-LINKS: REQ-SND-693, REQ-SND-763
pub fn handshake(stream: &mut TcpStream, allowed: &[String]) -> io::Result<String> {
    let mut r = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    r.read_line(&mut line)?;
    let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
    let headers = UpgradeHeaders::read(&mut r)?;
    let upgrade = headers.upgrade;
    let Some(key) = headers.key.filter(|_| upgrade) else {
        return refuse(
            stream,
            "400 Bad Request",
            "not a WebSocket upgrade".to_string(),
        );
    };
    let origin = headers.origin.as_deref();
    if !may_connect(origin, allowed) {
        let o = origin.unwrap_or_default();
        let why = format!("a page of {o} was refused; --origin {o} lets it in");
        return refuse(stream, "403 Forbidden", why);
    }
    write!(
        stream,
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        accept_key(&key)
    )?;
    Ok(path)
}

#[derive(Debug, PartialEq, Eq)]
pub enum Message {
    Binary(Vec<u8>),
    Text(String),
    Close,
}

/// One unmasked client frame.
struct Frame {
    fin: bool,
    op: u8,
    data: Vec<u8>,
}

/// The payload length: the 7-bit field, or the 16- or 64-bit extension it selects.
// TRLC-LINKS: REQ-SND-761, REQ-SND-763
fn read_len(s: &mut impl Read, short: u8) -> io::Result<u64> {
    if short == 126 {
        let mut b = [0u8; 2];
        s.read_exact(&mut b)?;
        Ok(u16::from_be_bytes(b) as u64)
    } else if short == 127 {
        let mut b = [0u8; 8];
        s.read_exact(&mut b)?;
        Ok(u64::from_be_bytes(b))
    } else {
        Ok(short as u64)
    }
}

/// Read one frame; `buffered` bytes of the message are already held.
// TRLC-LINKS: REQ-SND-761, REQ-SND-763
fn read_frame(s: &mut impl Read, buffered: usize) -> io::Result<Frame> {
    let mut h = [0u8; 2];
    s.read_exact(&mut h)?;
    let fin = h[0] & 0x80 != 0;
    let op = h[0] & 0x0F;
    let masked = h[1] & 0x80 != 0;
    let len = read_len(s, h[1] & 0x7F)?;
    if !masked {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "client frame not masked",
        ));
    }
    if len as usize > MAX_MESSAGE || buffered + len as usize > MAX_MESSAGE {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "message too large",
        ));
    }
    let mut mask = [0u8; 4];
    s.read_exact(&mut mask)?;
    let mut data = vec![0u8; len as usize];
    s.read_exact(&mut data)?;
    for (i, b) in data.iter_mut().enumerate() {
        *b ^= mask[i % 4];
    }
    Ok(Frame { fin, op, data })
}

/// The complete message, typed by the opcode of its first frame.
// TRLC-LINKS: REQ-SND-761, REQ-SND-763
fn complete(first_op: Option<u8>, msg: Vec<u8>) -> Message {
    match first_op {
        Some(0x1) => Message::Text(String::from_utf8_lossy(&msg).into_owned()),
        _ => Message::Binary(msg),
    }
}

/// Read one complete message (answers pings itself).
// TRLC-LINKS: REQ-SND-761, REQ-SND-763
pub fn read_message(s: &mut TcpStream) -> io::Result<Message> {
    let mut msg = Vec::new();
    let mut first_op = None;
    loop {
        let frame = read_frame(s, msg.len())?;
        match frame.op {
            0x8 => {
                let _ = write_frame(s, 0x8, &[]);
                return Ok(Message::Close);
            }
            0x9 => {
                write_frame(s, 0xA, &frame.data)?;
                continue;
            }
            0xA => continue,
            0x0..=0x2 => {}
            _ => return Err(io::Error::new(io::ErrorKind::InvalidData, "bad opcode")),
        }
        if frame.op != 0 {
            first_op = Some(frame.op);
        }
        msg.extend_from_slice(&frame.data);
        if frame.fin {
            return Ok(complete(first_op, msg));
        }
    }
}

/// Write one unmasked frame (server to client).
// TRLC-LINKS: REQ-SND-762, REQ-SND-763
pub fn write_frame(s: &mut impl Write, op: u8, data: &[u8]) -> io::Result<()> {
    let mut h = vec![0x80 | op];
    let n = data.len();
    if n < 126 {
        h.push(n as u8);
    } else if n < 65536 {
        h.push(126);
        h.extend_from_slice(&(n as u16).to_be_bytes());
    } else {
        h.push(127);
        h.extend_from_slice(&(n as u64).to_be_bytes());
    }
    h.extend_from_slice(data);
    s.write_all(&h)
}

#[cfg(test)]
mod tests {
    use super::*;

    // TRLC-LINKS: REQ-SND-693
    #[test]
    fn only_pages_of_this_computer_or_of_a_named_origin_may_connect() {
        let named = ["https://studio.example".to_string()];
        let may = |o: &str| may_connect(Some(o), &named);
        for o in [
            "http://localhost:4174",
            "http://127.0.0.1:8080",
            "http://[::1]:4174",
            "http://[::1]",
            "tauri://localhost",
            "https://tauri.localhost",
            "https://studio.example",
        ] {
            assert!(may(o), "{o}");
        }
        for o in [
            "https://elsewhere.example",
            "http://localhost.elsewhere.example",
            "http://elsewhere.example:4174",
            "http://127.0.0.1.elsewhere.example",
            "https://studio.example.elsewhere.example",
            "https://studio.example:81",
            "http://elsewhere.example/localhost",
            "null",
            "",
        ] {
            assert!(!may(o), "{o}");
        }
        assert!(may_connect(None, &[]), "a program that is no browser");
    }

    // TRLC-LINKS: REQ-SND-763
    #[test]
    fn rfc_vectors() {
        assert_eq!(
            sha1(b"abc")
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>(),
            "a9993e364706816aba3e25717850c26c9cd0d89d"
        );
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64(b"fo"), "Zm8=");
        // RFC 6455 §1.3 example.
        assert_eq!(
            accept_key("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
    }
}
