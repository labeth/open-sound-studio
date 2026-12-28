// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The parts on the shelf for the tests, and how many of them are tried.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Item, Kind } from "../../src/workshop/shelf.ts";

const PUBLIC = join(import.meta.dirname, "../../public/library");
const FILE = join(PUBLIC, "shelf.json");
/** Without the index there is no shelf to try; `npm run index` makes it. */
export const boxes: Item[] = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : [];
export const kinds = boxes.flatMap((b) => b.kinds.map((k) => ({ b, k })));
// TRLC-LINKS: REQ-SND-980
export function partText(k: Kind): string {
  return readFileSync(join(PUBLIC, `shelf/${k.id}.dsp`), "utf8");
}
/** Every part, in every way: a long run, for the queue and before a release. Else one part of each box, in one way. */
export const EVERYWHERE = !!process.env.SHELF_EVERYWHERE;
export const tried = EVERYWHERE ? kinds : boxes.map((b, n) => ({ b, k: b.kinds[n % b.kinds.length] }));
