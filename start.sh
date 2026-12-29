#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
# Starts Sound Studio from a clean checkout: builds what is missing, then serves the page at
# http://127.0.0.1:4173 (loopback only) until it is stopped.
#
#   ./start.sh                 the page
#   ./start.sh native     the native app (its system packages: https://tauri.app/start/prerequisites/)
#
# Needs Node 22, Rust, GCC, clang, CMake and git, and beside this repository the checkouts of
# open-sharc-sounds, open-sharc-toolchain, open-helixlt-sim, open-helixlt-firmware and, for the native app,
# open-helixlt-sdk. The Faust compiler is built once, in open-sharc-toolchain/target; FAUST_WASM names a
# finished build instead. If emcc is not on PATH, Emscripten is fetched into the same folder (network and
# about 1.5 GB): Faust for the page and the library's sounds in C need it.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
SIBLINGS=$(cd "$HERE/.." && pwd)
TOOLCHAIN=$SIBLINGS/open-sharc-toolchain
EMSDK_VERSION=4.0.23
export FAUST_WASM=${FAUST_WASM:-$TOOLCHAIN/target/faust-wasm/dist}

die() {
    echo "studio: $*" >&2
    exit 1
}
# TRLC-LINKS: REQ-SND-767
check() {
    local need=(open-sharc-sounds open-sharc-toolchain open-helixlt-sim open-helixlt-firmware) d t
    [ "$1" = native ] && need+=(open-helixlt-sdk)
    for d in "${need[@]}"; do
        [ -d "$SIBLINGS/$d" ] || die "$d is missing; clone it to $SIBLINGS/$d"
    done
    for t in node npm cargo git; do
        command -v "$t" > /dev/null || die "$t is not installed"
    done
}
# TRLC-LINKS: REQ-SND-767
emscripten() {
    local sdk=$TOOLCHAIN/target/emsdk
    command -v emcc > /dev/null && return
    if [ ! -f "$sdk/emsdk_env.sh" ]; then
        git clone --depth 1 --branch "$EMSDK_VERSION" https://github.com/emscripten-core/emsdk.git "$sdk"
    fi
    "$sdk/emsdk" install "$EMSDK_VERSION"
    "$sdk/emsdk" activate "$EMSDK_VERSION"
    # shellcheck source=/dev/null
    . "$sdk/emsdk_env.sh"
}
# TRLC-LINKS: REQ-SND-767
faust() {
    [ -f "$FAUST_WASM/faust.mjs" ] && return
    [ -x "$TOOLCHAIN/tools/faust-sir/build-wasm.sh" ] || die "this open-sharc-toolchain cannot build Faust for the page"
    # The page's Faust is delivered only if it agrees with a native one that GCC has built.
    if [ ! -x "$TOOLCHAIN/target/faust-sir/bin/faust-sir" ]; then
        CC=gcc CXX=g++ "$TOOLCHAIN/tools/faust-sir/build.sh"
    fi
    emscripten
    "$TOOLCHAIN/tools/faust-sir/build-wasm.sh"
}

mode=${1:-page}
case $mode in
    page | native) ;;
    *) die "usage: ./start.sh [native]" ;;
esac
check "$mode"
faust
emscripten # for the library's sounds in C
cd "$HERE"
rustup target add wasm32-unknown-unknown
npm ci
if [ "$mode" = native ]; then
    npm run wasm
    npm run native
else
    npm start
fi
