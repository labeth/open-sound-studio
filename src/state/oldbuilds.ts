// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds are stored to save time, and can be made again: the old ones go.
import type { Built } from "./build.ts";
import { db } from "./db.ts";

const DAY = 24 * 60 * 60 * 1000;
const OLDEST = 90 * DAY;
const MOST_BYTES = 100e6;
/** One without a time is older than all others. */
type Dated = Built & { at?: number };
// TRLC-LINKS: REQ-SND-672
export async function clearOldBuilds(now = Date.now()): Promise<void> {
  const all = (await db.entries("builds")) as [string, Dated][];
  let bytes = 0;
  for (const [key, { at = 0, ohx }] of all.sort(([, a], [, b]) => (b.at ?? 0) - (a.at ?? 0))) {
    bytes += ohx.length;
    if (now - at > OLDEST || bytes > MOST_BYTES) await db.del("builds", key);
  }
}
