// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page's side of the compiler, with workers that do what the test says: a program can keep one busy for ever.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { CompileJob } from "../src/lib/faust.worker.ts";

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: (e: { data: unknown }) => void = () => {};
  onerror: (e: { message: string }) => void = () => {};
  jobs: CompileJob[] = [];
  ended = false;
  // TRLC-LINKS: REQ-SND-692
  constructor() {
    FakeWorker.all.push(this);
  }
  // TRLC-LINKS: REQ-SND-692
  postMessage(m: CompileJob | { faust: string }): void {
    if ("id" in m) this.jobs.push(m);
  }
  // TRLC-LINKS: REQ-SND-692
  terminate(): void {
    this.ended = true;
  }
  // TRLC-LINKS: REQ-SND-692
  begins(n: number): void {
    this.onmessage({ data: { began: this.jobs[n].id } });
  }
  // TRLC-LINKS: REQ-SND-692
  answers(n: number): void {
    this.onmessage({ data: { id: this.jobs[n].id, ok: true, result: this.jobs[n].key } });
  }
}
let faust: typeof import("../src/lib/faust.ts");
let stop: (() => void) | null = null;
// TRLC-LINKS: REQ-SND-692
async function aFreshPage(): Promise<void> {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("document", { baseURI: "http://here/" });
  FakeWorker.all = [];
  stop = null;
  faust = await import("../src/lib/faust.ts");
  faust.watchLong((s) => (stop = s));
  faust.setLibraries([]);
}
beforeEach(aFreshPage);
// TRLC-LINKS: REQ-SND-692
function theClockGoesOn(): void {
  vi.useRealTimers();
}
afterEach(theClockGoesOn);
/** Three programs for one worker, of which the first never ends. */
// TRLC-LINKS: REQ-SND-692
async function threeOfWhichOneHangs() {
  const all = ["a", "b", "c"].map((k) => faust.compileFaust("process = _;", k).catch((e: Error) => e.message));
  await vi.advanceTimersByTimeAsync(0);
  const [w] = FakeWorker.all;
  w.begins(0);
  return { all, w };
}
// TRLC-LINKS: REQ-SND-692
async function endsAfterTheLimit(): Promise<void> {
  const { all, w } = await threeOfWhichOneHangs();
  await vi.advanceTimersByTimeAsync(faust.LIMIT_MS - 1);
  expect(w.ended).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(w.ended).toBe(true);
  expect(await all[0]).toBe(
    "The compiler gave up: this code takes too long. A loop in it may never end, or it makes too much.",
  );
  const next = FakeWorker.all[1];
  expect(next.jobs.map((j) => j.key)).toEqual(["b", "c"]);
  for (const n of [0, 1]) next.answers(n);
  expect(await Promise.all(all.slice(1))).toEqual(["b", "c"]);
}
test("a program that keeps the compiler busy is given up, and the others are compiled", endsAfterTheLimit);
// TRLC-LINKS: REQ-SND-692
async function isStoppedByThePlayer(): Promise<void> {
  const { all, w } = await threeOfWhichOneHangs();
  expect(stop).toBeNull();
  await vi.advanceTimersByTimeAsync(3000);
  stop!();
  expect([w.ended, stop]).toEqual([true, null]);
  expect(await all[0]).toBe("The compiling was stopped. Change the code to compile again.");
}
test("the player is told after a while, and can stop it", isStoppedByThePlayer);
// TRLC-LINKS: REQ-SND-692
async function hasTheWholeTimeForEach(): Promise<void> {
  const { w } = await threeOfWhichOneHangs();
  await vi.advanceTimersByTimeAsync(faust.LIMIT_MS - 1);
  w.answers(0);
  expect(stop).toBeNull();
  w.begins(1);
  await vi.advanceTimersByTimeAsync(faust.LIMIT_MS - 1);
  expect(w.ended).toBe(false);
}
test("each program has the whole time, and the one before does not count", hasTheWholeTimeForEach);
// TRLC-LINKS: REQ-SND-701
async function thatFailsTellsAll(): Promise<void> {
  const { all, w } = await threeOfWhichOneHangs();
  w.onerror({ message: "" });
  expect(new Set(await Promise.all(all))).toEqual(
    new Set(["The Faust compiler could not be loaded. Check the connection to the internet, and try again."]),
  );
  void faust.compileFaust("process = _;", "d");
  expect(FakeWorker.all).toHaveLength(2);
}
test("a worker that fails tells all that wait, and the next program gets a new one", thatFailsTellsAll);
// TRLC-LINKS: REQ-SND-701
async function thatCannotLoadIsReplaced(): Promise<void> {
  const { all, w } = await threeOfWhichOneHangs();
  w.onmessage({ data: { dead: true } });
  expect(await all[1]).toMatch(/could not be loaded\. Check the connection/);
  expect(w.ended).toBe(true);
  const again = faust.compileFaust("process = _;", "d");
  await vi.advanceTimersByTimeAsync(0);
  FakeWorker.all[1].answers(0);
  expect(await again).toBe("d");
}
test("a compiler that could not be loaded is loaded again for the next program", thatCannotLoadIsReplaced);
