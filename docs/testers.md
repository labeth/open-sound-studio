# Volunteer Hardware Testing Guide (HX Stomp — Sound Studio)

> **STOP AND READ FIRST — RISKS IN PLAIN WORDS**
>
> - **Never tested on a real HX Stomp.** Every result so far comes from offline build checks and our
>   software simulators ([open-helix-sim](https://github.com/labeth/open-helix-sim/blob/main/docs/stomp-sim.md)
>   and [open-sharc-sim](https://github.com/labeth/open-sharc-sim)). A passing simulation does **not**
>   guarantee safe or correct behaviour on physical hardware.
> - **Sound can be very loud or unexpected.** A bug in a DSP module, host shim, SDRAM initialization,
>   or register save/restore could output full-scale digital noise, loud pops, DC offsets, or runaway
>   feedback. **Do NOT wear headphones and do NOT connect speakers, studio monitors, or a guitar
>   amplifier during initial tests.** Watch the output on an audio interface or DAW level meter with
>   monitors muted, and start with the HX Stomp's physical **VOLUME** knob all the way down.
> - **Do NOT flash this firmware to eMMC.** Only test using **RAM run** (Sound Studio's "Try on HX
>   Stomp" button, or [hxtra](https://github.com/wisemandenny/hxtra)'s `tools/hxf_ram.py run` with its
>   default `--writes ram`), which runs the build from SDRAM for one session and leaves the eMMC
>   untouched ([hxtra RAM_RUN.md](https://github.com/wisemandenny/hxtra/blob/main/RAM_RUN.md)).
> - **Hangs, freezes, or silent output are possible.** Back up your presets in HX Edit before
>   starting, as a normal precaution.
> - **Credits and independence:** Thank you to **Denny Wiseman**
>   ([github.com/wisemandenny](https://github.com/wisemandenny)), who makes and maintains
>   [hxtra](https://github.com/wisemandenny/hxtra), and **Derek Bui**
>   ([github.com/nocaseguy](https://github.com/nocaseguy)), who created `hx-stomp-nam-lite`
>   (`Copyright (C) 2026 Derek Bui`, GPL-3.0-or-later). Neither `hxtra`'s maintainers nor Derek Bui are
>   affiliated with our project, and they did not test or approve it.

---

## 1. What you need

All requirements below come from [hxtra's RAM_RUN.md](https://github.com/wisemandenny/hxtra/blob/main/RAM_RUN.md)
and [open-sound-studio](https://github.com/labeth/open-sound-studio):

- **Hardware:** An **HX Stomp** running **stock firmware 3.80.0**.
  - RAM run refuses any firmware version other than 3.80.0 (`hxtra/RAM_RUN.md`).
  - *(Note: `hxtra`'s `tools/hxf_ram.py` also contains 3.80.0 hook addresses for **HX Stomp XL**,
    but `hxtra` notes they have not yet been run on an XL unit. Test on a standard HX Stomp first.)*
- **Your own stock `.hxf` file:** `HX_Stomp_v3.80.0_0x103966115.hxf` (never redistributed here;
  obtained via the maker's official updater).
- **Computer and USB cable:**
  - **Browser path (easiest):** Chromium or Chrome (with WebUSB) running
    [open-sound-studio](https://github.com/labeth/open-sound-studio) (click **Try on HX Stomp** on
    any compatible sound in the Create or Library page).
  - **Command-line path:** Python 3, `pyusb` (with `libusb`), and `dfu-util` (`hxtra/RAM_RUN.md`),
    plus a 16-sample `.ohx` built with
    [open-sharc-sounds](https://github.com/labeth/open-sharc-sounds) (`soundc build --block 16`) or
    exported from Sound Studio's **Export for hxtra** dialog.
  - On Linux: udev permissions for USB devices `0e41:4246` (HX Stomp), `1fc9:000c` (LPC4350 ROM DFU),
    and `1209:0001` (`hxtra` RAM loader) (`hxtra/RAM_RUN.md`).
  - **Close HX Edit and Line 6 Updater** before connecting, because they hold the USB connection
    (`hxtra/RAM_RUN.md`).
- **Safe audio monitoring (no ears or speakers in the path):**
  - Connect the HX Stomp's Main Out (or USB 1/2) to an audio interface / DAW meter with **speakers
    muted and headphones unplugged**.
  - Use a controlled, quiet input signal (for example, a guitar with its volume knob down, or a
    low-level recorded test signal) so you can compare bypassed vs. active levels visually on meters
    before ever listening.

---

## 2. Important rules while testing

- **Use RAM run only (`--writes ram`, the default; Sound Studio offers RAM run only).** Never pass
  `--writes pass` and never install the `.hxf` onto eMMC during volunteer testing. Per
  [hxtra/RAM_RUN.md](https://github.com/wisemandenny/hxtra/blob/main/RAM_RUN.md), any preset or
  setting changes you make during a RAM run stay in SDRAM and vanish when you power off.
- **Edit Studio blocks on the HX Stomp front panel, NOT in HX Edit.**
  - Per [hxtra's HX_EDIT_DROPS_NAM.md](https://github.com/wisemandenny/hxtra/blob/main/docs/research/HX_EDIT_DROPS_NAM.md)
    (verified on unit with NAM by `hxtra`), HX Edit uses its own hardcoded model list and does not
    recognize custom preset IDs (Studio uses free preset ID `380` by default). Dragging or rewriting
    a preset in HX Edit can strip unknown custom blocks from the preset.
- **Known `hxtra` RAM-run quirks (`hxtra/RAM_RUN.md`):**
  - Knobs can react more slowly during a RAM run than on installed firmware (on every model, not just
    Studio).
  - On some RAM runs, a custom/IR block has stayed silent on one boot and worked on the next run of
    the same image; if a block is silent on first try, power-cycle and run once more before assuming
    a code bug.
  - With the CLI path, `dfu-util` may print an I/O error at the very end of loading
    `firmware-ramboot.dfu`; per `hxtra/RAM_RUN.md`, this is normal because the RAM loader has started
    and exited DFU mode.

---

## 3. Step-by-step test plan (quietest and simplest first)

Before Step 1, back up your presets in HX Edit, then **quit HX Edit and Line 6 Updater completely**.
Keep headphones unplugged and speakers muted throughout Steps 1–4 until meters confirm clean,
bounded output levels.

### Starting a RAM run

- **From Sound Studio in Chromium/Chrome:** Open the sound, click **Try on HX Stomp**, choose your
  stock `HX_Stomp_v3.80.0_0x103966115.hxf` once (stored locally in IndexedDB, never uploaded),
  confirm the safety checkbox, and click **Run from RAM on HX Stomp**.
- **Or from the command line (`hxtra/RAM_RUN.md`):**
  ```bash
  python3 tools/hxf_ram.py dfu          # restarts HX Stomp in update mode (or hold PAGE▶ at power-up)
  dfu-util -d 1fc9:000c -a 0 -D tools/ramboot/firmware-ramboot.dfu
  python3 tools/hxf_ram.py run path/to/patched_studio.hxf \
      --stock path/to/HX_Stomp_v3.80.0_0x103966115.hxf
  ```
  The runner verifies the CRC of the stock eMMC sectors it leaves to the card before booting. Wait
  for the HX Stomp to finish booting to its normal Home screen (`01A ...`).

### Step 1 — Plain Gain (`gain`, `--block 16`, 1 knob, 0 SDRAM, 0 imports)

- **Why start here:** Minimal DSP code (102–323 instructions, 0 external DDR2 SDRAM, 0 runtime math
  imports), default `Gain = 0.50` (−6 dB attenuation).
- **What our simulator tests showed (`open-helix-sim` `docs/stomp-sim.md`):**
  - 0.91%–1.01% steady-state load (2.07%–2.11% declared DSP cost) of the 150,000-cycle 16-sample
    block budget in `open-sharc-sim`; `sharc-loopcheck --strict-dag` clean.
  - Output guard clamps to `±1.0f` and silences NaN/Inf.
  - In Stage (c) full HX Stomp RAM-run simulation, `Studio Gain` booted with `eMMC writes = 0`,
    appeared under `Volume/Pan > Studio > Studio Gain`, toggled bypass cleanly, and doubled its
    output level when turning `Knob 1` (`Gain`) from `0.5` to `1.0`. Because `Studio Gain` is a mono
    block (`n_in = 1`), the stock signal chain sums `(L + R) / 2` before the block and outputs
    dual-mono (so a mono Guitar In L signal measures −12 dB relative to stereo bypass at
    `Gain = 0.50`, and −6 dB at `Gain = 1.0`).
- **Checks on the unit (speakers OFF, watching meters):**
  1. Confirm the unit boots cleanly to the Home screen and passes normal bypassed audio on an empty
     preset (`New Preset`).
  2. Press `VIEW` to enter Edit view, select an empty slot, press the **Lower Knob** to open the
     model browser, and navigate to **`Volume/Pan > Studio > Studio Gain`** (exact display name from
     the sound).
  3. Confirm the block loads without freezing or rebooting and displays its `Gain` knob (default
     `0.50`).
  4. Feed a quiet test signal on Main In L and watch the meter: compare active vs. bypassed (press
     Upper Knob to toggle bypass). Because the mono block sums `(L + R) / 2` before applying
     `Gain = 0.50`, a mono-L input should appear equally on L and R at roughly **12 dB quieter** than
     bypassed L (or **6 dB quieter** if both L and R inputs are driven equally).
  5. Turn `Gain` down to `0.0`: meter should drop to silence/noise floor. Slowly turn `Gain` up
     toward `1.0` and verify smooth level changes with no clicks, bursts, or runaway peaks.

### Step 2 — Multi-knob stateless/math effect (e.g. `gain_pan` or `cleanboost`, 0 SDRAM)

- **Why next:** Exercises multi-knob parameter mapping (`PARM` + `UIJS`, up to 8 knobs across
  Page 1 and Page 2) and linked `libm` / Faust math functions without touching external DDR2 SDRAM.
- **What our simulator tests showed:**
  - `gain_pan`, `cleanboost`, and `valvedrive` (`--block 16`) passed `sharc-loopcheck --strict-dag`
    and `open-sharc-sim` (`1.41%`–`7.15%` steady-state load of the 150,000-cycle budget).
  - In Stage (c) simulation, `Gain and Pan` (2→2 stereo-folded, 5 knobs, Page 2 `Mute`) and
    `Clean Boost` (4 knobs, Page 2 `Headroom` `'9 V'`/`'18 V'`, `_expf` + `RSQRTS`) both booted with
    `eMMC writes = 0`, displayed all Page 1 and Page 2 controls, and tracked level and bypass
    cleanly.
- **Checks on the unit (speakers OFF, watching meters):**
  1. Power-cycle to clear Step 1, then RAM-run the Step 2 sound.
  2. Load the block from `<Category> > Studio` on the front panel.
  3. Confirm every knob label, range, and default displays properly on screen (use `PAGE◀` / `PAGE▶`
     for knobs 4–8).
  4. Watch meters while sweeping each knob and toggling bypass; confirm bounded levels and no
     clicks or dropouts.

### Step 3 — Delay using external DDR2 SDRAM (`mono_delay` or `bucket_delay`, 32k–65k SDRAM words)

- **Why next:** First test of Heap 4 external DDR2 SDRAM allocation and bounded incremental SDRAM
  zeroing (`32,768` words/block).
- **What our simulator tests showed:**
  - Bounded incremental SDRAM zeroing keeps peak init load at `24%`–`29%` of the 150,000-cycle
    budget per block (tested up to 262,144 words in `open-sharc-sim` and 131,072 words across 4
    silent blocks in Stage c full-board simulation).
  - In Stage (c) simulation, `Studio Mono Delay` (32,768 DDR2 words) and `Studio Long Delay`
    (131,072 DDR2 words) produced a `0.000000` silent floor on load, clean 20 ms feedback repeats,
    independent dual-instance delay times, and a `0.000000` silent floor after switching presets and
    reloading the block.
- **Checks on the unit (speakers OFF, watching meters):**
  1. Power-cycle, RAM-run the Step 3 delay sound, and load it (`Delay > Studio > ...`) into an empty
     preset.
  2. **Watch the meter immediately when the block loads:** confirm there is **no burst of static or
     loud noise** from uninitialized DDR2 memory.
  3. Send short plucks/clicks and confirm clean delayed repeats appear at the expected time, and
     that `Time`, `Feedback`, `Tone`, and `Mix` behave smoothly.
  4. Optionally add a **second instance** of the same Studio delay in the next slot with a different
     `Time`, and verify both instances keep independent delay times and bypass states.
  5. Switch away to another preset and back (and remove/re-add the block) to verify clean SDRAM
     re-initialization on repeated instantiation.

### Step 4 — Coexistence with stock HX Stomp blocks

- **Why last:** Tests whether the host shim's full register and `MODE1` save/restore leaves
  neighbouring stock DSP blocks completely undisturbed in real time.
- **What our simulator tests showed:** Full register / `MODE1` / `L0..L15` / `M0..M15` restoration
  passed bit-exact in dual SHARC simulators, and stock distortion + `Studio Mono Delay` coexisted
  cleanly in Stage (c) simulation. However, coexistence with stock models has **not** been tested on
  physical hardware.
- **Checks on the unit:**
  1. Place a stock Distortion, Amp+Cab, and Delay/Reverb before and after the Studio block in the
     same preset.
  2. Watch meters (and, once meters look clean and bounded, listen at low volume) for any tonal
     corruption, zipper noise, dropouts, or DSP overload.

---

## 4. How to get back to normal

Per [hxtra/RAM_RUN.md](https://github.com/wisemandenny/hxtra/blob/main/RAM_RUN.md):

1. **Power-cycle the HX Stomp** (turn power off, wait a few seconds, turn power back on).
2. Because a RAM run writes nothing to the eMMC, the unit immediately boots back into your installed
   stock 3.80.0 firmware with all of your original presets intact.
3. If the unit ever hangs during boot, freezes in a menu, or stays stuck in DFU update mode
   (`1fc9:000c`), unplugging power and plugging it back in recovers it cleanly (`hxtra/RAM_RUN.md`).

---

## 5. What to report

Please open an issue on [open-sound-studio](https://github.com/labeth/open-sound-studio/issues) with
the following details for every test (both passes and failures):

1. **Hardware & stock version:** HX Stomp (or HX Stomp XL) and exact installed stock firmware version
   (should be `3.80.0`).
2. **Host environment:** OS, browser (if using "Try on HX Stomp") or Python/`pyusb`/`dfu-util`
   versions (if using CLI), and which sound you tested.
3. **Observations per step:**
   - Did the unit boot to the Home screen? How long did boot take?
   - Did the Studio model appear in `<Category> > Studio` with the expected display name and knob
     names/ranges?
   - Meter readings (dBFS) for bypassed vs. active, knob sweep behaviour, bypass toggle behaviour,
     and whether any clicks, pops, DC offset, silence, or runaway levels occurred.
   - For Step 3 (delay): any startup noise on load? Were repeats at the right delay time? Did
     switching presets and reloading the block stay clean?
   - For Step 4 (coexistence): which stock blocks were in the chain, and did any stock block sound
     different or glitch?
4. **If anything failed:** Exact step and symptom (hang on splash, reboot, silence, distortion,
   dropped preset), whether repeating the RAM run gave the same result, and confirmation that a
   power cycle restored stock 3.80.0 cleanly.
