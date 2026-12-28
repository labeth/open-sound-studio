// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Everything that the user has made, in one file.
import { ARCHIVE_EXT, type Archive, type KeptSound, type KeptText, writeArchive } from "../lib/archive.ts";
import { notify } from "./app.ts";
import { favourites } from "./browse.ts";
import { dataItems } from "./data.ts";
import { openText } from "./doc.ts";
import { type Text, textsBeside } from "./draft.ts";
import { giveFile } from "./files.ts";
import { identity } from "./identity.ts";
import { type Sound, sounds } from "./library.ts";
import { makerNotes, originNotes } from "./makers.ts";
import { partNotes } from "./ownparts.ts";
import { songNotes } from "./ownsongs.ts";
import { presets } from "./presets.ts";
import { pointNotes } from "./progress.ts";
import { settingNotes } from "./selection.ts";

/** What went to which unit is not among them: the trial unit is made anew, and a real one tells it itself. */
const NOTES = [originNotes, makerNotes, settingNotes, songNotes, pointNotes, partNotes];
/** As this window has them, so that they are in the file also when the browser stores nothing. */
// TRLC-LINKS: REQ-SND-669
function notes(): Record<string, unknown> {
  return Object.fromEntries(NOTES.filter((n) => !n.unread).map((n) => [n.key, n.stored]));
}
/** Only what cannot be made again from the rest. */
// TRLC-LINKS: REQ-SND-669
function keptSound({ id, lang, presets: own, modified, source, ui, values, ...s }: Sound): KeptSound {
  const it = { id, lang, presets: own, modified };
  return s.origin === "shared"
    ? { ...it, origin: "shared", file: s.file }
    : { ...it, origin: "mine", source, ui, values };
}
// TRLC-LINKS: REQ-SND-669
function keptText({ id, lang, source, ui, presets: own, title, values }: Text): KeptText {
  return { id, lang, source, ui, presets: own, title, values };
}
// TRLC-LINKS: REQ-SND-669
export function everything(withKey: boolean): Archive {
  const open = openText();
  return {
    at: Date.now(),
    sounds: sounds.value.filter((s) => s.origin !== "library").map(keptSound),
    presets: presets.value,
    data: dataItems.value.map(({ name, bytes }) => ({ name, bytes })),
    texts: [...(open && !open.saved ? [open] : []), ...textsBeside()].map(keptText),
    notes: notes(),
    favourites: [...favourites.value],
    author: identity.value.author,
    seed: withKey ? identity.value.seed : null,
  };
}
// TRLC-LINKS: REQ-SND-669
export async function saveEverything(withKey: boolean): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await giveFile(writeArchive(everything(withKey)), `sound-studio-${day}.${ARCHIVE_EXT}`);
  for (const { what } of NOTES.filter((n) => n.unread))
    notify(`${what} could not be read, so the file does not have them.`, { tone: "bad" });
}
