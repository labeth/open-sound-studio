// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The chosen sound of the library, and the control values set by hand while listening to it.

import { engine } from "../audio/engine.ts";
import { fieldsOf } from "../lib/untrusted.ts";
import { shown } from "./browse.ts";
import { inspector, playable, type Sound, selectedId, valuesOf } from "./library.ts";
import { audition, heard, playing, stop, subject } from "./listen.ts";
import { Note } from "./notes.ts";
import { apply } from "./undo.ts";

// TRLC-LINKS: REQ-SND-718
export function closeInspector(): void {
  inspector.value = false;
}

/** Another shelf or kind was chosen: the controls of a sound that is not in the list any more would mislead. */
// TRLC-LINKS: REQ-SND-718
export function leaveUnlisted(): void {
  if (shown.value.every((s) => s.id !== selectedId.value)) selectedId.value = null;
}

type Settings = Record<string, number>;
/** For each sound the controls that are not at their default, by name: the sound itself does not change here. */
export const settingNotes = new Note<Record<string, Settings>>({
  key: "settings",
  what: "Your settings of the library’s sounds",
  none: {},
});
const tweaks = settingNotes.now;
/** From a file with the player's work: a sound that was set here stays as it is. */
// TRLC-LINKS: REQ-SND-670, REQ-SND-680
export async function addSettings(saved: unknown): Promise<void> {
  const numbers = (v: unknown) =>
    Object.entries(fieldsOf(v)).filter((e): e is [string, number] => Number.isFinite(e[1]));
  const theirs = Object.entries(fieldsOf(saved)).map(([id, v]) => [id, Object.fromEntries(numbers(v))]);
  if (theirs.length) await settingNotes.put({ ...Object.fromEntries(theirs), ...tweaks.value });
}
// TRLC-LINKS: REQ-SND-680
export function settingsHere(s: Sound): Settings {
  return tweaks.value[s.id] ?? s.values ?? {};
}
// TRLC-LINKS: REQ-SND-680, REQ-SND-719
export function valuesHere(s: Sound): number[] {
  return valuesOf(s.info, settingsHere(s));
}
// TRLC-LINKS: REQ-SND-680, REQ-SND-705, REQ-SND-719
export function put(s: Sound, values: number[]): void {
  const { [s.id]: _, ...others } = tweaks.value;
  const set = s.info.params.flatMap((p, i): [string, number][] => (values[i] === p.def ? [] : [[p.label, values[i]]]));
  const asStored = valuesOf(s.info, s.values).every((v, i) => v === values[i]);
  settingNotes.set(asStored ? others : { ...others, [s.id]: Object.fromEntries(set) });
  if (subject.value?.id === s.id) values.forEach((v, i) => engine.send({ m: "param", side: 0, node: 0, i, v }));
}
/** The sound was stored with settings of its own: they count from now on. */
// TRLC-LINKS: REQ-SND-680, REQ-SND-721
export function forgetSettings(id: string): void {
  const { [id]: old, ...others } = tweaks.value;
  if (old) settingNotes.set(others);
}
// TRLC-LINKS: REQ-SND-705, REQ-SND-722
export function setValue(s: Sound, p: number, v: number): void {
  const from = valuesHere(s);
  apply({
    label: `Set ${s.info.params[p].label}`,
    key: `lib:${s.id}:${p}`,
    from,
    to: from.map((x, k) => (k === p ? v : x)),
    put: (l) => put(s, l),
    is: (l) => valuesHere(s).every((x, k) => x === l[k]),
  });
}

// TRLC-LINKS: REQ-SND-719
export function hearOrStop(s: Sound): void {
  if (heard(s.id)) stop();
  else if (playable(s)) void audition(s, valuesHere(s));
}
/** Chooses a sound and shows its details. */
// TRLC-LINKS: REQ-SND-718
export function openSound(s: Sound): void {
  choose(s);
  inspector.value = true;
}
/** Choosing while a library sound plays moves the sound along, so a list can be walked by ear. While nothing plays,
 * the play button is about the chosen sound. */
// TRLC-LINKS: REQ-SND-679, REQ-SND-719
export function choose(s: Sound): void {
  selectedId.value = s.id;
  if (!playable(s) || subject.value?.id === s.id) return;
  if (!playing.value) subject.value = null;
  else if (subject.value?.kind === "sound") void audition(s, valuesHere(s));
}
