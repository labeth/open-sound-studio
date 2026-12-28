// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the page asks an audio device, and what it must not ask in Firefox.
import { afterEach, expect, test, vi } from "vitest";
import { latencyOf } from "../src/audio/device.ts";

afterEach(() => vi.unstubAllGlobals());
/** A device that notes each question for the latency of its driver. */
// TRLC-LINKS: REQ-SND-1002
function asked(browser: "firefox" | "another", outputLatency: number): { latency: number; questions: number } {
  vi.stubGlobal("CSS", { supports: (rule: string) => browser === "firefox" && rule === "-moz-appearance" });
  const driver = vi.fn(() => outputLatency);
  const ctx = Object.defineProperty({ baseLatency: 0.01 }, "outputLatency", { get: driver });
  return { latency: latencyOf(ctx as AudioContext), questions: driver.mock.calls.length };
}
// TRLC-LINKS: REQ-SND-1002
function firefoxIsNotAsked(): void {
  expect(asked("firefox", 0.2)).toEqual({ latency: 0.01, questions: 0 });
  expect(asked("another", 0.2)).toEqual({ latency: 0.2, questions: 1 });
  expect(asked("another", 0)).toEqual({ latency: 0.01, questions: 1 });
}
test("Firefox is not asked for the latency of its driver, which can stop the page", firefoxIsNotAsked);
