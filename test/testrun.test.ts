// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { ofPlaywright, ofVitest, verdict } from "../tools/testrun.mjs";

// TRLC-LINKS: REQ-SND-772
function unit(message: string) {
  const good = { status: "passed", fullName: "adds", failureMessages: [] };
  const bad = { status: "failed", fullName: "counts", failureMessages: [message] };
  return { testResults: [{ assertionResults: [good, bad] }] };
}
// TRLC-LINKS: REQ-SND-772
function browser(message: string) {
  const results = [{ error: { message: "the first try" } }, { error: { message } }];
  const suite = { specs: [{ title: "plays", ok: false, tests: [{ results }] }] };
  return { suites: [{ specs: [{ title: "opens", ok: true, tests: [] }], suites: [suite] }] };
}
describe("a run of the tests on a broken studio", () => {
  // TRLC-LINKS: REQ-SND-772
  function namesTheTestAndItsMessage(): void {
    const said = verdict(false, ofVitest(unit("AssertionError: expected 1\n to be 2")));
    expect(said).toMatchObject({ is: "caught", by: { name: "counts", message: "AssertionError: expected 1 to be 2" } });
    const shown = "\u001b[31mError: expect(locator).toHaveText() failed\u001b[39m\nTimeout: 5000ms";
    expect(verdict(false, ofPlaywright(browser(shown)))).toMatchObject({ is: "caught", by: { name: "plays" } });
  }
  test("names the test that caught it, and its message", namesTheTestAndItsMessage);
  // TRLC-LINKS: REQ-SND-772
  function aTimeLimitIsNoCatch(message: string): void {
    expect(verdict(false, ofPlaywright(browser(message)))).toMatchObject({ is: "late", by: { name: "plays" } });
    expect(verdict(false, ofVitest(unit(message)))).toMatchObject({ is: "late" });
  }
  test.each([
    "Test timeout of 30000ms exceeded.",
    "Error: Test timed out in 5000ms.",
    "TimeoutError: locator.click: Timeout 5000ms exceeded.",
  ])("does not catch it with: %s", aTimeLimitIsNoCatch);
  // TRLC-LINKS: REQ-SND-772
  function nothingWithoutAName(): void {
    expect(verdict(false, [])).toEqual({ is: "unclear" });
    expect(verdict(false, ofVitest(unit("")))).toEqual({ is: "unclear" });
    expect(verdict(true, [])).toEqual({ is: "passed" });
  }
  test("does not catch it without a name and a message", nothingWithoutAName);
});
