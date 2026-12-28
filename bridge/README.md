# ohep-bridge

Connects Sound Studio to the simulated unit: a WebSocket server for the studio
(`ws://127.0.0.1:8765/ohep`, one binary message per OHEP frame) and a USB/IP client of the
simulator (`helixlt-sim run --usbip 127.0.0.1:3240`). It finds the studio interface
(class 0xFF/0x48/0x01) in the configuration descriptor, sets the configuration, keeps one bulk
IN request outstanding and forwards each frame as one bulk transfer (with a zero-length packet
when the length is a multiple of the packet size). See `docs/editor-protocol.md` §2.2.

    cargo run --release -- --usbip 127.0.0.1:3240 --listen 127.0.0.1:8765

Separate Cargo workspace: it depends on `open-helixlt-sim/crates/usbip` (MIT) by path, so the
simulator repository must be checked out next to this one. The simulator runs below real time;
the studio uses a 60 s request timeout on this connection.

Tests: RFC 6455 / FIPS 180-1 vectors, descriptor parsing, and an end-to-end run browser-side
WebSocket ⇄ bridge ⇄ USB/IP server ⇄ simulated USB host ⇄ `usbip::testdev::ModelDevice` with a
vendor handler (100, 512 and 1500-byte transfers).
