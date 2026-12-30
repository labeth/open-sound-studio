// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One-click "Try on HX Stomp" RAM-run dialog: takes the owner's stock 3.80.0 .hxf once (kept locally),
// tells before building whether the sound fits and what to change if not, shows the short safety notice
// before the first run, builds the patched firmware in the page, and starts the RAM run over WebUSB.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { messageOf } from "../lib/diagnostics.ts";
import { type StompFitAdvice, stompPrecheckAdvice } from "../lib/hxtra.ts";
import type { RamRunAskStage, RamRunStage } from "../lib/ramrun.ts";
import type { StoredStompStock } from "../lib/stompstore.ts";
import { canBuild } from "../state/build.ts";
import type { Sound } from "../state/library.ts";
import {
  confirmStompSafety,
  executeStompRamRun,
  forgetStompStock,
  getStompUsbHost,
  importStompStockFile,
  initStompStock,
  prepareStompRamRun,
  type StompPrepared,
  stompSafetyAccepted,
  stompStock,
  stompStockLoaded,
  tryingStomp,
} from "../state/stomp.ts";
import { Note } from "../ui/parts.tsx";
import { Dialog } from "./dialog.tsx";

const STAGE_LABEL: Record<RamRunStage, string> = {
  reboot: "Restarting HX Stomp in update mode…",
  dfu: "Loading RAM runner into HX Stomp…",
  loader: "Connecting to RAM runner…",
  emmc: "Checking stock 3.80.0 firmware on HX Stomp…",
  upload: "Sending patched firmware to HX Stomp RAM…",
  start: "Starting patched firmware from RAM…",
};

const ASK_LABEL: Record<RamRunAskStage, string> = {
  dfu: "Select HX Stomp (DFU update mode) in browser",
  loader: "Select HX Stomp (RAM runner) in browser",
};

const HX_CATEGORY_LABEL: Record<string, string> = {
  distortion: "Distortion",
  dynamics: "Dynamics",
  eq: "EQ",
  modulation: "Modulation",
  delay: "Delay",
  reverb: "Reverb",
  pitch: "Pitch/Synth",
  filter: "Filter",
  wah: "Wah",
  volume: "Volume/Pan",
};

export function stompCategoryLabel(cat?: string): string {
  if (!cat) return "Effect";
  return HX_CATEGORY_LABEL[cat] ?? cat[0].toUpperCase() + cat.slice(1);
}

export interface StompDialogViewProps {
  sound: Sound;
  pre: StompFitAdvice;
  hasBuilder: boolean;
  hasUsb: boolean;
  stock: StoredStompStock | null;
  loaded: boolean;
  safetyDone: boolean;
  safetyChecked: boolean;
  busyStage: string | null;
  busyFrac: number | null;
  error: string | null;
  prepared: StompPrepared | null;
  usbStage: RamRunStage | null;
  usbFrac: number | null;
  askStage: RamRunAskStage | null;
  runDone: boolean;
  fileRef?: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onPickStock: (file: File | undefined) => void;
  onForgetStock: () => void;
  onToggleSafety: (checked: boolean) => void;
  onStartRamRun: () => void;
  onClickAsk: () => void;
}

