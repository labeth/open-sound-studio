// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The test function of all browser tests. It keeps a trace of how the audio engine came up, and prints it
// with every test that fails: a silence is explained by the step that did not come.
import { test as base, type Page } from "@playwright/test";

/** The first words of the page have been read (src/ui/firstwords.tsx). */
const READ = ["first words", "2"] as const;
interface Traced {
  /** What happened, with its time in milliseconds since the page began. */
  audio: string[];
  /** The state of the audio device at this moment. */
  now: () => string;
}
type Global = typeof globalThis & { traced: Traced };

// TRLC-LINKS: REQ-SND-776
function follow(): void {
  const audio: string[] = [];
  const say = (what: string) => audio.push(`${Math.round(performance.now())} ms ${what}`);
  const once = new Set<string>();
  const first = (what: string) => {
    if (!once.has(what)) say(what);
    once.add(what);
  };
  let device: AudioContext | null = null;
  const now = () => (device ? `${device.state}, its clock at ${device.currentTime.toFixed(2)} s` : "no audio device");
  Object.assign(globalThis, { traced: { audio, now } });

  const add = AudioWorklet.prototype.addModule;
  AudioWorklet.prototype.addModule = async function (...a) {
    say("the engine's program is asked for");
    await add.apply(this, a);
    say("the engine's program is there");
  };
  const resume = AudioContext.prototype.resume;
  AudioContext.prototype.resume = async function () {
    say(`the device is told to run (${this.state})`);
    await resume.call(this);
    say("the device runs");
  };
  globalThis.AudioContext = class extends AudioContext {
    // TRLC-LINKS: REQ-SND-776
    constructor(o?: AudioContextOptions) {
      super(o);
      device = this;
      say(`a device is made (${this.state})`);
      this.addEventListener("statechange", () => say(`the device is ${this.state}`));
      this.addEventListener("error", () => say("the device has failed"));
    }
  };
  globalThis.AudioWorkletNode = class extends AudioWorkletNode {
    // TRLC-LINKS: REQ-SND-776
    constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
      super(...a);
      say("the engine is made");
      this.port.addEventListener("message", ({ data }) => {
        if (data.m === "error") say(`the engine says: ${data.text}`);
        else first("the first block is out");
        if (data.outPeak?.[0] > 0) first("the first sound is out");
      });
    }
  };
}
// TRLC-LINKS: REQ-SND-776
export async function traceOf(page: Page): Promise<string> {
  const read = () => {
    const { audio, now } = (globalThis as Global).traced;
    return [...audio, `now: ${now()}`].join("\n  ");
  };
  return page.evaluate(read).catch(() => "the page is gone");
}
export const test = base.extend({
  page: async ({ page }, use, info) => {
    await page.addInitScript(follow);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), READ); // (first.spec.ts has the rest)
    await use(page);
    if (info.status !== info.expectedStatus) console.log(`Audio of "${info.title}":\n  ${await traceOf(page)}`);
  },
});
