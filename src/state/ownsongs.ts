// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Songs that the player brought from a file. They stay in this browser; the page has no way to send them.
import type { Song } from "../lib/practice/song.ts";
import { songOfFile } from "../lib/practice/songfile.ts";
import { fieldsOf } from "../lib/untrusted.ts";
import { fail, notify } from "./app.ts";
import { Note } from "./notes.ts";
import { did } from "./undo.ts";

export interface OwnSong {
  id: string;
  /** As the file had it. This is what is stored, and it is looked through each time that it is read. */
  text: string;
  song: Song;
}
const LARGEST = 1_000_000; // bytes
/** The songs among what was stored or saved; what is none of ours is left out. */
// TRLC-LINKS: REQ-SND-654
function songsIn(stored: unknown): OwnSong[] {
  return (Array.isArray(stored) ? stored : []).flatMap((v) => {
    const { id, text } = fieldsOf(v);
    if (typeof id !== "string" || typeof text !== "string") return [];
    try {
      return [{ id, text, song: songOfFile(text) }];
    } catch {
      return [];
    }
  });
}
export const songNotes = new Note<OwnSong[]>({
  ...{ key: "practice songs", what: "Your practice songs", none: [] },
  read: songsIn,
  write: (all) => all.map(({ id, text }) => ({ id, text })),
});
export const ownSongs = songNotes.now;
const isHere = (id: string) => ownSongs.value.some((s) => s.id === id);
/** At its place in the list, or at the end. The others stay, also those that came since. */
// TRLC-LINKS: REQ-SND-654, REQ-SND-660
function putSong(one: OwnSong, at = ownSongs.value.length): void {
  if (!isHere(one.id)) songNotes.set(ownSongs.value.toSpliced(at, 0, one));
}
// TRLC-LINKS: REQ-SND-654, REQ-SND-660
function dropSong(id: string): void {
  songNotes.set(ownSongs.value.filter((s) => s.id !== id));
}
// TRLC-LINKS: REQ-SND-654
async function read(f: File): Promise<OwnSong> {
  if (f.size > LARGEST) throw new Error("The file is too large for a song.");
  const text = await f.text();
  return { id: `own-${crypto.randomUUID()}`, text, song: songOfFile(text) };
}
/** The same file once more is the song that is here already. */
// TRLC-LINKS: REQ-SND-654, REQ-SND-660
function addSong(one: OwnSong): void {
  if (ownSongs.value.some((s) => s.text === one.text)) return;
  const there = () => isHere(one.id);
  const add = () => putSong(one);
  add();
  did({
    ...{ label: `Add ${one.song.title}`, undo: () => dropSong(one.id), redo: add },
    ...{ canUndo: there, canRedo: () => !there() },
  });
}
// TRLC-LINKS: REQ-SND-654
async function openSong(f: File): Promise<void> {
  try {
    const one = await read(f);
    addSong(one);
    notify(`${one.song.title} is in your songs.`);
  } catch (e) {
    fail(e, `${f.name}:`);
  }
}
/** One after the other, so that each is a step of its own for undo. */
// TRLC-LINKS: REQ-SND-654
export async function openSongs(files: Iterable<File>): Promise<void> {
  for (const f of files) await openSong(f);
}
// TRLC-LINKS: REQ-SND-654
export function removeSong(id: string): void {
  const at = ownSongs.value.findIndex((s) => s.id === id);
  const one = ownSongs.value[at];
  const drop = () => dropSong(id);
  drop();
  did({
    ...{ label: `Remove ${one.song.title}`, undo: () => putSong(one, at), redo: drop },
    ...{ canUndo: () => !isHere(id), canRedo: () => isHere(id) },
  });
}
/** Adds the songs of a file with the player's work that are not here; their names stay, for the points are kept by them. */
// TRLC-LINKS: REQ-SND-654, REQ-SND-670
export async function takeSongs(saved: unknown): Promise<number> {
  const fresh = songsIn(saved).filter((s) => !ownSongs.value.some((x) => x.id === s.id || x.text === s.text));
  if (fresh.length) await songNotes.put([...ownSongs.value, ...fresh]);
  return fresh.length;
}
