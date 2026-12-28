// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What each part of the shelf adds to a sound, as far as somebody has measured it.
import { signal } from "@preact/signals";
import type { Measured } from "../lib/ohx.ts";
import type { PartSizes } from "../lib/partsizes.ts";

const sizes = signal<PartSizes>({});
/** Without the file, or offline before it was read, no part has a size: the page says so of each. */
// TRLC-LINKS: REQ-SND-993
export async function loadPartSizes(): Promise<void> {
  try {
    const r = await fetch("library/partsizes.json");
    if (r.ok) sizes.value = (await r.json()) as PartSizes;
  } catch {
    // (it is told where a size would stand)
  }
}
/** Null when nobody has measured it. */
// TRLC-LINKS: REQ-SND-993
export function sizeOf(id: string): Measured | null {
  return Object.hasOwn(sizes.value, id) ? sizes.value[id] : null;
}
