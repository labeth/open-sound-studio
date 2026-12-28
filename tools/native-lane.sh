#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
# The native app on Linux, from its tests to its first sound, the same in CI and on a developer's computer:
#   1. the tests of its Rust part
#   2. the app around the page in studio/dist, without installers
#   3. the app names no folder of this computer
#   4. a new sound is written, built, put on the trial unit and played (native-check.mjs), without
#      a sound from this computer
# Needs what https://tauri.app/start/prerequisites/ names, and webkit2gtk-driver, xvfb, dbus and pulseaudio.
# The page must be there with its library, Faust and the unit's builder (npm run build).
#
#   studio/tools/native-lane.sh [PICTURE.png]
set -euo pipefail
cd "$(dirname "$0")/.."

for f in index.html library/index.json faust unit/builder.wasm screen; do
    [ -e "dist/$f" ] || { echo "native lane: dist/$f is missing; make the page first (npm run build)" >&2; exit 1; }
done
for t in WebKitWebDriver xvfb-run dbus-run-session pulseaudio parec; do
    command -v "$t" > /dev/null || { echo "native lane: $t is not installed" >&2; exit 1; }
done
picture=()
[ $# -gt 0 ] && picture=("$(realpath -m "$1")")
target=${CARGO_TARGET_DIR:-src-tauri/target}

(cd src-tauri && cargo test)
node tools/notices.mjs app
node tools/nopaths.mjs run node node_modules/@tauri-apps/cli/tauri.js \
    build --no-bundle --config '{"build":{"beforeBuildCommand":null}}'
node tools/nopaths.mjs check "$target/release/sound-studio"
# A session bus of its own: the app must not find the sound server or the desktop of whoever runs this.
env -u DBUS_SESSION_BUS_ADDRESS -u PIPEWIRE_REMOTE dbus-run-session -- \
    xvfb-run -a node tools/native-check.mjs "$target/release/sound-studio" "${picture[@]}"
echo "native lane: all well"
