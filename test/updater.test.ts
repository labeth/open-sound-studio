// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { freshParts, nativeUpdater, PARTS, progressed, type UpdateStep, webUpdater } from "../src/lib/updater.ts";

// TRLC-LINKS: REQ-SND-751
async function practise(cut: boolean, stop = new AbortController()): Promise<UpdateStep[]> {
  const steps: UpdateStep[] = [];
  await webUpdater.run({ pkg: null, cut, on: (s) => steps.push(s), stop: stop.signal });
  return steps;
}
describe("the practice update", () => {
  // TRLC-LINKS: REQ-SND-750
  function saysThatItIsAModel(): void {
    expect(webUpdater.about).toMatch(/model of a unit/);
  }
  test("says that it is a model", saysThatItIsAModel);
  // TRLC-LINKS: REQ-SND-1006
  function takesNoPackageThatItCannotCheck(): void {
    expect(webUpdater.takesPackage).toBe(false);
    expect(nativeUpdater.takesPackage).toBe(true);
  }
  test("takes a package only where one is checked", takesNoPackageThatItCannotCheck);
  // TRLC-LINKS: REQ-SND-751
  function writesTheCopiesOfTheMainProgramLast(): void {
    expect(PARTS.slice(-2).map(([record]) => record)).toEqual([1, 0]);
  }
  test("writes the copies of the main program last", writesTheCopiesOfTheMainProgramLast);
  // TRLC-LINKS: REQ-SND-751
  async function afterAPowerCutItAsksWhatIsMissingAndFinishes(): Promise<void> {
    const steps = await practise(true);
    expect(steps.some((s) => s.line?.startsWith("Power off"))).toBe(true);
    expect(steps.filter((s) => s.stage === "ask").length).toBeGreaterThan(1);
    expect(steps.at(-1)).toMatchObject({ stage: "done" });
    expect(steps.at(-1)!.parts.every((p) => p.state === "done")).toBe(true);
  }
  test("after a power cut it asks what is missing and finishes", afterAPowerCutItAsksWhatIsMissingAndFinishes);
  // TRLC-LINKS: REQ-SND-751
  async function canBeStopped(): Promise<void> {
    const stop = new AbortController();
    const run = practise(false, stop);
    stop.abort();
    await expect(run).rejects.toThrow("Stopped");
  }
  test("can be stopped", canBeStopped);
  // TRLC-LINKS: REQ-SND-751
  function aStepOfTheNativeProgramMovesItsPart(): void {
    const parts = progressed(freshParts(), { stage: "write", record: 5, done: 0.5 });
    expect(parts.filter((p) => p.state !== "waiting")).toMatchObject([{ record: 5, done: 0.5, state: "writing" }]);
    const after = progressed(parts, { stage: "write", record: 5, done: 1 });
    expect(after.filter((p) => p.state !== "waiting")).toMatchObject([{ record: 5, done: 1, state: "done" }]);
  }
  test("a step of the native program moves its part", aStepOfTheNativeProgramMovesItsPart);
});
