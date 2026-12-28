// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Updating the base firmware. For now only practice runs: the native app runs hxupdate, the real
// update client, against its reference unit in memory; the web page plays the same steps with a
// model of them. Neither can reach a USB device from here, by construction.
import { command, isNative } from "./shell.ts";

export interface Part {
  record: number;
  name: string;
  state: "waiting" | "writing" | "done";
  done: number;
}
export type Stage = "check" | "ask" | "write" | "restart" | "verify" | "done";
export interface UpdateStep {
  stage: Stage;
  parts: Part[];
  line?: string;
}
export interface UpdateRun {
  /** Null practises with a made-up package. */
  pkg: Uint8Array | null;
  /** Switches the unit off in the middle, to show the recovery. */
  cut: boolean;
  on: (s: UpdateStep) => void;
  stop: AbortSignal;
}
export interface Updater {
  id: "native" | "web";
  /** One sentence about what a run is. */
  about: string;
  /** It can read and check a package that the player chooses. */
  takesPackage: boolean;
  run(r: UpdateRun): Promise<void>;
}
/** The parts of a unit's memory in writing order: data first, the two start-up copies last. */
export const PARTS: [number, string][] = [
  [2, "Loader data"],
  [3, "Panel firmware"],
  [4, "Settings defaults"],
  [5, "DSP engine"],
  [6, "Tables 1"],
  [7, "Tables 2"],
  [8, "Boot picture"],
  [9, "Fonts and pictures"],
  [10, "Resources 1"],
  [11, "Resources 2"],
  [12, "Resources 3"],
  [13, "Resources 4"],
  [14, "Resources 5"],
  [15, "Resources 6"],
  [1, "Main program, second copy"],
  [0, "Main program, first copy"],
];
// TRLC-LINKS: REQ-SND-751
export function freshParts(): Part[] {
  return PARTS.map(([record, name]) => ({ record, name, state: "waiting", done: 0 }));
}

/** The part and the step in which the practice run loses its power. */
const CUT = { part: 9, step: 5 };
const STEPS = 8;
/** The web page's model of an update. */
class Practice {
  private readonly r: UpdateRun;
  private parts = freshParts();
  // TRLC-LINKS: REQ-SND-751
  constructor(r: UpdateRun) {
    this.r = r;
  }
  // TRLC-LINKS: REQ-SND-751
  private async say(stage: Stage, line: string | undefined, ms: number): Promise<void> {
    this.r.on({ stage, parts: this.parts, line });
    await wait(ms, this.r.stop);
  }
  // TRLC-LINKS: REQ-SND-751
  private set(i: number, p: Partial<Part>): void {
    this.parts = this.parts.map((x, k) => (k === i ? { ...x, ...p } : x));
  }
  // TRLC-LINKS: REQ-SND-751
  async run(): Promise<void> {
    await this.say("check", "Reading the package and its checksums", 500);
    await this.say("ask", "Asking the unit what it holds", 400);
    for (let i = 0; i < this.parts.length; i++) {
      if (this.r.cut && i === CUT.part) await this.lose(i);
      await this.write(i, STEPS);
      this.set(i, { state: "done", done: 1 });
    }
    await this.say("restart", "The unit restarts", 700);
    await this.say("verify", "All parts are valid and have the new version", 400);
    await this.say("done", undefined, 0);
  }
  // TRLC-LINKS: REQ-SND-751
  private async write(i: number, steps: number): Promise<void> {
    for (let d = 0; d <= steps; d++) {
      this.set(i, { state: "writing", done: d / STEPS });
      await this.say("write", undefined, 28);
    }
  }
  // TRLC-LINKS: REQ-SND-751
  private async lose(i: number): Promise<void> {
    await this.write(i, CUT.step);
    await this.say("write", "Power off in the middle of a part", 900);
    this.set(i, { done: 0 });
    await this.say("restart", "The unit starts in update mode, because one part is not complete", 1100);
    await this.say("ask", "The unit names the part to write again", 500);
  }
}
// TRLC-LINKS: REQ-SND-751
function wait(ms: number, stop: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    const stopped = () => no(new DOMException("Stopped", "AbortError"));
    if (stop.aborted) return stopped();
    stop.addEventListener("abort", stopped, { once: true });
    setTimeout(() => {
      stop.removeEventListener("abort", stopped);
      ok();
    }, ms);
  });
}
export const webUpdater: Updater = {
  id: "web",
  about:
    "This page plays the steps of an update with a model of a unit. The native app runs the real update program against its reference unit.",
  takesPackage: false,
  run: (r) => new Practice(r).run(),
};

interface NativeStep {
  stage: Stage;
  record?: number;
  done?: number;
  line?: string;
}
// TRLC-LINKS: REQ-SND-751
export function progressed(parts: Part[], m: NativeStep): Part[] {
  const done = m.done ?? 0;
  return parts.map((p) => (p.record === m.record ? { ...p, done, state: done >= 1 ? "done" : "writing" } : p));
}
export const nativeUpdater: Updater = {
  id: "native",
  about: "The real update program runs against its reference unit in this computer's memory.",
  takesPackage: true,
  // TRLC-LINKS: REQ-SND-750, REQ-SND-751
  async run({ pkg, cut, on, stop }) {
    let parts = freshParts();
    stop.addEventListener("abort", () => void command("practice_update_stop"), { once: true });
    await command<void, NativeStep>("practice_update", { package: pkg && [...pkg], cut }, (m) => {
      parts = progressed(parts, m);
      on({ stage: m.stage, parts, line: m.line });
    });
  },
};
export const updater: Updater = isNative() ? nativeUpdater : webUpdater;
