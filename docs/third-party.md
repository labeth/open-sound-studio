# Third-party code and formats

## soundconv (Rust dependencies)

| name | version | licence | origin | use |
|---|---|---|---|---|
| serde_json | 1.0.157 | MIT OR Apache-2.0 | https://github.com/serde-rs/json | reading `.nam` and RTNeural JSON |
| serde_core | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde | (dependency of serde_json) |
| itoa | 1.0.19 | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa | (dependency of serde_json) |
| memchr | 2.8.3 | Unlicense OR MIT | https://github.com/BurntSushi/memchr | (dependency of serde_json) |
| zmij | 1.0.23 | MIT | https://github.com/dtolnay/zmij | (dependency of serde_json) |

No code is copied into the repository; these are crates.io dependencies.

## Formats read for interoperability (no code copied)

| format | documentation | notes |
|---|---|---|
| NAM `.nam` model JSON | https://neural-amp-modeler.readthedocs.io/en/latest/model-file.html; weight order from NeuralAmpModelerCore loaders (MIT, Steven Atkinson) | `crates/soundconv/src/nam.rs` |
| RTNeural model JSON | RTNeural `RTNeural/model_loader.h` (BSD-3-Clause, Jatin Chowdhury) | `crates/soundconv/src/rtneural.rs` |
| AIDA-X model JSON keys (`in_skip`, `in_gain`, `out_gain`, supported shapes) | AIDA-X `src/model_variant.hpp`, `src/aidadsp-plugin.cpp` (GPL-3.0, AidaDSP) | same |
| RIFF/WAVE, WAVE_FORMAT_EXTENSIBLE | Microsoft Multimedia Programming Interface and Data Specifications 1.0; WAVEFORMATEXTENSIBLE docs | `crates/soundconv/src/wav.rs` |
| SPDX licence expressions | SPDX specification 2.3, annex D | `crates/soundpack/src/licence.rs` |

## studio

The Faust compiler 2.79.3 and its libraries (LGPL-2.1-or-later; the libraries carry their own
licences, see `COPYING.txt`) are a separate program beside the page, in `faust/`: the WebAssembly
build of open-sharc-toolchain (`tools/faust-sir/build-wasm.sh`). `studio/tools/copy-faust.mjs` copies
the whole build, with `COPYING.txt` and `SOURCE.txt`, which says where its exact source is.
The About page of the studio shows this list (`studio/src/licences.json`); a test compares both with
`package-lock.json` and the `Cargo.lock` files of `studio/`. `studio/bridge` depends by path on `usbip` of the sibling repository
open-helixlt-sim (same project), not copied.

### In the page (npm)

| package | version | licence | source |
|---|---|---|---|
| `@codemirror/autocomplete` | 6.20.4 | MIT | https://code.haverbeke.berlin/codemirror/autocomplete |
| `@codemirror/commands` | 6.11.2 | MIT | https://code.haverbeke.berlin/codemirror/commands |
| `@codemirror/lang-cpp` | 6.0.3 | MIT | https://github.com/codemirror/lang-cpp |
| `@codemirror/language` | 6.13.1 | MIT | https://code.haverbeke.berlin/codemirror/language |
| `@codemirror/lint` | 6.9.8 | MIT | https://code.haverbeke.berlin/codemirror/lint |
| `@codemirror/search` | 6.7.3 | MIT | https://code.haverbeke.berlin/codemirror/search |
| `@codemirror/state` | 6.7.6 | MIT | https://code.haverbeke.berlin/codemirror/state |
| `@codemirror/streamparser` | 6.0.0 | MIT | https://code.haverbeke.berlin/codemirror/streamparser |
| `@codemirror/view` | 6.44.4 | MIT | https://code.haverbeke.berlin/codemirror/view |
| `@fontsource-variable/archivo` | 5.3.1 | OFL-1.1 | https://github.com/fontsource/font-files |
| `@fontsource/commit-mono` | 5.3.1 | OFL-1.1 | https://github.com/fontsource/font-files |
| `@lezer/common` | 1.5.7 | MIT | https://code.haverbeke.berlin/lezer/common |
| `@lezer/cpp` | 1.1.6 | MIT | https://code.haverbeke.berlin/lezer/cpp |
| `@lezer/highlight` | 1.2.5 | MIT | https://code.haverbeke.berlin/lezer/highlight |
| `@lezer/lr` | 1.4.14 | MIT | https://code.haverbeke.berlin/lezer/lr |
| `@marijn/find-cluster-break` | 1.0.4 | MIT | https://code.haverbeke.berlin/marijn/find-cluster-break |
| `@noble/ed25519` | 3.3.0 | MIT | https://github.com/paulmillr/noble-ed25519 |
| `@preact/signals` | 2.12.0 | MIT | https://github.com/preactjs/signals |
| `@preact/signals-core` | 1.15.0 | MIT | https://github.com/preactjs/signals |
| `@tauri-apps/api` | 2.13.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `codemirror` | 6.0.2 | MIT | https://github.com/codemirror/basic-setup |
| `crelt` | 1.0.7 | MIT | https://code.haverbeke.berlin/marijn/crelt |
| `preact` | 11.3.0 | MIT | https://github.com/preactjs/preact |
| `style-mod` | 4.1.5 | MIT | https://code.haverbeke.berlin/marijn/style-mod |
| `w3c-keyname` | 2.2.8 | MIT | https://github.com/marijnh/w3c-keyname |

### In the page and the native program, from no package list

| part | version | licence | source | where |
|---|---|---|---|---|
| Emscripten's run-time, with musl and the LLVM libraries (compiler-rt, libc++) | 4.0.23 | MIT OR NCSA; MIT; Apache-2.0 WITH LLVM-exception | https://github.com/emscripten-core/emscripten | the WebAssembly files made with Emscripten |
| Rust's standard library | 1.94.0 | MIT OR Apache-2.0 | https://github.com/rust-lang/rust | the WebAssembly files and programs made with Rust |
| Open Sans | 1.10 | Apache-2.0 | https://www.opensans.com/ | drawn into the picture of the unit's screen (open-helixlt-firmware, `host/crates/ohfw-gfx/fonts`) |
| `libsharc-rt` | that of the compiler | MIT | https://github.com/labeth/open-sharc-toolchain | the unit files of the sounds |
| `hxtra` (RAM runner `ramrun.js`, `firmware-ramboot.dfu`, `ramboot-hook.bin`, and HX Stomp 3.80.0 patching/RAM-run layout) | 1.2.1 | GPL-3.0-or-later | https://github.com/wisemandenny/hxtra (Copyright (C) 2026 Derek Bui) | `src/lib/ramrun.ts`, `public/stomp/firmware-ramboot.dfu`, `builder/src/stomp/` (no Line 6 firmware is included; users supply their own) |

### Development only (npm)

