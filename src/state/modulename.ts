// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The module names of the player's own sounds. The unit and the presets know a sound by it, so no two here share one.
import { hex } from "../lib/bytes.ts";
import type { SoundClass } from "../lib/ohx.ts";
import { moduleName, slugOf } from "../lib/source.ts";
import { identity } from "./identity.ts";
import { sounds } from "./library.ts";

/** Stands for a player who has given no name. New for each sound: nobody can tell that two come from one player. */
// TRLC-LINKS: REQ-SND-677
function nobody(): string {
  return `player-${hex(crypto.getRandomValues(new Uint8Array(4)))}`;
}
/** Has another sound than `id` this module name? */
// TRLC-LINKS: REQ-SND-675
export function isTaken(module: string, id?: string): boolean {
  return sounds.value.some((s) => s.id !== id && s.info.module === module);
}
/** A module name for the sound `id` that no other sound has. */
// TRLC-LINKS: REQ-SND-675, REQ-SND-677
export function ownModule(s: { cls: SoundClass; title: string; id?: string }): string {
  const base = moduleName(slugOf(identity.value.author) || nobody(), s.cls, s.title);
  let module = base;
  for (let i = 2; isTaken(module, s.id); i++) module = `${base}-${i}`;
  return module;
}
