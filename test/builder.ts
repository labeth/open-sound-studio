// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The tests against the unit's builder. SOUNDC names it (cargo build --release -p soundc). Without it
// they are skipped on a developer's computer, and fail in CI, where a skipped test looks like a good one.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe } from "vitest";
import { collect } from "../src/lib/bundle.ts";

export const SOUNDC = process.env.SOUNDC ?? "";
export const BUILD_MS = 180_000;
if (process.env.CI && !SOUNDC) throw new Error("SOUNDC does not name the unit's builder.");

// TRLC-LINKS: REQ-SND-701
export function describeWithBuilder(tests: () => void): void {
  describe.runIf(SOUNDC)("the preview and the unit's builder", tests);
}
/** A source with the shared files of the library, as the page gives it to the builder. */
// TRLC-LINKS: REQ-SND-726, REQ-SND-729
export function wholeText(source: string): Promise<string> {
  const lib = (f: string) => join(import.meta.dirname, "../../open-sharc-sounds/library/lib", f);
  return collect(source, async (f) => (existsSync(lib(f)) ? readFileSync(lib(f), "utf8") : null));
}
