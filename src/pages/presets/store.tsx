// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The way of a preset to and from the unit, and as a file.
import { useState } from "preact/hooks";
import type { Preset } from "../../lib/preset.ts";
import { SLOTS, slotIn } from "../../lib/slot.ts";
import { fail, notify } from "../../state/app.ts";
import { fileName, giveFile } from "../../state/files.ts";
import {
  duplicatePreset,
  namedAlike,
  notWritten,
  onUnit,
  presetFile,
  presetFit,
  readFromUnit,
  removePreset,
  soundOf,
  storeOnUnit,
} from "../../state/presets.ts";
import { slotOf } from "../../state/stored.ts";
import { online, unitPresets } from "../../state/unit.ts";

import { MoreMenu, Popup } from "../../ui/menu.tsx";

/** For others, who may lack a sound: with the controls of each. */
// TRLC-LINKS: REQ-SND-691, REQ-SND-743
function saveFile(p: Preset): void {
  void giveFile(presetFile(p, true), fileName(p.name, "json")).catch(fail);
  for (const what of notWritten(p)) notify(what, { tone: "bad" });
}
// TRLC-LINKS: REQ-SND-743, REQ-SND-748
export function RigMenu({ p }: { p: Preset }) {
  const { current } = unitPresets.value;
  const read = () => void readFromUnit(current);
  return (
    <MoreMenu
      label="More for this preset"
      actions={[
        ["copy", "Copy", () => duplicatePreset(p)],
        ["export", "Save as a file", () => saveFile(p)],
        ...(online.value ? [["import", "Read the unit’s current preset", read] as ["import", string, () => void]] : []),
        ["trash", "Delete", () => removePreset(p)],
      ]}
    />
  );
}
/** What is wrong with the sounds of the preset. */
// TRLC-LINKS: REQ-SND-748, REQ-SND-782
function wanting(p: Preset): string | null {
  const away = p.blocks.filter((b) => !onUnit(b));
  if (away.some(namedAlike)) return "Say first which sound of the unit the preset means";
  if (away.some((b) => !soundOf(b))) return "A sound of this preset is missing. Import its file or remove it";
  return away.length ? "Add the missing sounds to the unit first" : null;
}
/** Why the preset cannot be stored now; null when it can. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-748
function obstacle(p: Preset): string | null {
  if (!online.value) return "Connect a unit first";
  if (!p.blocks.length) return "Add a sound first";
  const missing = wanting(p);
  if (missing) return missing;
  return presetFit.value?.ok ? null : "The sounds do not fit into the unit together";
}
// TRLC-LINKS: REQ-SND-686, REQ-SND-748
export function StoreButton({ p }: { p: Preset }) {
  const [open, setOpen] = useState(false);
  const why = obstacle(p);
  const there = slotOf(p);
  const store = (slot: number) => {
    setOpen(false);
    void storeOnUnit(p, slot);
  };
  return (
    <div class="row">
      {there?.older && (
        <span class="hint" title={`Slot ${there.slot + 1} was stored before the last change`}>
          Unit has an older version
        </span>
      )}
      <button
        class="btn main"
        disabled={why !== null}
        title={why ?? undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Store on unit
      </button>
      {open && <SlotPick p={p} onPick={store} onClose={() => setOpen(false)} />}
    </div>
  );
}
/** What storing in the slot does to what is there. */
// TRLC-LINKS: REQ-SND-748, REQ-SND-1004
function slotSays(slot: number | null, used: Map<number, string>): string {
  if (slot === null) return `Type a number from 1 to ${SLOTS}.`;
  return used.has(slot) ? `Replaces “${used.get(slot)}”.` : "This slot is empty.";
}
/** Every key counts at once: what stands on the button is where the preset goes. */
// TRLC-LINKS: REQ-SND-748, REQ-SND-1004
function SlotPick({ p, onPick, onClose }: { p: Preset; onPick: (slot: number) => void; onClose: () => void }) {
  const used = new Map(unitPresets.value.list.map((u) => [u.slot, u.name]));
  const [text, setText] = useState(() => {
    const free = Array.from({ length: SLOTS }, (_, i) => i).findIndex((i) => !used.has(i));
    return String((slotOf(p)?.slot ?? Math.max(0, free)) + 1);
  });
  const slot = slotIn(text);
  return (
    <Popup class="slotpick" onClose={onClose}>
      <div class="stack2">
        <span class="legend">Slot, 1 to {SLOTS}</span>
        <input
          class="field"
          type="number"
          aria-label="Slot"
          min={1}
          max={SLOTS}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
      </div>
      <p class="hint" role="status">
        {slotSays(slot, used)}
      </p>
      <button class="btn main" disabled={slot === null} onClick={() => slot !== null && onPick(slot)}>
        {slot === null ? "Store" : `Store in slot ${slot + 1}`}
      </button>
    </Popup>
  );
}
