// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Which file on the unit is which sound here. A name proves nothing: two sounds can have the same one. What is sure
// is a file that was sent from here, or one that was received here with the same bytes.
import type { PresetBlock } from "../lib/preset.ts";
import type { RemoteItem } from "../lib/records.ts";
import type { Sound } from "./library.ts";
import { Note } from "./notes.ts";
import { items } from "./unit.ts";

/** The id of the sound here, by the id of the file that was made of it. */
const placeNotes = new Note<Readonly<Record<string, string>>>({
  key: "placed",
  what: "The notes on which sounds went to the unit",
  none: {},
});
export const placed = placeNotes.now;
// TRLC-LINKS: REQ-SND-658
export function setPlaced(item: string, sound: string): void {
  placeNotes.set({ ...placed.value, [item]: sound });
}
/** Is this file of the unit made of this sound? */
// TRLC-LINKS: REQ-SND-658
export function isOf(i: RemoteItem, id: string): boolean {
  return i.sound !== undefined && (placed.value[i.id] === id || id === `file:${i.id}`);
}
/** The file on the unit that is surely this sound. */
// TRLC-LINKS: REQ-SND-658
export function thereOf(id: string): RemoteItem | undefined {
  return items.value.find((i) => isOf(i, id));
}
/** Another file on the unit with the module name of a sound. */
// TRLC-LINKS: REQ-SND-658
export function namesake(module: string, id = ""): RemoteItem | undefined {
  return items.value.find((i) => module !== "" && i.sound?.module === module && !isOf(i, id));
}
/** The file on the unit that a block surely means: the one it names, or the one made of its sound here. */
// TRLC-LINKS: REQ-SND-658
export function fileOf(b: PresetBlock, s: Sound | undefined): RemoteItem | undefined {
  const named = b.item ? items.value.find((i) => i.id === b.item) : undefined;
  return named ?? (s && thereOf(s.id));
}
