// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { slotIn } from "../src/lib/slot.ts";

// TRLC-LINKS: REQ-SND-1004
function onlyANumberOfTheUnitNamesASlot(): void {
  expect(["1", "07", "128"].map(slotIn)).toEqual([0, 6, 127]);
  expect(["", "0", "129", "500", "-1", "1.5", "1e2", "seven"].map(slotIn)).toEqual(Array(8).fill(null));
}
test("only a number from 1 to 128 names a slot", onlyANumberOfTheUnitNamesASlot);
