// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Which version of a preset went to which slot of the unit, so that a later change is told.
import type { Preset } from "../lib/preset.ts";
import { Note } from "./notes.ts";
import { unitPresets } from "./unit.ts";

interface Stored {
  slot: number;
  name: string;
  modified: number;
}
/** By the id of the preset. */
const slotNotes = new Note<Record<string, Stored>>({
  key: "stored",
  what: "The notes on which presets went to the unit",
  none: {},
});
const stored = slotNotes.now;
// TRLC-LINKS: REQ-SND-686
export function noteStored({ id, name, modified }: Preset, slot: number): void {
  const others = Object.entries(stored.value).filter(([, s]) => s.slot !== slot);
  slotNotes.set({ ...Object.fromEntries(others), [id]: { slot, name, modified } });
}
/** The slot of the unit that has this preset, and whether it was changed here since. */
// TRLC-LINKS: REQ-SND-686
export function slotOf(p: Preset): { slot: number; older: boolean } | null {
  const s = stored.value[p.id];
  const there = s && unitPresets.value.list.some((u) => u.slot === s.slot && u.name === s.name);
  return there ? { slot: s.slot, older: p.modified > s.modified } : null;
}
