// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import studio from "./breakages.json" with { type: "json" };
import parts from "./breakages-parts.json" with { type: "json" };
import practice from "./breakages-practice.json" with { type: "json" };

// TRLC-LINKS: REQ-SND-772
function eachStillFits(): void {
  for (const { what, file, from, to } of [...studio, ...practice, ...parts]) {
    expect(readFileSync(file, "utf8").split(from), what).toHaveLength(2);
    expect(to, what).not.toBe(from);
  }
}
test("each breakage of the list changes one place in the code of today", eachStillFits);
