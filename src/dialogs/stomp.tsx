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

function PrecheckNotes({ pre, hasBuilder }: { pre: StompFitAdvice; hasBuilder: boolean }) {
  return (
    <>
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
    </>
  );
}

function StockPickerSection(props: {
  stock: StoredStompStock | null;
  isBusy: boolean;
  fileRef?: RefObject<HTMLInputElement | null>;
  onPickStock: (file: File | undefined) => void;
  onForgetStock: () => void;
}) {
  const { stock, isBusy, fileRef, onPickStock, onForgetStock } = props;
  return (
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
            Select your own <code>HX_Stomp_v3.80.0_0x103966115.hxf</code> once. It stays on this computer and is never
            uploaded anywhere.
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
  );
}

function SafetyNotice({ checked, onToggle }: { checked: boolean; onToggle: (checked: boolean) => void }) {
  return (
    <Note tone="warn" title="Read before your first HX Stomp run">
      <ul>
        <li>
          <strong>Never tested on a real HX Stomp</strong> (verified in simulation only).
        </li>
        <li>
          <strong>Unplug headphones and mute speakers first.</strong> Start with the HX Stomp VOLUME knob all the way
          down and watch level meters.
        </li>
        <li>
          <strong>RAM run only:</strong> nothing is written to the Stomp. Power-cycle to return to stock 3.80.0.
        </li>
        <li>
          Quit <strong>HX Edit</strong> and <strong>Line 6 Updater</strong> before connecting. Edit Studio blocks on the
          Stomp panel, not in HX Edit.
        </li>
      </ul>
      <label class="tick">
        <input type="checkbox" checked={checked} onChange={(e) => onToggle(e.currentTarget.checked)} />I have muted
        speakers / unplugged headphones and understand this runs from RAM only
      </label>
    </Note>
  );
}

function ReadyForRunNote({ prepared }: { prepared: StompPrepared }) {
  const bytes = Math.round((prepared.stomp?.totalBytes ?? 0) / 1024);
  return (
    <Note tone="" title="Ready for HX Stomp RAM run">
      <p>
        Built in {(prepared.buildMs / 1000).toFixed(1)} s ({(prepared.report.dspCost / 100).toFixed(1)}% DSP load,{" "}
        {bytes} KiB to RAM). Connect your HX Stomp via USB and click <strong>Run from RAM on HX Stomp</strong>.
      </p>
    </Note>
  );
}

function BusyStatusHint({ stage, frac }: { stage: string | null; frac: number | null }) {
  if (!stage) return null;
  const pct = frac !== null ? ` (${Math.round(frac * 100)}%)` : "";
  return (
    <p class="hint" role="status">
      {stage}
      {pct}
    </p>
  );
}