| package | version | licence | source |
|---|---|---|---|
| `@axe-core/playwright` | 4.14.1 | MPL-2.0 | https://github.com/dequelabs/axe-core-npm |
| `@biomejs/biome` | 2.6.12 | MIT OR Apache-2.0 | https://github.com/biomejs/biome |
| `@playwright/test` | 1.66.1 | Apache-2.0 | https://github.com/microsoft/playwright |
| `@preact/preset-vite` | 2.10.6 | MIT | https://github.com/preactjs/preset-vite |
| `@tauri-apps/cli` | 2.13.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `@types/node` | 26.6.12 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `typescript` | 7.1.2 | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `vite` | 8.4.5 | MIT | https://github.com/vitejs/vite |
| `vitest` | 5.1.2 | MIT | https://github.com/vitest-dev/vitest |

## sound-ref / sound-dsp (ported code)

Algorithms ported from GPL-3-compatible projects. The Rust reference (`sound-ref`) follows the
original operation order; the SHARC kernels (`sound-dsp`) follow the reference. The copyright
notices of the sources apply to these ports.

| piece | source (version) | licence | copyright | files here |
|---|---|---|---|---|
| Huovilainen ladder filter (`Huov`), fast clamped tanh, fastexp | sst-filters `include/sst/filters/VintageLadders.h`, sst-basic-blocks `include/sst/basic-blocks/dsp/FastMath.h` (main, 2026-11) | GPL-3.0-or-later | Copyright 2019-2025, various authors (Surge Synth Team); model by A. Huovilainen, original implementation V. Lazzarini (CSound5) | `crates/sound-ref/src/port.rs` (`Ladder`), `crates/sound-dsp/asm/blocks/ladder.s` |
| Tone stack coefficients (component values of three passive stack styles; analog-to-digital formulas) | Guitarix `trunk/src/LV2/faust/tonestack.dsp` (master, 2026-11) | GPL-2.0-or-later | Copyright Hermann Meyer, James Warden, Andreas Degert and Guitarix contributors; component values from CAPS (Tim Goetze), after D. T. Yeh and J. O. Smith, DAFx 2006 | `crates/sound-ref/src/port.rs` (`Tonestack`), `crates/sound-dsp/asm/blocks/iir3.s`, `crates/sound-dsp/c/lightamp.c` (`la_tonestack`, the same formulas in C) |
| Triode transfer table (Koren model, grid-current and plate solves) and tube stage structure (`tubestageF`) | Guitarix `trunk/tools/tube_transfer.py`, `trunk/src/faust/guitarix.lib` (master, 2026-11) | GPL-2.0-or-later | Copyright (C) 2009, 2010 Hermann Meyer, James Warden, Andreas Degert; (C) 2011 Pete Shorthose; model after N. Koren (Glass Audio 1996) | `crates/sound-ref/src/port.rs` (`Triode`, `TubeStage`), `crates/sound-dsp/asm/blocks/tube.s`; used in `crates/sound-dsp/c/lightamp.c` with the generated `la_data.c` (12AX7 table) |

The NAM, RTNeural/AIDA-X and Dattorro/Simper/RBJ algorithms in sound-ref are our own
implementations of published descriptions (cited in the source files), not copied code.

## library: drives, amplifiers, cabinets, dynamics, equalisers (methods, no code copied)

Written for this repository from published equations; no code, tables, captures or impulse responses of
others are used. The sources are cited at the top of `library/lib/guitar.lib` and per family in
`library/CATALOGUE-guitar.md`.

| method | publication | files |
|---|---|---|
| antiderivative antialiasing of waveshapers | Parker, Zavalishin, Le Bivic, DAFx-16; Bilbao, Esqueda, Parker, Valimaki, IEEE SPL 24, 2017 | `library/lib/guitar.lib` |
| half-band all-pass filters | Valenzuela, Constantinides, IEE Proc. G 130, 1983 (coefficients computed from the design formulas) | same |
| tone network | Yeh, Smith, DAFx-06; checked against our nodal analysis in `library/test/blocks.py` | same |
| compressor gain computer | Giannoulis, Massberg, Reiss, JAES 60(6), 2012 | `library/dynamics` |
| shelves and bells | Bristow-Johnson, "Audio EQ cookbook"; Simper, 2013 | `library/lib/guitar.lib`, `library/lib/filter.h` |

## library: modulation, delay, reverb, pitch, filters, utilities (methods, no code copied)

Written for this repository from the publications below. No code, coefficients or impulse responses of others
are used; tables of numbers were computed from the design formulas. `library/CATALOGUE-fx.md` names the
source of each sound.

| method | publication | files |
|---|---|---|
| moving delay lines, plate reverb | Dattorro, "Effect Design", JAES 45(9) and 45(10), 1997 | `library/lib/fx_line.lib`, `library/modulation`, `library/reverb/plate.dsp` |
| feedback delay networks and their decay | Jot, Chaigne, AES 90, 1991; Gardner, "Reverberation Algorithms", 1998 | `library/lib/fx_reverb.lib` |
| allpass diffusers and comb reverbs | Schroeder, "Natural Sounding Artificial Reverberation", JAES 10, 1962 | same, `library/reverb/lofi_reverb.dsp` |
| first reflections by image sources | Allen, Berkley, JASA 65, 1979 | `library/reverb/room.dsp`, `hall.dsp` |
| echo density | Abel, Huang, AES 121, 2006 | `library/test/fx_reverb_test.py` |
| spring reverb by stretched allpasses | Valimaki, Parker, Abel, JAES 58, 2010 | `library/reverb/spring.c` |
| convolution in partitions | Gardner, JAES 43, 1995; Wefers, "Partitioned Convolution Algorithms", 2015 | `library/reverb/irverb.c` |
| a large transform in two steps | Bailey, "FFTs in external or hierarchical memory", J. Supercomputing 4, 1990 | `library/reverb/irverb.c` |
| Fourier transform without sorting | Stockham, AFIPS 28, 1966 | `library/lib/fourier.h` |
| shifting the peaks of a phase vocoder | Laroche, Dolson, IEEE WASPAA, 1999 | `library/pitch/chord_shifter.c` |
| splices at the best fit | Roucos, Wilgus, ICASSP, 1985 | `library/lib/fx_pitch.lib` |
| state-variable filters | Zavalishin, "The Art of VA Filter Design"; Simper, 2013 | `library/lib/fx_tone.lib` |
| ladder filter | Valimaki, Huovilainen, Computer Music Journal 30(2), 2006 | same |
| saw without aliases | Valimaki, Huovilainen, IEEE SPM 24(2), 2007 | `library/lib/fx_osc.lib` |
| half-band and analytic all-pass filters | Valenzuela, Constantinides, IEE Proc. G 130, 1983 | same, `library/modulation/frequency_shifter.dsp` |
| crossover | Linkwitz, JAES 24, 1976 | `library/utility/band_splitter.dsp` |
| rotating speaker | Smith, Serafin, Abel, Berners, DAFx, 2002 | `library/modulation/rotary_speaker.dsp` |
| formants of vowels | Peterson, Barney, JASA 24, 1952 | `library/lib/fx_tone.lib` |

<!-- dependency table: generated from Cargo.lock, do not edit below -->

## Rust dependencies (Cargo.lock)

