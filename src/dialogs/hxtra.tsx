// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Dialog to build a 16-sample .ohx module, inspect its hxtra compatibility report, and save it.
import { useState } from "preact/hooks";
import { type HxtraPrecheck, precheckHxtra } from "../lib/hxtra.ts";
import { fail } from "../state/app.ts";
import { canBuild } from "../state/build.ts";
import { buildForHxtra, exportingHxtra, type HxtraBuilt, saveHxtraExport } from "../state/hxtra.ts";
import { type Job, jobs } from "../state/jobs.ts";
import type { Sound } from "../state/library.ts";
import { JobLine, Note } from "../ui/parts.tsx";
import { Dialog } from "./dialog.tsx";

export interface HxtraDialogViewProps {
  sound: Sound;
  allowStereoFold: boolean;
  built: HxtraBuilt | null;
  job: Job | undefined;
  pre: HxtraPrecheck;
  hasBuilder: boolean;
  onClose: () => void;
  onToggleStereoFold: (checked: boolean) => void;
  onBuild: () => void;
  onSave: () => void;
}

function HxtraFooter(props: {
  canBuildNow: boolean;
  canSaveNow: boolean;
  hasBuilt: boolean;
  onClose: () => void;
  onBuild: () => void;
  onSave: () => void;
}) {
  return (
    <>
      <button class="btn" onClick={props.onClose}>
        Close
      </button>
      <button class="btn" disabled={!props.canBuildNow} onClick={props.onBuild}>
        {props.hasBuilt ? "Rebuild & check" : "Build & check (.ohx)"}
      </button>
      <button class="btn main" disabled={!props.canSaveNow} onClick={props.onSave}>
        Save .ohx + report
      </button>
    </>
  );
}

function HxtraStereoOption(props: { nIn: number; checked: boolean; onToggle: (checked: boolean) => void }) {
  if (props.nIn !== 2) return null;
  return (
    <label class="tick">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onToggle(e.currentTarget.checked)} />
      Allow 2-input sound (requires stereo-to-mono fold when patching in hxtra)
    </label>
  );
}

function HxtraPrecheckNotes({ pre, hasBuilder }: { pre: HxtraPrecheck; hasBuilder: boolean }) {
  return (
    <>
      {!hasBuilder && (
        <Note tone="bad" title="No unit builder in this page">
          This build of Sound Studio cannot compile .ohx files. Save the source and run{" "}
          <code>soundc build --block 16</code> instead.
        </Note>
      )}
      {pre.issues.map((msg) => (
        <Note key={msg} tone="bad" title="Cannot export for hxtra">
          {msg}
        </Note>
      ))}
      {pre.warnings.map((msg) => (
        <Note key={msg} tone="warn" title="Note">
          {msg}
        </Note>
      ))}
    </>
  );
}

function HxtraBuiltNote({ built }: { built: HxtraBuilt | null }) {
  if (!built) return null;
  const r = built.report;
  const summary = r.ok
    ? `16-sample build passed import whitelist and budget checks (${(r.dspCost / 100).toFixed(2)}% DSP cost, up to ${r.maxNamSlots} NAM slot(s)).`
    : r.issues.join(" ");
  return (
    <>
      <Note tone={r.ok ? "" : "bad"} title={r.ok ? "Compatible with hxtra" : "Not compatible with hxtra"}>
        {summary}
      </Note>
      <pre class="pre">{r.reportText}</pre>
    </>
  );
}

export function HxtraDialogView(props: HxtraDialogViewProps) {
  const {
    sound: s,
    allowStereoFold,
    built,
    job,
    pre,
    hasBuilder,
    onClose,
    onToggleStereoFold,
    onBuild,
    onSave,
  } = props;
  const footer = (
    <HxtraFooter
      canBuildNow={hasBuilder && !job && pre.ok}
      canSaveNow={Boolean(built?.report.ok) && !job}
      hasBuilt={Boolean(built)}
      onClose={onClose}
      onBuild={onBuild}
      onSave={onSave}
    />
  );

  return (
    <Dialog title={`Export ${s.info.title} for hxtra`} onClose={onClose} footer={footer} kind="wide">
      <p>
        Builds a 16-sample <code>.ohx</code> sound module and checks its imports, knobs, memory and cycle budget against
        hxtra&apos;s mono FX target.
      </p>
      <Note tone="warn" title="Not tested on real hardware">
        This export path has been verified in simulation only. Start at a low output level before listening on speakers
        or headphones.
      </Note>
      <HxtraStereoOption nIn={s.info.nIn} checked={allowStereoFold} onToggle={onToggleStereoFold} />
      <HxtraPrecheckNotes pre={pre} hasBuilder={hasBuilder} />
      {job && <JobLine job={job} />}
      <HxtraBuiltNote built={built} />
    </Dialog>
  );
}

export function HxtraDialog({ sound: s }: { sound: Sound }) {
  const [allowStereoFold, setAllowStereoFold] = useState(false);
  const [built, setBuilt] = useState<HxtraBuilt | null>(null);
  const job = jobs.value[s.id];
  const pre = precheckHxtra(s.info, { allowStereoFold });
  const hasBuilder = canBuild();
  const close = () => {
    exportingHxtra.value = null;
  };

  const runBuild = async () => {
    setBuilt(null);
    const res = await buildForHxtra(s, allowStereoFold);
    if (res) setBuilt(res);
  };

  const runSave = () => {
    if (!built) return;
    void saveHxtraExport(s, built).then(close).catch(fail);
  };

  return (
    <HxtraDialogView
      sound={s}
      allowStereoFold={allowStereoFold}
      built={built}
      job={job}
      pre={pre}
      hasBuilder={hasBuilder}
      onClose={close}
      onToggleStereoFold={(checked) => {
        setAllowStereoFold(checked);
        setBuilt(null);
      }}
      onBuild={() => void runBuild()}
      onSave={runSave}
    />
  );
}
