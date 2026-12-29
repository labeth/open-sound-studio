// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A version is read as the unit reads it: protocol/figures.json.
import { describe, expect, test } from "vitest";
import cases from "../../open-sharc-sounds/protocol/figures.json" with { type: "json" };
import { readModule, writeModule } from "../src/lib/ohx.ts";
import { versionOf } from "../src/lib/version.ts";
import { parts } from "./helpers.ts";

describe("a version", () => {
  // TRLC-LINKS: REQ-SND-971
  async function hasThreeNumbers(version: string, numbers: number[]): Promise<void> {
    expect(versionOf(version) ?? []).toEqual(numbers);
    const file = writeModule({ ...parts, meta: { ...parts.meta, version } }, null).then(readModule);
    if (numbers.length) await expect(file).resolves.toBeTruthy();
    else await expect(file).rejects.toThrow("The version of the sound is not three numbers of at most 65535");
  }
  test.each(cases.versions as [string, number[]][])("%j is %j", hasThreeNumbers);
});
