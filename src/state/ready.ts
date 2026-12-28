// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The ready presets: hearing one, and taking it.
import { presetOf, type Ready } from "../lib/ready.ts";
import { go } from "./app.ts";
import { byModule } from "./library.ts";
import { heard, stop } from "./listen.ts";
import { addReady, openPreset } from "./presets.ts";
import { tryPreset } from "./rig.ts";

const idOf = (r: Ready) => `ready ${r.name}`;
// TRLC-LINKS: REQ-SND-777
export function heardReady(r: Ready): boolean {
  return heard(`${idOf(r)}/${r.part}`);
}
/** Plays it where it stands: nothing is stored, and the page stays. */
// TRLC-LINKS: REQ-SND-777
export async function hearReady(r: Ready): Promise<void> {
  if (heardReady(r)) return stop();
  const p = presetOf(r, (m) => byModule.value.get(m)?.info.version ?? "");
  await tryPreset({ ...p, id: idOf(r) }, r.part);
}
/** Opens it as the player's own. */
// TRLC-LINKS: REQ-SND-777
export function useReady(r: Ready): void {
  addReady(r);
  go("presets");
}
/** The page with the ready presets. */
// TRLC-LINKS: REQ-SND-777
export function showReady(): void {
  openPreset(null);
  go("presets");
}