export function StompDialogView({
  sound: s,
  pre,
  hasBuilder,
  hasUsb,
  stock,
  loaded,
  safetyDone,
  safetyChecked,
  busyStage,
  busyFrac,
  error,
  prepared,
  usbStage,
  usbFrac,
  askStage,
  runDone,
  fileRef,
  onClose,
  onPickStock,
  onForgetStock,
  onToggleSafety,
  onStartRamRun,
  onClickAsk,
}: StompDialogViewProps) {
  const isRunning = usbStage !== null;
  const isBusy = busyStage !== null || isRunning;
  const canRun = Boolean(prepared?.plan) && prepared!.advice.fits && !isBusy && hasUsb && (safetyDone || safetyChecked);

  const footer = (
    <>
      <button class="btn" onClick={onClose}>
        Close
      </button>
      {askStage && (
        <button class="btn main" onClick={onClickAsk}>
          {ASK_LABEL[askStage]}
        </button>
      )}
      {!askStage && (
        <button class="btn main" disabled={!canRun} onClick={onStartRamRun}>
          {runDone ? "Run again from RAM" : "Run from RAM on HX Stomp"}
        </button>
      )}
    </>
  );

  return (
    <Dialog title={`Try ${s.info.title} on HX Stomp`} onClose={onClose} footer={footer} kind="wide">
      <p>
        Builds this sound for HX Stomp 3.80.0 right in this page and starts a temporary <strong>RAM run</strong> over
        USB. Nothing is written to your HX Stomp; turning it off and on returns to your stock firmware.
      </p>

      {!hasBuilder && (
        <Note tone="bad" title="No unit builder in this page">
          This build of Sound Studio has no compiler for the HX Stomp.
        </Note>
      )}

      {!pre.fits && (
        <Note tone="bad" title="Sound does not fit HX Stomp yet">
          <ul>
            {pre.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Note>
      )}

      {pre.fits && pre.notes.length > 0 && (
        <Note tone="warn" title="Mono conversion on HX Stomp">
          {pre.notes.join(" ")}
        </Note>
      )}

      {pre.fits && loaded && (
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".hxf"
            style={{ display: "none" }}
            aria-label="Choose stock HX Stomp 3.80.0 .hxf file"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              onPickStock(f);
            }}
          />
          {!stock ? (
            <Note tone="" title="Step 1: Choose your stock HX Stomp 3.80.0 firmware (.hxf)">
              <p>
                Select your own <code>HX_Stomp_v3.80.0_0x103966115.hxf</code> once. It stays on this computer and is
                never uploaded anywhere.
              </p>
              <button class="btn main" disabled={isBusy} onClick={() => fileRef?.current?.click()}>
                Choose stock .hxf file
              </button>
            </Note>
          ) : (
            <p class="hint">
              Stock firmware ready: <strong>{stock.fileName}</strong> (kept locally in this browser).{" "}
              <button class="btn quiet" disabled={isBusy} onClick={onForgetStock}>
                Change file
              </button>
            </p>
          )}
        </div>
      )}

      {pre.fits && !safetyDone && (
        <Note tone="warn" title="Read before your first HX Stomp run">
          <ul>
            <li>
              <strong>Never tested on a real HX Stomp</strong> (verified in simulation only).
            </li>
            <li>
              <strong>Unplug headphones and mute speakers first.</strong> Start with the HX Stomp VOLUME knob all the
              way down and watch level meters.
            </li>
            <li>
              <strong>RAM run only:</strong> nothing is written to the Stomp. Power-cycle to return to stock 3.80.0.
            </li>
            <li>
              Quit <strong>HX Edit</strong> and <strong>Line 6 Updater</strong> before connecting. Edit Studio blocks on
              the Stomp panel, not in HX Edit.
            </li>
          </ul>
          <label class="tick">
            <input type="checkbox" checked={safetyChecked} onChange={(e) => onToggleSafety(e.currentTarget.checked)} />I
            have muted speakers / unplugged headphones and understand this runs from RAM only
          </label>
        </Note>
      )}

      {busyStage && (
        <p class="hint" role="status">
          {busyStage}
          {busyFrac !== null ? ` (${Math.round(busyFrac * 100)}%)` : ""}
        </p>
      )}

      {prepared && !prepared.advice.fits && (
        <Note tone="bad" title="Sound does not fit HX Stomp yet">
          <ul>
            {prepared.advice.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Note>
      )}

      {prepared?.plan && prepared.stomp && !isRunning && !runDone && (
        <Note tone="" title="Ready for HX Stomp RAM run">
          <p>
            Built in {(prepared.buildMs / 1000).toFixed(1)} s ({(prepared.report.dspCost / 100).toFixed(1)}% DSP load,{" "}
            {Math.round((prepared.stomp.totalBytes ?? 0) / 1024)} KiB to RAM). Connect your HX Stomp via USB and click{" "}
            <strong>Run from RAM on HX Stomp</strong>.
          </p>
        </Note>
      )}

      {!hasUsb && pre.fits && (
        <Note tone="warn" title="WebUSB unavailable in this browser">
          WebUSB is required to start the RAM run directly from the browser. Open Sound Studio in Chromium or Chrome.
        </Note>
      )}

      {usbStage && (
        <Note tone="" title="Sending to HX Stomp RAM">
          <p role="status">
            {STAGE_LABEL[usbStage]}
            {usbFrac !== null ? ` (${Math.round(usbFrac * 100)}%)` : ""}
          </p>
        </Note>
      )}

      {runDone && prepared?.stomp && (
        <Note tone="" title="Running from HX Stomp RAM">
          <p>
            On your HX Stomp, open an empty block and choose{" "}
            <strong>
              {stompCategoryLabel(prepared.stomp.category)} &gt; Studio &gt;{" "}
              {prepared.stomp.displayName ?? s.info.title}
            </strong>
            . Turn the HX Stomp off and on whenever you want to return to stock 3.80.0.
          </p>
        </Note>
      )}

      {error && (
        <Note tone="bad" title="Could not run on HX Stomp">
          {error}
        </Note>
      )}
    </Dialog>
  );
}

