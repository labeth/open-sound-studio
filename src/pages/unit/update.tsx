// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The update page. It practises only, and says so.
import { useState } from "preact/hooks";
import { Ask } from "../../dialogs/dialog.tsx";
import { sizeText } from "../../lib/filesize.ts";
import { type Part, type Stage, updater } from "../../lib/updater.ts";
import { fail } from "../../state/app.ts";
import { pickFiles } from "../../state/files.ts";
import { choosePackage, chosen, cut, practise, running, step } from "../../state/updaterun.ts";
import { Icon } from "../../ui/icons.tsx";
import { Bar, IconButton, Note } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-750
export function Update() {
  const [asking, setAsking] = useState(false);
  const answer = (yes: boolean) => {
    setAsking(false);
    if (yes) void practise();
  };
  return (
    <div class="update">
      <Note tone="warn" title="Practice only: this page does not update a real unit">
        The open firmware has not been tested on a real unit. Until it has, updates go to a simulated unit only, and
        there is no way around that here. {updater.about} USB audio, headphones and S/PDIF are off on the unit for now:
        the wiring has not been measured on a real unit yet.
      </Note>
      <div class="upgrid">
        <section>
          <h3 class="legend">Package</h3>
          <Package />
          <CutPower />
          <RunButton onStart={() => setAsking(true)} />
          <Stages />
        </section>
        <section>
          <h3 class="legend">Parts of the unit, in writing order</h3>
          <PartList />
        </section>
      </div>
      {asking && (
        <Ask title="Start a practice run?" yes="Start" onAnswer={answer}>
          <p>
            The simulated unit is written from start to end. No USB device is opened, so your unit is not touched, even
            if it is plugged in.
          </p>
        </Ask>
      )}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-751
function CutPower() {
  return (
    <label class="tick">
      <input
        type="checkbox"
        checked={cut.value}
        disabled={running.value !== null}
        onChange={(e) => (cut.value = e.currentTarget.checked)}
      />
      Switch the power off half-way, to see the recovery
    </label>
  );
}
// TRLC-LINKS: REQ-SND-750, REQ-SND-751
function RunButton({ onStart }: { onStart: () => void }) {
  return (
    <div class="row">
      {running.value ? (
        <button class="btn" onClick={() => running.value?.abort()}>
          Stop
        </button>
      ) : (
        <button class="btn main" onClick={onStart}>
          Start a practice run
        </button>
      )}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-750
function Package() {
  const p = chosen.value;
  return (
    <div class="pkg">
      <Icon name="unit" />
      <div class="grow">
        <b class="cut">{p?.name ?? "Practice package"}</b>
        <small class="hint">{p ? sizeText(p.bytes.length) : "Made up of test data, 16 parts"}</small>
      </div>
      {updater.takesPackage && <OwnPackage />}
    </div>
  );
}
/** Only where the package is really read: a page that cannot check one takes none. */
// TRLC-LINKS: REQ-SND-750, REQ-SND-1006
function OwnPackage() {
  const busy = running.value !== null;
  return (
    <>
      <button
        class="btn"
        disabled={busy}
        onClick={() =>
          void pickFiles("")
            .then(([f]) => choosePackage(f))
            .catch(fail)
        }
      >
        Choose a file
      </button>
      {chosen.value && (
        <IconButton
          icon="close"
          label="Use the practice package"
          quiet
          disabled={busy}
          onClick={() => (chosen.value = null)}
        />
      )}
    </>
  );
}
const STAGES: [Stage, string][] = [
  ["check", "Check the package"],
  ["ask", "Ask the unit"],
  ["write", "Write the parts"],
  ["restart", "Restart"],
  ["verify", "Check the result"],
];
// TRLC-LINKS: REQ-SND-751
function Stages() {
  const now = step.value;
  const done = now?.stage === "done";
  const at = done ? STAGES.length : STAGES.findIndex(([s]) => s === now?.stage);
  const state = (i: number) => (i < at ? "done" : i === at ? "now" : "");
  return (
    <>
      <ol class="stages">
        {STAGES.map(([id, text], i) => (
          <li key={id} class={state(i)}>
            <i>{i < at ? <Icon name="check" /> : i + 1}</i>
            {text}
          </li>
        ))}
      </ol>
      <p class="upline" role="status">
        {done ? "Done. Every part of the simulated unit is valid." : now?.line}
      </p>
    </>
  );
}
// TRLC-LINKS: REQ-SND-751
function PartList() {
  const parts = step.value?.parts;
  if (!parts)
    return (
      <p class="hint">
        The parts appear here during a run. The two copies of the main program are written last and one at a time, so
        that one of them can always start the unit.
      </p>
    );
  const word: Record<Part["state"], (p: Part) => string> = {
    waiting: () => "",
    writing: (p) => `${Math.round(100 * p.done)}%`,
    done: () => "Valid",
  };
  return (
    <ul class="parts">
      {parts.map((p) => (
        <li key={p.record} class={p.state}>
          <span class="cut">{p.name}</span>
          <Bar done={p.done} />
          <span class="hint">{word[p.state](p)}</span>
        </li>
      ))}
    </ul>
  );
}
