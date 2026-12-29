> **WARNING: NOT TESTED ON REAL HARDWARE.** This software, with its sounds and its studio, has been
> tested in a simulator only. Our records name no firmware or sound of this project that was loaded onto
> a real unit, and nothing here counts as tested on one. For one command to a real unit they do not say
> which program sent it. Loading it can make your unit unusable for good, and may damage it or what is
> connected to it; very loud sound can harm speakers and hearing. There may be no way back to the
> original firmware. Do not load it onto a unit you cannot afford to lose. You use it at your own risk.
>
> This is an independent, unofficial project for the Line 6 Helix LT. It is not affiliated with,
> endorsed by or approved by Line 6 or Yamaha Guitar Group. Line 6 and Helix are trademarks of their
> owners and are used here only to say which unit this is for. Everything here is delivered as is,
> without any warranty; see the LICENSE file. None of this firmware has ever run on a real unit. It may
> damage a unit, and sound can suddenly be very loud.

# open-sound-studio

Sound Studio: make, collect, audition and export SHARC sound modules (`.ohx`), as a static web page or
as a native app. Split out of `open-sharc-sounds` with its history so Sound Studio can target multiple
devices while sharing the sound library, module format, `soundc` compiler and `soundconv` converter from
the sibling checkout `../open-sharc-sounds`.

Licence: GPL-3.0-or-later for every file of our own. Third-party code and fonts keep their licences
(`docs/third-party.md`, `src/licences.json`).

## Starting from a clean checkout

`./start.sh` builds what is missing and serves the page at `http://127.0.0.1:4173`;
`./start.sh native` builds and starts the native app.

Expected sibling checkouts in the parent directory (`..`):

- `open-sharc-sounds` (sound library, `soundc`, `soundconv`, `soundpack`, shared protocol fixtures)
- `open-sharc-toolchain` (Faust compiler for WebAssembly and SHARC toolchain)
- `open-helixlt-sim` (simulator and USB/IP bridge dependency)
- `open-helixlt-firmware` (simulated unit app and screen renderer)
- `open-helixlt-sdk` (for the native app)

## Native app prerequisites

The native app bundles the same static page inside a single program. On Linux `./start.sh native`
builds and starts the app; on Windows and macOS `npm run native:build` builds it and its installer.

| System | Needed beside Rust and Node |
|---|---|
| Linux | `libwebkit2gtk-4.1-dev`, `librsvg2-dev` |
| Windows | C++ build tools of Visual Studio (linker and `rc.exe`); WebView2 |
| macOS | Command line tools of Xcode |

The app has never been built or started on Windows or macOS, and no installer has been tried on any
system. The installers are not signed.

## Serving the page

Give the page an origin of its own when serving it to others (for example `https://studio.example/`),
not a subfolder beside unrelated pages: browsers share storage per origin, and the player's sounds and
signing key live there. Serve over HTTPS (required for WebUSB, MIDI and live input) and send
`Content-Security-Policy: frame-ancestors 'none'`. Nothing runs on the server; the page and its workers
make no network requests outside their own origin and loopback.

`node tools/native-check.mjs APP` starts the app on Linux, adds a sound to the trial unit, plays it into
a silent local audio server, and verifies that nothing reaches an external address.

## Export for hxtra

Sound Studio can compile a 16-sample `.ohx` module (`--block 16`) and check its DSPX import whitelist,
knob count, memory and cycle budget for `hxtra` ("Export for hxtra" on the Library and Create pages),
writing the `.ohx` file and a plain-text compatibility report. This export path has been verified in
simulation only and is **untested on real hardware**.
