// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The parts that the player keeps: they stay in this browser until one is saved as a file.
import { LARGEST, PART_EXT, partFile, type ReadPart, readPart, type Texts } from "../lib/partfile.ts";
import { fieldsOf, itemsOf } from "../lib/untrusted.ts";
import type { OwnPart } from "../workshop/ownpart.ts";
import { fileName, giveFile } from "./files.ts";
import { sharedNames } from "./library.ts";
import { Note } from "./notes.ts";
import { did } from "./undo.ts";

export const partNotes = new Note<OwnPart[]>({ key: "own parts", what: "Your own parts", none: [] });
export const ownParts = partNotes.now;
const placeOf = (id: string) => ownParts.value.findIndex((p) => p.id === id);
const isHere = (p: OwnPart) => ownParts.value.includes(p);
/** In the place of the one with its id, or at `at`. */
// TRLC-LINKS: REQ-SND-990
function put(p: OwnPart, at = ownParts.value.length): void {
  const there = placeOf(p.id);
  partNotes.set(there < 0 ? ownParts.value.toSpliced(at, 0, p) : ownParts.value.with(there, p));
}
// TRLC-LINKS: REQ-SND-990
function drop(id: string): void {
  partNotes.set(ownParts.value.filter((p) => p.id !== id));
}
/** A part that the player has made, looked through as any file of a part; it takes the place of an older one of its
 * name. Null when it was kept, else why not. */
// TRLC-LINKS: REQ-SND-990, REQ-SND-991
export async function keepOwn(texts: Texts): Promise<string | null> {
  const r = await readPart(new Uint8Array(await partFile(texts).arrayBuffer()), sharedNames());
  if (!r.ok) return r.why;
  const { stranger: _, ...part } = r.part;
  const older = ownParts.value.find((p) => p.title === part.title && !p.stranger);
  keepPart(older ? { ...part, id: older.id } : part);
  return null;
}
/** Keeps a new part, or another version of one that is there. */
// TRLC-LINKS: REQ-SND-990
export function keepPart(p: OwnPart): void {
  const before = ownParts.value.find((x) => x.id === p.id);
  put(p);
  did({
    label: before ? `Change ${p.title}` : `Keep ${p.title}`,
    undo: () => (before ? put(before) : drop(p.id)),
    redo: () => put(p),
    canUndo: () => isHere(p),
    canRedo: () => (before ? isHere(before) : placeOf(p.id) < 0),
  });
}
// TRLC-LINKS: REQ-SND-990
export function dropPart(id: string): void {
  const at = placeOf(id);
  const p = ownParts.value[at];
  if (!p) return;
  drop(id);
  did({
    ...{ label: `Throw away ${p.title}`, undo: () => put(p, at), redo: () => drop(id) },
    ...{ canUndo: () => placeOf(id) < 0, canRedo: () => isHere(p) },
  });
}
/** Saves a part as a file, for others or for another computer. */
// TRLC-LINKS: REQ-SND-990
export async function savePart(p: OwnPart): Promise<void> {
  await giveFile(new Uint8Array(await partFile(p).arrayBuffer()), fileName(p.title, PART_EXT));
}
/** Reads the file of a part; it is kept only when the player says so. */
// TRLC-LINKS: REQ-SND-991
export async function openPart(f: File): Promise<ReadPart> {
  if (f.size > LARGEST) return { ok: false, why: "The file is too large for a part." };
  return readPart(new Uint8Array(await f.arrayBuffer()), sharedNames());
}
const MOST_PARTS = 500;
/** A part out of the file with all of the player's work: read as any file of a part, but it stays what it was. */
// TRLC-LINKS: REQ-SND-670, REQ-SND-991
async function partAgain(v: unknown): Promise<OwnPart[]> {
  const { id, made, stranger } = fieldsOf(v);
  if (typeof id !== "string" || placeOf(id) >= 0) return [];
  const r = await readPart(new Uint8Array(await partFile(v as OwnPart).arrayBuffer()), sharedNames());
  if (!r.ok) return [];
  const { stranger: _, ...part } = r.part;
  const at = typeof made === "number" ? made : part.made;
  return [{ ...part, id, made: at, ...(stranger ? { stranger: true } : {}) }];
}
/** Adds the parts that are not here; how many they were. */
// TRLC-LINKS: REQ-SND-670, REQ-SND-991
export async function takeParts(saved: unknown): Promise<number> {
  const fresh: OwnPart[] = [];
  for (const v of itemsOf(saved, MOST_PARTS)) fresh.push(...(await partAgain(v)));
  if (fresh.length) await partNotes.put([...ownParts.value, ...fresh]);
  return fresh.length;
}