function PostBuildChangesNote({ prepared }: { prepared: StompPrepared | null }) {
  if (!prepared || prepared.advice.fits) return null;
  return (
    <Note tone="bad" title="Sound does not fit HX Stomp yet">
      <ul>
        {prepared.advice.changes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </Note>
  );
}

function BuildStatusNotes(props: StompDialogViewProps) {
  const { busyStage, busyFrac, prepared, usbStage, runDone } = props;
  const idle = !usbStage && !runDone;
  const showReady = idle && Boolean(prepared?.plan && prepared.stomp);
  return (
    <>
      <BusyStatusHint stage={busyStage} frac={busyFrac} />
      <PostBuildChangesNote prepared={prepared} />
      {showReady && prepared && <ReadyForRunNote prepared={prepared} />}
    </>
  );
}

function SendingNote({ usbStage, usbFrac }: { usbStage: RamRunStage | null; usbFrac: number | null }) {
  if (!usbStage) return null;
  const pct = usbFrac !== null ? ` (${Math.round(usbFrac * 100)}%)` : "";
  return (
    <Note tone="" title="Sending to HX Stomp RAM">
      <p role="status">
        {STAGE_LABEL[usbStage]}
        {pct}
      </p>
    </Note>
  );
}

function RunningNote({ sound, prepared }: { sound: Sound; prepared: StompPrepared }) {
  const title = prepared.stomp?.displayName ?? sound.info.title;
  return (
    <Note tone="" title="Running from HX Stomp RAM">
      <p>
        On your HX Stomp, open an empty block and choose{" "}
        <strong>
          {stompCategoryLabel(prepared.stomp?.category)} &gt; Studio &gt; {title}
        </strong>
        . Turn the HX Stomp off and on whenever you want to return to stock 3.80.0.
      </p>
    </Note>
  );
}

function UsbRunNotes(props: StompDialogViewProps) {
  const { sound, pre, hasUsb, prepared, usbStage, usbFrac, runDone, error } = props;
  return (
    <>
      {!hasUsb && pre.fits && (
        <Note tone="warn" title="WebUSB unavailable in this browser">
          WebUSB is required to start the RAM run directly from the browser. Open Sound Studio in Chromium or Chrome.
        </Note>
      )}
      <SendingNote usbStage={usbStage} usbFrac={usbFrac} />
      {runDone && prepared?.stomp && <RunningNote sound={sound} prepared={prepared} />}
      {error && (
        <Note tone="bad" title="Could not run on HX Stomp">
          {error}
        </Note>
      )}
    </>
  );
}

function HxtraCredits() {
  return (
    <p class="hint">
      Thank you to{" "}
      <a href="https://github.com/wisemandenny" target="_blank" rel="noreferrer">
        Denny Wiseman
      </a>{" "}
      (who makes and maintains{" "}
      <a href="https://github.com/wisemandenny/hxtra" target="_blank" rel="noreferrer">
        hxtra
      </a>
      ) and{" "}
      <a href="https://github.com/nocaseguy" target="_blank" rel="noreferrer">
        Derek Bui
      </a>{" "}
      (author of <code>hx-stomp-nam-lite</code>, on which hxtra is built). This RAM-run path builds on their work
      (Copyright (C) 2026 Derek Bui, GPL-3.0-or-later). Neither hxtra&apos;s people nor Derek Bui have any affiliation
      with this project, and they did not test or approve it.
    </p>
  );
}

function canStartStompRun(props: StompDialogViewProps, isBusy: boolean): boolean {
  if (isBusy || !props.hasUsb) return false;
  const ready = Boolean(props.prepared?.plan && props.prepared.advice.fits);
  return ready && (props.safetyDone || props.safetyChecked);
}

function DialogFooter(props: {
  askStage: RamRunAskStage | null;
  canRun: boolean;
  runDone: boolean;
  onClose: () => void;
  onClickAsk: () => void;
  onStartRamRun: () => void;
}) {
  return (
    <>
      <button class="btn" onClick={props.onClose}>
        Close
      </button>
      {props.askStage ? (
        <button class="btn main" onClick={props.onClickAsk}>
          {ASK_LABEL[props.askStage]}
        </button>
      ) : (
        <button class="btn main" disabled={!props.canRun} onClick={props.onStartRamRun}>
          {props.runDone ? "Run again from RAM" : "Run from RAM on HX Stomp"}
        </button>
      )}
    </>
  );
}

export function StompDialogView(props: StompDialogViewProps) {
  const isBusy = props.busyStage !== null || props.usbStage !== null;
  const footer = (
    <DialogFooter
      askStage={props.askStage}
      canRun={canStartStompRun(props, isBusy)}
      runDone={props.runDone}
      onClose={props.onClose}
      onClickAsk={props.onClickAsk}
      onStartRamRun={props.onStartRamRun}
    />
  );

  return (
    <Dialog title={`Try ${props.sound.info.title} on HX Stomp`} onClose={props.onClose} footer={footer} kind="wide">
      <p>
        Builds this sound for HX Stomp 3.80.0 right in this page and starts a temporary <strong>RAM run</strong> over
        USB. Nothing is written to your HX Stomp; turning it off and on returns to your stock firmware.
      </p>
      <PrecheckNotes pre={props.pre} hasBuilder={props.hasBuilder} />
      {props.pre.fits && props.loaded && (
        <StockPickerSection
          stock={props.stock}
          isBusy={isBusy}
          fileRef={props.fileRef}
          onPickStock={props.onPickStock}
          onForgetStock={props.onForgetStock}
        />
      )}
      {props.pre.fits && !props.safetyDone && (
        <SafetyNotice checked={props.safetyChecked} onToggle={props.onToggleSafety} />
      )}
      <BuildStatusNotes {...props} />
      <UsbRunNotes {...props} />
      <HxtraCredits />
    </Dialog>
  );
}

interface BuildStateSetters {
  setError: (v: string | null) => void;
  setRunDone: (v: boolean) => void;
  setPrepared: (v: StompPrepared | null) => void;
  setBusy: (stage: string | null, frac: number | null) => void;
}

function startAutoBuild(
  ctx: { sound: Sound; stock: StoredStompStock; abortRef: RefObject<AbortController | null> },
  set: BuildStateSetters,
): () => void {
  const ac = new AbortController();
  ctx.abortRef.current = ac;
  set.setError(null);
  set.setRunDone(false);
  set.setBusy("Building for HX Stomp…", null);
  void prepareStompRamRun(ctx.sound, ctx.stock, { on: set.setBusy, stop: ac.signal })
    .then((res) => {
      if (!ac.signal.aborted) {
        set.setPrepared(res);
        set.setBusy(null, null);
      }
    })
    .catch((e) => {
      if (!ac.signal.aborted) {
        set.setError(messageOf(e));
        set.setBusy(null, null);
      }
    });
  return () => ac.abort();
}

async function importPickedStock(
  file: File,
  abortRef: RefObject<AbortController | null>,
  set: BuildStateSetters,
): Promise<void> {
  const ac = new AbortController();
  abortRef.current = ac;
  set.setError(null);
  set.setPrepared(null);
  set.setRunDone(false);
  set.setBusy("Checking stock HX Stomp 3.80.0 firmware…", null);
  try {
    await importStompStockFile(file, { on: set.setBusy, stop: ac.signal });
    set.setBusy(null, null);
  } catch (e) {
    if (!ac.signal.aborted) {
      set.setError(messageOf(e));
      set.setBusy(null, null);
    }
  }
}

interface UsbRunSetters {
  askResolveRef: RefObject<(() => void) | null>;
  setUsbStage: (s: RamRunStage | null) => void;
  setUsbFrac: (f: number | null) => void;
  setAskStage: (s: RamRunAskStage | null) => void;
  setRunDone: (v: boolean) => void;
  setError: (v: string | null) => void;
}

async function runPreparedOnUsb(prepared: StompPrepared, set: UsbRunSetters): Promise<void> {
  if (!prepared.plan) return;
  set.setError(null);
  set.setRunDone(false);
  set.setUsbStage("reboot");
  set.setUsbFrac(null);
  try {
    await executeStompRamRun(prepared.plan, {
      ask: (stage) =>
        new Promise<void>((resolve) => {
          set.askResolveRef.current = resolve;
          set.setAskStage(stage);
        }),
      unask: () => {
        set.askResolveRef.current = null;
        set.setAskStage(null);
      },
      stage: (st) => {
        set.setUsbStage(st);
        set.setUsbFrac(null);
      },
      progress: (f) => set.setUsbFrac(f),
      log: () => {},
    });
    set.setUsbStage(null);
    set.setAskStage(null);
    set.setRunDone(true);
  } catch (e) {
    set.setUsbStage(null);
    set.setAskStage(null);
    set.setError(messageOf(e));
  }
}

function useStompDialogState(s: Sound) {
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
  const setBusy = (stage: string | null, frac: number | null) => {
    setBusyStage(stage);
    setBusyFrac(frac);
  };
  const buildSet: BuildStateSetters = { setError, setRunDone, setPrepared, setBusy };
  const usbSet: UsbRunSetters = { askResolveRef, setUsbStage, setUsbFrac, setAskStage, setRunDone, setError };

  return {
    sound: s,
    safetyDone,
    safetyChecked,
    setSafetyChecked,
    busyStage,
    busyFrac,
    error,
    prepared,
    setPrepared,
    usbStage,
    usbFrac,
    askStage,
    setAskStage,
    runDone,
    setRunDone,
    abortRef,
    askResolveRef,
    fileRef,
    buildSet,
    usbSet,
  };
}

function makeStompActions(st: ReturnType<typeof useStompDialogState>) {
  return {
    onClose: () => {
      st.abortRef.current?.abort();
      tryingStomp.value = null;
    },
    onPickStock: (f: File | undefined) => {
      if (f) void importPickedStock(f, st.abortRef, st.buildSet);
    },
    onForgetStock: () => {
      st.setPrepared(null);
      st.setRunDone(false);
      void forgetStompStock();
    },
    onToggleSafety: st.setSafetyChecked,
    onStartRamRun: () => {
      if (!st.prepared?.plan) return;
      if (!st.safetyDone && !st.safetyChecked) return;
      if (!st.safetyDone) confirmStompSafety();
      void runPreparedOnUsb(st.prepared, st.usbSet);
    },
    onClickAsk: () => {
      const r = st.askResolveRef.current;
      st.askResolveRef.current = null;
      st.setAskStage(null);
      r?.();
    },
  };
}

export function StompDialog({ sound: s }: { sound: Sound }) {
  const pre = stompPrecheckAdvice(s.info);
  const hasBuilder = canBuild();
  const hasUsb = getStompUsbHost() !== null;
  const stock = stompStock.value;
  const loaded = stompStockLoaded.value;
  const st = useStompDialogState(s);

  useEffect(() => {
    void initStompStock();
  }, []);

  const readyInputs = loaded && pre.fits && hasBuilder;
  useEffect(() => {
    if (!readyInputs || !stock || st.prepared?.soundId === s.id) return;
    return startAutoBuild({ sound: s, stock, abortRef: st.abortRef }, st.buildSet);
  }, [readyInputs, stock, s.id, s]);

  return (
    <StompDialogView
      sound={s}
      pre={pre}
      hasBuilder={hasBuilder}
      hasUsb={hasUsb}
      stock={stock}
      loaded={loaded}
      safetyDone={st.safetyDone}
      safetyChecked={st.safetyChecked}
      busyStage={st.busyStage}
      busyFrac={st.busyFrac}
      error={st.error}
      prepared={st.prepared}
      usbStage={st.usbStage}
      usbFrac={st.usbFrac}
      askStage={st.askStage}
      runDone={st.runDone}
      fileRef={st.fileRef}
      {...makeStompActions(st)}
    />
  );
}
