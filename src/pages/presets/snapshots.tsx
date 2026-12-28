// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { useState } from "preact/hooks";
import { LONGEST_NAME, type Preset } from "../../lib/preset.ts";
import { change, tooDifferent, toSnapshot } from "../../state/presets.ts";
import { IconButton, useEntry, WHOLE } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-722, REQ-SND-744
function rename(n: number, text: string): void {
  const name = text.trim();
  if (name)
    change("Rename snapshot", (q) => ({ ...q, snapshots: q.snapshots.map((s, i) => (i === n ? { ...s, name } : s)) }));
}
/** The eight settings of the preset; one that is not used yet starts as a copy of the current one. */
// TRLC-LINKS: REQ-SND-744
export function Snapshots({ p }: { p: Preset }) {
  const [naming, setNaming] = useState(false);
  const done = (text: string | null) => {
    rename(p.snapshot, text ?? "");
    setNaming(false);
  };
  return (
    <div class="snaps" role="group" aria-label="Snapshots">
      <span class="legend" title="Up to eight settings of the same sounds, to switch between while you play">
        Snapshot
      </span>
      {p.snapshots.map((s, i) =>
        naming && i === p.snapshot ? (
          <NameField key={i} name={s.name} onDone={done} />
        ) : (
          <button
            key={i}
            class={s.used ? "" : "free"}
            aria-pressed={p.snapshot === i}
            title={s.used ? s.name : "Starts as a copy of the current snapshot"}
            onClick={() => toSnapshot(i)}
          >
            <i>{i + 1}</i>
            <span class="cut">{s.used ? s.name : "Free"}</span>
          </button>
        ),
      )}
      <IconButton icon="edit" label="Rename this snapshot" quiet onClick={() => setNaming(true)} />
      {tooDifferent.value && <p class="hint wide2">{tooDifferent.value}</p>}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-744, REQ-SND-753
function NameField({ name, onDone }: { name: string; onDone: (text: string | null) => void }) {
  return (
    <input
      class="field"
      aria-label="Snapshot name"
      maxLength={LONGEST_NAME}
      defaultValue={name}
      ref={(e) => e?.focus()}
      {...WHOLE}
      {...useEntry(onDone)}
    />
  );
}
