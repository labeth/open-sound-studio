// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The version of a sound, read as the unit reads it (soundpack, module.rs): protocol/figures.json has the cases that
// both are tested with.
import { LIMITS } from "./limits.ts";

export type Version = [number, number, number];
/** The three numbers of a version, which decide what is newer; null when it is none that the unit takes. */
// TRLC-LINKS: REQ-SND-971
export function versionOf(text: string | undefined): Version | null {
  const m = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:[-+][0-9A-Za-z.+-]*)?$/.exec(text ?? "");
  const numbers = m?.slice(1).map(Number);
  return numbers?.every((n) => n <= LIMITS.file.versionMost) ? (numbers as Version) : null;
}