| crate | version | licence | source |
|---|---|---|---|
| `allocator-api2` | 0.2.22 | MIT OR Apache-2.0 | https://github.com/zakarumych/allocator-api2 |
| `anyhow` | 1.0.105 | MIT OR Apache-2.0 | https://github.com/dtolnay/anyhow |
| `arbitrary` | 1.5.0 | MIT OR Apache-2.0 | https://github.com/rust-fuzz/arbitrary/ |
| `arraydeque` | 0.5.1 | MIT OR Apache-2.0 | https://github.com/andylokandy/arraydeque |
| `autocfg` | 1.5.1 | Apache-2.0 OR MIT | https://github.com/cuviper/autocfg |
| `bitflags` | 1.3.2 | MIT OR Apache-2.0 | https://github.com/bitflags/bitflags |
| `bitflags` | 2.13.2 | MIT OR Apache-2.0 | https://github.com/bitflags/bitflags |
| `bumpalo` | 3.20.4 | MIT OR Apache-2.0 | https://github.com/fitzgen/bumpalo |
| `cadical` | 0.1.16 | MIT | https://github.com/mmaroti/cadical-rs/ |
| `cc` | 1.15.0 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `cfg-if` | 1.0.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/cfg-if |
| `cranelift-assembler-x64` | 0.134.4 | Apache-2.0 WITH LLVM-exception |  |
| `cranelift-assembler-x64-meta` | 0.134.4 | Apache-2.0 WITH LLVM-exception |  |
| `cranelift-bforest` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-bitset` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-codegen` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-codegen-meta` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-codegen-shared` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-control` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-entity` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-frontend` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-isle` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime/tree/main/cranelift/isle |
| `cranelift-jit` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-module` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-native` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `cranelift-srcgen` | 0.134.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `crossbeam-utils` | 0.8.23 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| `egg` | 0.10.0 | MIT | https://github.com/egraphs-good/egg |
| `env_logger` | 0.9.3 | MIT OR Apache-2.0 | https://github.com/env-logger-rs/env_logger/ |
| `equivalent` | 1.0.3 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/equivalent |
| `find-msvc-tools` | 0.1.18 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `fnv` | 1.0.7 | Apache-2.0 OR MIT | https://github.com/servo/rust-fnv |
| `foldhash` | 0.1.5 | Zlib | https://github.com/orlp/foldhash |
| `foldhash` | 0.2.0 | Zlib | https://github.com/orlp/foldhash |
| `futures-core` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-task` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-util` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `getrandom` | 0.4.4 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| `gimli` | 0.33.0 | MIT OR Apache-2.0 | https://github.com/gimli-rs/gimli |
| `hashbrown` | 0.15.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| `hashbrown` | 0.16.1 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| `hashbrown` | 0.17.2 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| `hashlink` | 0.10.0 | MIT OR Apache-2.0 | https://github.com/kyren/hashlink |
| `heck` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/withoutboats/heck |
| `indexmap` | 2.14.2 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/indexmap |
| `itoa` | 1.0.19 | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa |
| `jobserver` | 0.1.36 | MIT OR Apache-2.0 | https://github.com/rust-lang/jobserver-rs |
| `js-sys` | 0.3.107 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/js-sys |
| `libc` | 0.2.191 | MIT OR Apache-2.0 | https://github.com/rust-lang/libc |
| `libm` | 0.2.16 | MIT | https://github.com/rust-lang/compiler-builtins |
| `log` | 0.4.35 | MIT OR Apache-2.0 | https://github.com/rust-lang/log |
| `mach2` | 0.4.3 | BSD-2-Clause OR MIT OR Apache-2.0 | https://github.com/JohnTitor/mach2 |
| `memchr` | 2.8.3 | Unlicense OR MIT | https://github.com/BurntSushi/memchr |
| `memmap2` | 0.9.12 | MIT OR Apache-2.0 | https://github.com/RazrFalcon/memmap2-rs |
| `num-bigint` | 0.4.8 | MIT OR Apache-2.0 | https://github.com/rust-num/num-bigint |
| `num-integer` | 0.1.47 | MIT OR Apache-2.0 | https://github.com/rust-num/num-integer |
| `num-traits` | 0.2.19 | MIT OR Apache-2.0 | https://github.com/rust-num/num-traits |
| `once_cell` | 1.21.4 | MIT OR Apache-2.0 | https://github.com/matklad/once_cell |
| `pin-project-lite` | 0.2.19 | Apache-2.0 OR MIT | https://github.com/taiki-e/pin-project-lite |
| `proc-macro2` | 1.0.107 | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro2 |
| `quanta` | 0.12.6 | MIT | https://github.com/metrics-rs/quanta |
| `quote` | 1.0.47 | MIT OR Apache-2.0 | https://github.com/dtolnay/quote |
| `r-efi` | 7.2.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| `raw-cpuid` | 11.6.0 | MIT | https://github.com/gz/rust-cpuid |
| `regalloc2` | 0.15.3 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/regalloc2 |
| `region` | 3.0.2 | MIT | https://github.com/darfink/region-rs |
| `rustc-hash` | 2.1.3 | Apache-2.0 OR MIT | https://github.com/rust-lang/rustc-hash |
| `rustversion` | 1.0.23 | MIT OR Apache-2.0 | https://github.com/dtolnay/rustversion |
| `saturating` | 0.1.0 | MIT | https://github.com/breeswish/saturating-rs |
| `serde` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_core` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_derive` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| `shlex` | 2.0.1 | MIT OR Apache-2.0 | https://github.com/comex/rust-shlex |
| `slab` | 0.4.12 | MIT | https://github.com/tokio-rs/slab |
| `smallvec` | 1.16.6 | MIT OR Apache-2.0 | https://github.com/smallvec/smallvec |
| `stable_deref_trait` | 1.2.1 | MIT OR Apache-2.0 | https://github.com/storyyeller/stable_deref_trait |
| `symbol_table` | 0.4.0 | MIT | https://github.com/mwillsey/string_interner |
| `symbolic_expressions` | 5.0.3 | MIT OR Apache-2.0 | https://github.com/productize/symbolic-expressions |
| `syn` | 2.0.119 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| `syn` | 3.0.10 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| `target-lexicon` | 0.13.6 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/target-lexicon |
| `thiserror` | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `thiserror-impl` | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `unicode-ident` | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | https://github.com/dtolnay/unicode-ident |
| `wasi` | 0.11.1+wasi-snapshot-preview1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wasi |
| `wasm-bindgen` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen |
| `wasm-bindgen-macro` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/macro |
| `wasm-bindgen-macro-support` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/main/crates/macro-support |
| `wasm-bindgen-shared` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/shared |
| `wasmtime-internal-core` | 47.0.4 | Apache-2.0 WITH LLVM-exception |  |
| `wasmtime-internal-jit-icache-coherence` | 47.0.4 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/wasmtime |
| `web-sys` | 0.3.107 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/web-sys |
| `winapi` | 0.3.9 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `winapi-i686-pc-windows-gnu` | 0.4.0 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `winapi-x86_64-pc-windows-gnu` | 0.4.0 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `windows-link` | 0.2.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-sys` | 0.52.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-sys` | 0.61.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-targets` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_aarch64_gnullvm` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_aarch64_msvc` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_i686_gnu` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_i686_gnullvm` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_i686_msvc` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_gnu` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_gnullvm` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_msvc` | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `yaml-rust2` | 0.10.4 | MIT OR Apache-2.0 | https://github.com/Ethiraric/yaml-rust2 |
| `zmij` | 1.0.23 | MIT | https://github.com/dtolnay/zmij |

## Rust dependencies (studio/bridge/Cargo.lock)

None: the workspace uses only the Rust standard library.

## Sound library: measurements

No recording and no sample data is in the repository. One network was trained on recordings: the weights in
`studio/src/lib/practice/strokes.json`, on GuitarSet.

| source | licence | use | files here |
|---|---|---|---|
| Salamander Grand Piano V3, Alexander Holm, https://archive.org/details/SalamanderGrandPianoV3; the user names the archive | Public domain: "As of 4.3.2022, this is now public domain!" (the author, https://rytmenpinne.wordpress.com/sounds-and-such/salamander-grandpiano/). The copy that was measured carries CC BY 3.0; the credit stays, as thanks | The curves of the grand piano (stiffness, level and decay over key, frequency and velocity) are regressions over partials measured in these recordings; one table holds level and decays of the single partials of 30 notes, fitted at five velocities at once, another the stiffness of 14 wound strings. The script names the file and its SHA-256 | `library/keys/piano.c`, `library/keys/piano2.c`, `library/keys/piano-partials.h`, `library/keys/piano-wound.h`, `library/keys/piano_partials.py` |
| GuitarSet, Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello (ISMIR 2018), https://zenodo.org/records/3371780 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | Scores of the guitar-to-MIDI module on real recordings; numbers and limits of the practice mode's checker, and its scores on other players; the user names the folder | `library/midi/test/recordings.py`, `studio/listen-proof` (files and checksums: `recordings.sha256`), `studio/src/lib/practice/evidence.ts` and `check.ts` (numbers only) |
| GuitarSet 1.1.0, by the same authors, https://zenodo.org/records/3371780 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ | Used for training: the network that hears strums was trained on the chord recordings (`comp`) of players 00 and 01, as they were played and changed by us (strings moved in time or cut short). None of the recordings is in the weights file or in the repository. The weights (28,191) may be used under GPL-3.0-or-later like the rest, with this credit | `studio/src/lib/practice/strokes.json`, made by `strums.py`, `strokes.ts` and `strokes.py` of `studio/listen-proof` |
| Guitar-TECHS, H. Pedroza Villalobos, T. Taheri, W. Abreu, R. Corey, I. R. Roman (ICASSP 2025), https://zenodo.org/records/14963133 | CC BY 4.0 | The same on an electric guitar (its direct input and MIDI files); the user names the folder | `library/midi/test/electric.py`, `studio/listen-proof` |

## Songs of the practice mode

The melodies are free; the arrangements in `studio/src/songs` are ours, under GPL-3.0-or-later, made from the melody
alone and from no edition of others.

| file | origin | why it is free |
|---|---|---|
| `ode-to-joy.json` | Ludwig van Beethoven, last movement of the Ninth Symphony, 1824 | The composer died in 1827 |
| `amazing-grace.json` | Tune "New Britain", Columbian Harmony, 1829; the sections are named after opening words by John Newton, 1779 | Printed in 1829, author unknown; Newton died in 1807 |
| `change-g-c-d.json`, `scale-c-major.json` | Our own exercises | |

## Rust dependencies (studio/src-tauri, studio/convert, studio/builder, studio/screen)

The native app, on every system it is built for, and the WebAssembly files of the page.

| crate | version | licence | source |
|---|---|---|---|
| `adler2` | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | https://github.com/oyvindln/adler2 |
| `aho-corasick` | 1.1.5 | Unlicense OR MIT | https://github.com/BurntSushi/aho-corasick |
| `alloc-no-stdlib` | 3.0.0 | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib |
| `alloc-stdlib` | 0.3.0 | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib |
| `anstream` | 1.0.1 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `anstyle` | 1.0.15 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `anstyle-parse` | 1.0.1 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `anstyle-query` | 1.1.6 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `anstyle-wincon` | 3.0.12 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `anyhow` | 1.0.105 | MIT OR Apache-2.0 | https://github.com/dtolnay/anyhow |
| `async-channel` | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-channel |
| `atk` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `atk-sys` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `atomic-waker` | 1.1.2 | Apache-2.0 OR MIT | https://github.com/smol-rs/atomic-waker |
| `autocfg` | 1.5.2 | Apache-2.0 OR MIT | https://github.com/cuviper/autocfg |
| `base64` | 0.21.7 | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 |
| `base64` | 0.23.1 | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 |
| `bit-set` | 0.11.1 | Apache-2.0 OR MIT | https://github.com/contain-rs/bit-vec |
| `bit-vec` | 0.10.2 | Apache-2.0 OR MIT | https://github.com/contain-rs/bit-vec |
| `bitflags` | 2.13.2 | MIT OR Apache-2.0 | https://github.com/bitflags/bitflags |
| `block-buffer` | 0.10.4 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| `block-buffer` | 0.12.3 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| `block2` | 0.6.2 | MIT | https://github.com/madsmtm/objc2 |
| `brotli` | 9.1.6 | BSD-3-Clause AND MIT | https://github.com/dropbox/rust-brotli |
| `brotli-decompressor` | 6.4.2 | BSD-3-Clause OR MIT | https://github.com/dropbox/rust-brotli-decompressor |
| `bumpalo` | 3.20.4 | MIT OR Apache-2.0 | https://github.com/fitzgen/bumpalo |
| `byteorder` | 1.5.1 | Unlicense OR MIT | https://github.com/BurntSushi/byteorder |
| `bytes` | 1.12.2 | MIT | https://github.com/tokio-rs/bytes |
| `cadical` | 0.1.16 | MIT | https://github.com/mmaroti/cadical-rs/ |
| `cairo-rs` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `cairo-sys-rs` | 0.22.9 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `camino` | 1.2.6 | MIT OR Apache-2.0 | https://github.com/camino-rs/camino |
| `cargo-platform` | 0.3.3 | MIT OR Apache-2.0 | https://github.com/rust-lang/cargo |
| `cargo_metadata` | 0.23.1 | MIT | https://github.com/oli-obk/cargo_metadata |
| `cargo_toml` | 1.0.1 | Apache-2.0 OR MIT | https://gitlab.com/lib.rs/cargo_toml |
| `cc` | 1.15.0 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `cesu8` | 1.1.0 | Apache-2.0 OR MIT | https://github.com/emk/cesu8-rs |
| `cfb` | 0.14.0 | MIT | https://github.com/mdsteele/rust-cfb |
| `cfg-expr` | 0.20.11 | MIT OR Apache-2.0 | https://github.com/EmbarkStudios/cfg-expr |
| `cfg-if` | 1.0.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/cfg-if |
| `clap` | 4.6.10 | MIT OR Apache-2.0 | https://github.com/clap-rs/clap |
| `clap_builder` | 4.6.10 | MIT OR Apache-2.0 | https://github.com/clap-rs/clap |
| `clap_derive` | 4.6.9 | MIT OR Apache-2.0 | https://github.com/clap-rs/clap |
| `clap_lex` | 1.1.2 | MIT OR Apache-2.0 | https://github.com/clap-rs/clap |
| `colorchoice` | 1.0.6 | MIT OR Apache-2.0 | https://github.com/rust-cli/anstyle |
| `combine` | 4.6.10 | MIT | https://github.com/Marwes/combine |
| `concurrent-queue` | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/concurrent-queue |
| `const-oid` | 0.10.3 | Apache-2.0 OR MIT | https://github.com/RustCrypto/formats |
| `cookie` | 0.18.4 | MIT OR Apache-2.0 | https://github.com/SergioBenitez/cookie-rs |
| `core-foundation` | 0.10.1 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| `core-foundation-sys` | 0.8.7 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| `core-graphics` | 0.25.0 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| `core-graphics-types` | 0.2.0 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| `cpufeatures` | 0.2.17 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| `cpufeatures` | 0.3.2 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| `crc32fast` | 1.5.6 | MIT OR Apache-2.0 | https://github.com/srijs/rust-crc32fast |
| `crossbeam-channel` | 0.5.17 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| `crossbeam-utils` | 0.8.23 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| `crypto-common` | 0.1.7 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| `crypto-common` | 0.2.2 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| `cssparser` | 0.38.0 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| `cssparser-macros` | 0.7.1 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| `ctor` | 1.0.15 | Apache-2.0 OR MIT | https://github.com/mmastrac/linktime |
| `darling` | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| `darling_core` | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| `darling_macro` | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| `dbus` | 0.9.12 | Apache-2.0 OR MIT | https://github.com/diwic/dbus-rs |
| `deranged` | 0.5.9 | MIT OR Apache-2.0 | https://github.com/jhpratt/deranged |
| `derive_more` | 2.1.1 | MIT | https://github.com/JelteF/derive_more |
| `derive_more-impl` | 2.1.1 | MIT | https://github.com/JelteF/derive_more |
| `digest` | 0.10.7 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| `digest` | 0.11.3 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| `dirs` | 7.0.0 | MIT OR Apache-2.0 | https://codeberg.org/dirs/dirs-rs |
| `dirs-sys` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/dirs-dev/dirs-sys-rs |
| `dispatch2` | 0.3.1 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `displaydoc` | 0.2.7 | MIT OR Apache-2.0 | https://github.com/yaahc/displaydoc |
| `dlopen2` | 0.8.2 | MIT | https://github.com/OpenByteDev/dlopen2 |
| `dlopen2_derive` | 0.4.3 | MIT | https://github.com/OpenByteDev/dlopen2 |
| `dom_query` | 0.30.1 | MIT | https://github.com/niklak/dom_query |
| `dpi` | 0.1.2 | Apache-2.0 AND MIT | https://github.com/rust-windowing/winit |
| `dtoa` | 1.0.11 | MIT OR Apache-2.0 | https://github.com/dtolnay/dtoa |
| `dtoa-short` | 0.3.5 | MPL-2.0 | https://github.com/upsuper/dtoa-short |
| `dunce` | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | https://gitlab.com/kornelski/dunce |
| `dyn-clone` | 1.0.20 | MIT OR Apache-2.0 | https://github.com/dtolnay/dyn-clone |
| `embed-resource` | 3.0.12 | MIT | https://github.com/nabijaczleweli/rust-embed-resource |
| `embed_plist` | 1.2.2 | MIT OR Apache-2.0 | https://github.com/nvzqz/embed-plist-rs |
| `equivalent` | 1.0.3 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/equivalent |
| `erased-serde` | 0.4.12 | MIT OR Apache-2.0 | https://github.com/dtolnay/erased-serde |
| `errno` | 0.3.15 | MIT OR Apache-2.0 | https://github.com/lambda-fairy/rust-errno |
| `event-listener` | 5.4.2 | Apache-2.0 OR MIT | https://github.com/smol-rs/event-listener |
| `event-listener-strategy` | 0.5.4 | Apache-2.0 OR MIT | https://github.com/smol-rs/event-listener-strategy |
| `fastrand` | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/fastrand |
| `fdeflate` | 0.3.7 | MIT OR Apache-2.0 | https://github.com/image-rs/fdeflate |
| `field-offset` | 0.3.7 | MIT OR Apache-2.0 | https://github.com/Diggsey/rust-field-offset |
| `find-msvc-tools` | 0.1.18 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `flate2` | 1.1.11 | MIT OR Apache-2.0 | https://github.com/rust-lang/flate2-rs |
| `fnv` | 1.0.7 | Apache-2.0 OR MIT | https://github.com/servo/rust-fnv |
| `foldhash` | 0.2.0 | Zlib | https://github.com/orlp/foldhash |
| `foreign-types` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/sfackler/foreign-types |
| `foreign-types-macros` | 0.2.4 | MIT OR Apache-2.0 | https://github.com/sfackler/foreign-types |
| `foreign-types-shared` | 0.3.1 | MIT OR Apache-2.0 | https://github.com/sfackler/foreign-types |
| `form_urlencoded` | 1.2.3 | MIT OR Apache-2.0 | https://github.com/servo/rust-url |
| `futures-channel` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-core` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-executor` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-io` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-macro` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-sink` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-task` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `futures-util` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `gdk` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gdk-pixbuf` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `gdk-pixbuf-sys` | 0.22.9 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `gdk-sys` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gdkwayland-sys` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gdkx11` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gdkx11-sys` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `generic-array` | 0.14.7 | MIT | https://github.com/fizyk20/generic-array |
| `getrandom` | 0.3.4 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| `getrandom` | 0.4.4 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| `gio` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `gio-sys` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `glib` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `glib-macros` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `glib-sys` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `glob` | 0.3.4 | MIT OR Apache-2.0 | https://github.com/rust-lang/glob |
| `gobject-sys` | 0.22.9 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `gtk` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gtk-sys` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `gtk3-macros` | 0.19.0 | MIT | https://github.com/gtk-rs/gtk3-rs |
| `hashbrown` | 0.17.2 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| `heck` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/withoutboats/heck |
| `html5ever` | 0.40.1 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| `http` | 1.6.0 | MIT OR Apache-2.0 | https://github.com/hyperium/http |
| `http-body` | 1.1.0 | MIT | https://github.com/hyperium/http-body |
| `http-body-util` | 0.1.5 | MIT | https://github.com/hyperium/http-body |
| `httparse` | 1.10.1 | MIT OR Apache-2.0 | https://github.com/seanmonstar/httparse |
| `hybrid-array` | 0.4.16 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hybrid-array |
| `hyper` | 1.13.1 | MIT | https://github.com/hyperium/hyper |
| `hyper-util` | 0.1.22 | MIT | https://github.com/hyperium/hyper-util |
| `ico` | 0.6.0 | MIT | https://github.com/mdsteele/rust-ico |
| `icu_collections` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_locale_core` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_normalizer` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_normalizer_data` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_properties` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_properties_data` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `icu_provider` | 2.4.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `ident_case` | 1.0.1 | MIT OR Apache-2.0 | https://github.com/TedDriggs/ident_case |
| `idna` | 1.1.0 | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ |
| `idna_adapter` | 1.2.2 | Apache-2.0 OR MIT | https://github.com/hsivonen/idna_adapter |
| `indexmap` | 2.15.0 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/indexmap |
| `infer` | 0.22.0 | MIT | https://github.com/bojand/infer |
| `io-kit-sys` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/jtakakura/io-kit-rs |
| `ipnet` | 2.12.3 | MIT OR Apache-2.0 | https://github.com/krisprice/ipnet |
| `is_terminal_polyfill` | 1.70.2 | MIT OR Apache-2.0 | https://github.com/polyfill-rs/is_terminal_polyfill |
| `itoa` | 1.0.19 | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa |
| `javascriptcore-rs` | 2.1.0 | MIT | https://github.com/tauri-apps/javascriptcore-rs |
| `javascriptcore-rs-sys` | 2.1.0 | MIT | https://github.com/tauri-apps/javascriptcore-rs |
| `jni` | 0.21.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-rs |
| `jni-sys` | 0.3.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| `jni-sys` | 0.4.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| `jni-sys-macros` | 0.4.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| `jobserver` | 0.1.36 | MIT OR Apache-2.0 | https://github.com/rust-lang/jobserver-rs |
| `js-sys` | 0.3.107 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/js-sys |
| `json-patch` | 5.0.0 | MIT OR Apache-2.0 | https://github.com/idubrov/json-patch |
| `jsonptr` | 0.8.2 | MIT OR Apache-2.0 | https://github.com/chanced/jsonptr |
| `keyboard-types` | 0.8.3 | MIT OR Apache-2.0 | https://github.com/rust-windowing/keyboard-types |
| `libappindicator` | 0.10.0 | Apache-2.0 OR MIT | https://crates.io/crates/libappindicator |
| `libappindicator-sys` | 0.10.0 | Apache-2.0 OR MIT | https://crates.io/crates/libappindicator-sys |
| `libc` | 0.2.192 | MIT OR Apache-2.0 | https://github.com/rust-lang/libc |
| `libdbus-sys` | 0.2.7 | Apache-2.0 OR MIT | https://github.com/diwic/dbus-rs |
| `libloading` | 0.9.1 | ISC | https://github.com/nagisa/rust_libloading/ |
| `libredox` | 0.1.25 | MIT | https://gitlab.redox-os.org/redox-os/libredox |
| `link-section` | 0.19.5 | Apache-2.0 OR MIT | https://github.com/mmastrac/linktime |
| `linux-raw-sys` | 0.12.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/sunfishcode/linux-raw-sys |
| `litemap` | 0.8.3 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `lock_api` | 0.4.14 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| `log` | 0.4.35 | MIT OR Apache-2.0 | https://github.com/rust-lang/log |
| `mach2` | 0.5.0 | BSD-2-Clause OR MIT OR Apache-2.0 | https://github.com/JohnTitor/mach2 |
| `markup5ever` | 0.40.0 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| `md-5` | 0.10.6 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| `memchr` | 2.8.4 | Unlicense OR MIT | https://github.com/BurntSushi/memchr |
| `memoffset` | 0.9.1 | MIT | https://github.com/Gilnaa/memoffset |
| `mime` | 0.3.18 | MIT OR Apache-2.0 | https://github.com/hyperium/mime |
| `miniz_oxide` | 0.8.9 | MIT OR Zlib OR Apache-2.0 | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| `miniz_oxide` | 0.9.1 | MIT OR Zlib OR Apache-2.0 | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| `mio` | 1.2.6 | MIT | https://github.com/tokio-rs/mio |
| `muda` | 0.22.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/muda |
| `ndk` | 0.9.0 | MIT OR Apache-2.0 | https://github.com/rust-mobile/ndk |
| `ndk-context` | 0.1.1 | MIT OR Apache-2.0 | https://github.com/rust-windowing/android-ndk-rs |
| `ndk-sys` | 0.6.0+11769913 | MIT OR Apache-2.0 | https://github.com/rust-mobile/ndk |
| `new_debug_unreachable` | 1.0.6 | MIT | https://github.com/mbrubeck/rust-debug-unreachable |
| `num-conv` | 0.2.2 | MIT OR Apache-2.0 | https://github.com/jhpratt/num-conv |
| `num_enum` | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | https://github.com/illicitonion/num_enum |
| `num_enum_derive` | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | https://github.com/illicitonion/num_enum |
| `nusb` | 0.2.10 | Apache-2.0 OR MIT | https://github.com/kevinmehall/nusb |
| `objc2` | 0.6.5 | MIT | https://github.com/madsmtm/objc2 |
| `objc2-app-kit` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-cloud-kit` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-data` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-foundation` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-graphics` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-image` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-location` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-core-text` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-encode` | 4.1.0 | MIT | https://github.com/madsmtm/objc2 |
| `objc2-exception-helper` | 0.1.1 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-foundation` | 0.3.2 | MIT | https://github.com/madsmtm/objc2 |
| `objc2-io-surface` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-quartz-core` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-ui-kit` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-user-notifications` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `objc2-web-kit` | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| `once_cell` | 1.21.4 | MIT OR Apache-2.0 | https://github.com/matklad/once_cell |
| `once_cell_polyfill` | 1.70.2 | MIT OR Apache-2.0 | https://github.com/polyfill-rs/once_cell_polyfill |
| `option-ext` | 0.2.0 | MPL-2.0 | https://github.com/soc/option-ext |
| `pango` | 0.22.9 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `pango-sys` | 0.22.11 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| `parking` | 2.2.1 | Apache-2.0 OR MIT | https://github.com/smol-rs/parking |
| `parking_lot` | 0.12.5 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| `parking_lot_core` | 0.9.12 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| `percent-encoding` | 2.3.2 | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ |
| `phf` | 0.14.0 | MIT | https://github.com/rust-phf/rust-phf |
| `phf_codegen` | 0.14.0 | MIT | https://github.com/rust-phf/rust-phf |
| `phf_generator` | 0.14.0 | MIT | https://github.com/rust-phf/rust-phf |
| `phf_macros` | 0.14.0 | MIT | https://github.com/rust-phf/rust-phf |
| `phf_shared` | 0.14.0 | MIT | https://github.com/rust-phf/rust-phf |
| `pin-project-lite` | 0.2.19 | Apache-2.0 OR MIT | https://github.com/taiki-e/pin-project-lite |
| `pkg-config` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/pkg-config-rs |
| `plist` | 1.11.0 | MIT | https://github.com/ebarnard/rust-plist/ |
| `png` | 0.18.1 | MIT OR Apache-2.0 | https://github.com/image-rs/image-png |
| `potential_utf` | 0.1.6 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `powerfmt` | 0.2.1 | MIT OR Apache-2.0 | https://github.com/jhpratt/powerfmt |
| `precomputed-hash` | 0.1.1 | MIT | https://github.com/emilio/precomputed-hash |
| `proc-macro-crate` | 3.5.0 | MIT OR Apache-2.0 | https://github.com/bkchr/proc-macro-crate |
| `proc-macro2` | 1.0.107 | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro2 |
| `quick-xml` | 0.42.0 | MIT | https://github.com/tafia/quick-xml |
| `quote` | 1.0.47 | MIT OR Apache-2.0 | https://github.com/dtolnay/quote |
| `r-efi` | 5.3.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| `r-efi` | 7.2.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| `raw-window-handle` | 0.6.2 | MIT OR Apache-2.0 OR Zlib | https://github.com/rust-windowing/raw-window-handle |
| `redox_syscall` | 0.5.18 | MIT | https://gitlab.redox-os.org/redox-os/syscall |
| `redox_users` | 0.5.3 | MIT | https://gitlab.redox-os.org/redox-os/users |
| `regex` | 1.13.2 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| `regex-automata` | 0.4.19 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| `regex-syntax` | 0.8.12 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| `reqwest` | 0.13.5 | MIT OR Apache-2.0 | https://github.com/seanmonstar/reqwest |
| `rustc-hash` | 2.1.5 | Apache-2.0 OR MIT | https://github.com/rust-lang/rustc-hash |
| `rustc_version` | 0.4.1 | MIT OR Apache-2.0 | https://github.com/djc/rustc-version-rs |
| `rustix` | 1.1.7 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/rustix |
| `rustversion` | 1.0.23 | MIT OR Apache-2.0 | https://github.com/dtolnay/rustversion |
| `same-file` | 1.0.6 | Unlicense OR MIT | https://github.com/BurntSushi/same-file |
| `schemars` | 0.8.22 | MIT | https://github.com/GREsau/schemars |
| `schemars_derive` | 0.8.22 | MIT | https://github.com/GREsau/schemars |
| `scopeguard` | 1.2.0 | MIT OR Apache-2.0 | https://github.com/bluss/scopeguard |
| `selectors` | 0.41.0 | MPL-2.0 | https://github.com/servo/stylo |
| `semver` | 1.0.28 | MIT OR Apache-2.0 | https://github.com/dtolnay/semver |
| `serde` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde-untagged` | 0.1.9 | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-untagged |
| `serde_core` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_derive` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_derive_internals` | 0.29.1 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| `serde_repr` | 0.1.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-repr |
| `serde_spanned` | 0.6.9 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `serde_spanned` | 1.1.3 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `serde_with` | 3.25.0 | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ |
| `serde_with_macros` | 3.25.0 | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ |
| `serialize-to-javascript` | 0.1.2 | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript |
| `serialize-to-javascript-impl` | 0.1.2 | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript |
| `servo_arc` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/servo/stylo |
| `sha2` | 0.10.9 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| `sha2` | 0.11.3 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| `shlex` | 2.0.1 | MIT OR Apache-2.0 | https://github.com/comex/rust-shlex |
| `simd-adler32` | 0.3.10 | MIT | https://github.com/mcountryman/simd-adler32 |
| `siphasher` | 1.0.5 | MIT OR Apache-2.0 | https://github.com/jedisct1/rust-siphash |
| `slab` | 0.4.12 | MIT | https://github.com/tokio-rs/slab |
| `smallvec` | 1.16.7 | MIT OR Apache-2.0 | https://github.com/smallvec/smallvec |
| `socket2` | 0.6.7 | MIT OR Apache-2.0 | https://github.com/rust-lang/socket2 |
| `soup3` | 0.9.0 | MIT | https://gitlab.gnome.org/World/Rust/soup3-rs |
| `soup3-sys` | 0.9.0 | MIT | https://gitlab.gnome.org/World/Rust/soup3-rs |
| `stable_deref_trait` | 1.2.1 | MIT OR Apache-2.0 | https://github.com/storyyeller/stable_deref_trait |
| `static_vcruntime` | 3.0.0 | MIT OR Apache-2.0 OR Zlib | https://github.com/ChrisDenton/static_vcruntime |
| `string_cache` | 0.11.0 | MIT OR Apache-2.0 | https://github.com/servo/string-cache |
| `string_cache_codegen` | 0.11.2 | MIT OR Apache-2.0 | https://github.com/servo/string-cache |
| `strsim` | 0.11.1 | MIT | https://github.com/rapidfuzz/strsim-rs |
| `swift-rs` | 1.0.9 | MIT OR Apache-2.0 | https://github.com/Brendonovich/swift-rs |
| `syn` | 2.0.119 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| `syn` | 3.0.10 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| `sync_wrapper` | 1.0.3 | Apache-2.0 | https://github.com/Actyx/sync_wrapper |
| `synstructure` | 0.14.0 | MIT | https://github.com/mystor/synstructure |
| `system-deps` | 7.0.8 | MIT OR Apache-2.0 | https://github.com/gdesmott/system-deps |
| `system-deps` | 9.0.1 | MIT OR Apache-2.0 | https://github.com/gdesmott/system-deps |
| `tao` | 0.38.0 | Apache-2.0 | https://github.com/tauri-apps/tao |
| `tao-macros` | 0.1.4 | MIT OR Apache-2.0 | https://github.com/tauri-apps/tao |
| `target-lexicon` | 0.13.5 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/target-lexicon |
| `tauri` | 2.13.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-build` | 2.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-codegen` | 2.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-macros` | 2.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-runtime` | 2.13.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-runtime-wry` | 2.14.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-utils` | 2.11.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-winres` | 0.3.7 | MIT | https://github.com/tauri-apps/winres |
| `tempfile` | 3.27.0 | MIT OR Apache-2.0 | https://github.com/Stebalien/tempfile |
| `tendril` | 0.5.1 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| `thiserror` | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `thiserror` | 2.0.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `thiserror-impl` | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `thiserror-impl` | 2.0.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| `time` | 0.3.55 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| `time-core` | 0.1.9 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| `time-macros` | 0.2.32 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| `tinystr` | 0.8.5 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `tokio` | 1.55.0 | MIT | https://github.com/tokio-rs/tokio |
| `tokio-util` | 0.7.20 | MIT | https://github.com/tokio-rs/tokio |
| `toml` | 0.8.23 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml` | 1.2.3+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_datetime` | 0.6.11 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_datetime` | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_edit` | 0.22.27 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_edit` | 0.25.22+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_parser` | 1.1.7+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_write` | 0.1.2 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `toml_writer` | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| `tower` | 0.5.3 | MIT | https://github.com/tower-rs/tower |
| `tower-http` | 0.6.11 | MIT | https://github.com/tower-rs/tower-http |
| `tower-layer` | 0.3.3 | MIT | https://github.com/tower-rs/tower |
| `tower-service` | 0.3.3 | MIT | https://github.com/tower-rs/tower |
| `tracing` | 0.1.45 | MIT | https://github.com/tokio-rs/tracing |
| `tracing-core` | 0.1.37 | MIT | https://github.com/tokio-rs/tracing |
| `tray-icon` | 0.27.0 | MIT OR Apache-2.0 | https://github.com/tauri-apps/tray-icon |
| `try-lock` | 0.2.5 | MIT | https://github.com/seanmonstar/try-lock |
| `typeid` | 1.0.3 | MIT OR Apache-2.0 | https://github.com/dtolnay/typeid |
| `typenum` | 1.20.1 | MIT OR Apache-2.0 | https://github.com/paholg/typenum |
| `unicode-ident` | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | https://github.com/dtolnay/unicode-ident |
| `unicode-segmentation` | 1.14.0 | MIT OR Apache-2.0 | https://github.com/unicode-rs/unicode-segmentation |
| `url` | 2.5.9 | MIT OR Apache-2.0 | https://github.com/servo/rust-url |
| `urlpattern` | 0.6.0 | MIT | https://github.com/denoland/rust-urlpattern |
| `utf8_iter` | 1.1.0 | Apache-2.0 OR MIT | https://github.com/hsivonen/utf8_iter |
| `utf8parse` | 0.2.2 | Apache-2.0 OR MIT | https://github.com/alacritty/vte |
| `utf_types` | 1.0.0 | Apache-2.0 OR MIT | https://github.com/hsivonen/utf_types |
| `uuid` | 1.29.3 | Apache-2.0 OR MIT | https://github.com/uuid-rs/uuid |
| `version-compare` | 0.2.2 | MIT | https://gitlab.com/timvisee/version-compare |
| `version_check` | 0.9.5 | MIT OR Apache-2.0 | https://github.com/SergioBenitez/version_check |
| `vswhom` | 0.1.0 | MIT | https://github.com/nabijaczleweli/vswhom.rs |
| `vswhom-sys` | 0.1.3 | MIT | https://github.com/nabijaczleweli/vswhom-sys.rs |
| `walkdir` | 2.5.1 | Unlicense OR MIT | https://github.com/BurntSushi/walkdir |
| `want` | 0.3.2 | MIT | https://github.com/seanmonstar/want |
| `wasi` | 0.11.1+wasi-snapshot-preview1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wasi |
| `wasip2` | 1.0.4+wasi-0.2.12 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wasi-rs |
| `wasm-bindgen` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen |
| `wasm-bindgen-futures` | 0.4.80 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/futures |
| `wasm-bindgen-macro` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/macro |
| `wasm-bindgen-macro-support` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/main/crates/macro-support |
| `wasm-bindgen-shared` | 0.2.130 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/shared |
| `wasm-streams` | 0.5.0 | MIT OR Apache-2.0 | https://github.com/MattiasBuelens/wasm-streams/ |
| `web-sys` | 0.3.107 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/web-sys |
| `web-time` | 1.1.0 | MIT OR Apache-2.0 | https://github.com/daxpedda/web-time |
| `web_atoms` | 0.3.0 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| `webkit2gtk` | 3.1.0 | MIT | https://github.com/tauri-apps/webkit2gtk-rs |
| `webkit2gtk-sys` | 3.1.0 | MIT | https://github.com/tauri-apps/webkit2gtk-rs |
| `webview2-com` | 0.39.1 | MIT | https://github.com/wravery/webview2-rs |
| `webview2-com-macros` | 0.8.1 | MIT | https://github.com/wravery/webview2-rs |
| `webview2-com-sys` | 0.39.1 | MIT | https://github.com/wravery/webview2-rs |
| `winapi` | 0.3.9 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `winapi-i686-pc-windows-gnu` | 0.4.0 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `winapi-util` | 0.1.11 | Unlicense OR MIT | https://github.com/BurntSushi/winapi-util |
| `winapi-x86_64-pc-windows-gnu` | 0.4.0 | MIT OR Apache-2.0 | https://github.com/retep998/winapi-rs |
| `window-vibrancy` | 0.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri-plugin-vibrancy |
| `windows` | 0.62.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-collections` | 0.3.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-core` | 0.62.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-future` | 0.3.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-implement` | 0.60.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-interface` | 0.59.3 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-link` | 0.101.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-link` | 0.2.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-numerics` | 0.3.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-result` | 0.4.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-strings` | 0.5.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-sys` | 0.101.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-sys` | 0.45.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-sys` | 0.61.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-targets` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-threading` | 0.2.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows-version` | 0.1.7 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_aarch64_gnullvm` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_aarch64_msvc` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_i686_gnu` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_i686_msvc` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_gnu` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_gnullvm` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `windows_x86_64_msvc` | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| `winnow` | 0.7.15 | MIT | https://github.com/winnow-rs/winnow |
| `winnow` | 1.0.5 | MIT | https://github.com/winnow-rs/winnow |
| `winreg` | 0.56.0 | MIT | https://github.com/gentoo90/winreg-rs |
| `wit-bindgen` | 0.57.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wit-bindgen |
| `writeable` | 0.6.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `wry` | 0.58.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/wry |
| `x11` | 2.21.0 | MIT | https://github.com/AltF02/x11-rs |
| `x11-dl` | 2.21.0 | MIT | https://github.com/AltF02/x11-rs |
| `yoke` | 0.8.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `yoke-derive` | 0.8.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zerofrom` | 0.1.8 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zerofrom-derive` | 0.1.8 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zerotrie` | 0.2.5 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zerovec` | 0.11.9 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zerovec-derive` | 0.11.7 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| `zlib-rs` | 0.6.10 | Zlib | https://github.com/trifectatechfoundation/zlib-rs |
| `zmij` | 1.0.23 | MIT | https://github.com/dtolnay/zmij |

## Rust dependencies (studio/unit/Cargo.lock)

The unit's own application (open-helixlt-firmware, GPL-3.0-or-later) for the tests of the studio. It is not shipped.

| crate | version | licence | source |
|---|---|---|---|
| `ed25519-compact` | 2.6.1 | MIT | https://github.com/jedisct1/rust-ed25519-compact |

## Rust dependencies (fuzz/Cargo.lock)

| crate | version | licence | source |
|---|---|---|---|
| `arbitrary` | 1.5.0 | MIT OR Apache-2.0 | https://github.com/rust-fuzz/arbitrary/ |
| `cc` | 1.12.0 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `cfg-if` | 1.0.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/cfg-if |
| `find-msvc-tools` | 0.1.16 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| `getrandom` | 0.4.3 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| `itoa` | 1.0.19 | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa |
| `jobserver` | 0.1.35 | MIT OR Apache-2.0 | https://github.com/rust-lang/jobserver-rs |
| `libc` | 0.2.191 | MIT OR Apache-2.0 | https://github.com/rust-lang/libc |
| `libfuzzer-sys` | 0.4.13 | (MIT OR Apache-2.0) AND NCSA | https://github.com/rust-fuzz/libfuzzer |
| `memchr` | 2.8.3 | Unlicense OR MIT | https://github.com/BurntSushi/memchr |
| `proc-macro2` | 1.0.107 | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro2 |
| `quote` | 1.0.47 | MIT OR Apache-2.0 | https://github.com/dtolnay/quote |
| `r-efi` | 6.0.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| `serde` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_core` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_derive` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| `shlex` | 2.0.1 | MIT OR Apache-2.0 | https://github.com/comex/rust-shlex |
| `syn` | 3.0.10 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| `unicode-ident` | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | https://github.com/dtolnay/unicode-ident |
| `zmij` | 1.0.23 | MIT | https://github.com/dtolnay/zmij |
