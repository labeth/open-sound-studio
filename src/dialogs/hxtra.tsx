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

export function HxtraDialogView({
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
}: HxtraDialogViewProps) {
  const footer = (
    <>
      <button class="btn" onClick={onClose}>
        Close
      </button>
      <button class="btn" disabled={!hasBuilder || !!job || !pre.ok} onClick={onBuild}>
        {built ? "Rebuild & check" : "Build & check (.ohx)"}
      </button>
      <button class="btn main" disabled={!built?.report.ok || !!job} onClick={onSave}>
        Save .ohx + report
      </button>
    </>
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
      {!hasBuilder && (
        <Note tone="bad" title="No unit builder in this page">
          This build of Sound Studio cannot compile .ohx files. Save the source and run{" "}
          <code>soundc build --block 16</code> instead.
        </Note>
      )}
      {s.info.nIn === 2 && (
        <label class="tick">
          <input
            type="checkbox"
            checked={allowStereoFold}
            onChange={(e) => onToggleStereoFold(e.currentTarget.checked)}
          />
          Allow 2-input sound (requires stereo-to-mono fold when patching in hxtra)
        </label>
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
      {job && <JobLine job={job} />}
      {built && (
        <>
          <Note
            tone={built.report.ok ? "" : "bad"}
            title={built.report.ok ? "Compatible with hxtra" : "Not compatible with hxtra"}
          >
            {built.report.ok
              ? `16-sample build passed import whitelist and budget checks (${(built.report.dspCost / 100).toFixed(2)}% DSP cost, up to ${built.report.maxNamSlots} NAM slot(s)).`
              : built.report.issues.join(" ")}
          </Note>
          <pre class="pre">{built.report.reportText}</pre>
        </>
      )}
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
