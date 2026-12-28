// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The two ways into the bench: to a picture that is changed by ear, or to the code.
import type { SoundClass } from "../lib/ohx.ts";
import { beginWith, newFrom } from "../state/doc.ts";
import { pane, shows, told } from "./state.ts";

/** A sound to look at and to change by ear. */
// TRLC-LINKS: REQ-SND-950, REQ-SND-952
export function begin(what: string, cls: SoundClass): Promise<void> {
  if (shows.value === "code") shows.value = "picture";
  pane.value = "picture";
  told.value = "explain";
  return beginWith(what, cls);
}
/** Who begins with a kind writes the code. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-952
export function writeOne(c: SoundClass): Promise<void> {
  shows.value = "code";
  pane.value = "sound";
  return newFrom(c);
}