export function StompDialog({ sound: s }: { sound: Sound }) {
  const pre = stompPrecheckAdvice(s.info);
  const hasBuilder = canBuild();
  const hasUsb = getStompUsbHost() !== null;
  const stock = stompStock.value;
  const loaded = stompStockLoaded.value;
  const safetyDone = stompSafetyAccepted.value;

  const [safetyChecked, setSafetyChecked] = useState(safetyDone);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [busyFrac, setBusyFrac] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<StompPrepared | null>(null);
  const [usbStage, setUsbStage] = useState<RamRunStage | null>(null);
  const [usbFrac, setUsbFrac] = useState<number | null>(null);
  const [askStage, setAskStage] = useState<RamRunAskStage | null>(null);
  const [runDone, setRunDone] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const askResolveRef = useRef<(() => void) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const close = () => {
    abortRef.current?.abort();
    tryingStomp.value = null;
  };

  useEffect(() => {
    void initStompStock();
  }, []);

  // Automatically build as soon as the sound passes precheck and stock firmware is available,
  // so subsequent runs after changing a sound take minimal clicks.
  useEffect(() => {
    if (!loaded || !stock || !pre.fits || !hasBuilder) return;
    if (prepared && prepared.soundId === s.id) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setRunDone(false);
    setBusyStage("Building for HX Stomp…");
    setBusyFrac(null);
    void prepareStompRamRun(s, stock, {
      on: (stage, done) => {
        setBusyStage(stage);
        setBusyFrac(done);
      },
      stop: ac.signal,
    })
      .then((res) => {
        if (!ac.signal.aborted) {
          setPrepared(res);
          setBusyStage(null);
          setBusyFrac(null);
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) {
          setError(messageOf(e));
          setBusyStage(null);
          setBusyFrac(null);
        }
      });
    return () => ac.abort();
  }, [loaded, stock, pre.fits, hasBuilder, s.id, s]);

  const onPickStock = async (file: File | undefined) => {
    if (!file) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setPrepared(null);
    setRunDone(false);
    setBusyStage("Checking stock HX Stomp 3.80.0 firmware…");
    setBusyFrac(null);
    try {
      await importStompStockFile(file, {
        on: (stage, done) => {
          setBusyStage(stage);
          setBusyFrac(done);
        },
        stop: ac.signal,
      });
      setBusyStage(null);
      setBusyFrac(null);
    } catch (e) {
      if (!ac.signal.aborted) {
        setError(messageOf(e));
        setBusyStage(null);
        setBusyFrac(null);
      }
    }
  };

  const onStartRamRun = async () => {
    if (!prepared?.plan) return;
    if (!safetyDone) {
      if (!safetyChecked) return;
      confirmStompSafety();
    }
    setError(null);
    setRunDone(false);
    setUsbStage("reboot");
    setUsbFrac(null);
    try {
      await executeStompRamRun(prepared.plan, {
        ask: (stage) =>
          new Promise<void>((resolve) => {
            askResolveRef.current = resolve;
            setAskStage(stage);
          }),
        unask: () => {
          askResolveRef.current = null;
          setAskStage(null);
        },
        stage: (st) => {
          setUsbStage(st);
          setUsbFrac(null);
        },
        progress: (f) => setUsbFrac(f),
        log: () => {},
      });
      setUsbStage(null);
      setAskStage(null);
      setRunDone(true);
    } catch (e) {
      setUsbStage(null);
      setAskStage(null);
      setError(messageOf(e));
    }
  };

  const onClickAsk = () => {
    const r = askResolveRef.current;
    askResolveRef.current = null;
    setAskStage(null);
    r?.();
  };

  return (
    <StompDialogView
      sound={s}
      pre={pre}
      hasBuilder={hasBuilder}
      hasUsb={hasUsb}
      stock={stock}
      loaded={loaded}
      safetyDone={safetyDone}
      safetyChecked={safetyChecked}
      busyStage={busyStage}
      busyFrac={busyFrac}
      error={error}
      prepared={prepared}
      usbStage={usbStage}
      usbFrac={usbFrac}
      askStage={askStage}
      runDone={runDone}
      fileRef={fileRef}
      onClose={close}
      onPickStock={(f) => void onPickStock(f)}
      onForgetStock={() => {
        setPrepared(null);
        setRunDone(false);
        void forgetStompStock();
      }}
      onToggleSafety={setSafetyChecked}
      onStartRamRun={() => void onStartRamRun()}
      onClickAsk={onClickAsk}
    />
  );
}
