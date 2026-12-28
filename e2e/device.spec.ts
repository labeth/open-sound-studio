// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A sound output that fails: at the start, while a sound plays, for good, and without a word.
import { expect, type Page } from "@playwright/test";
import { type Args, beginKind, expectSound, find, open } from "./helpers.ts";
import { test } from "./trace.ts";

type Global = typeof globalThis & { made: AudioContext[]; failing: number };
/** The first `failing` devices of the page fail as one of the browser does: suspended, and never to run; the promise
 * that they will is broken when they are closed. With `says` they call themselves running all the same. */
// TRLC-LINKS: REQ-SND-786
async function devicesFail(page: Page, failing: number, says = false): Promise<void> {
  await page.addInitScript(
    ({ n, lies }) => {
      const g = globalThis as Global;
      Object.assign(g, { made: [], failing: n });
      const fails = (c: AudioContext) => g.made.indexOf(c) < g.failing;
      const { resume, suspend, close } = AudioContext.prototype;
      const waiting = new Map<AudioContext, (e: unknown) => void>();
      AudioContext.prototype.resume = function () {
        return fails(this) ? new Promise((_, no) => waiting.set(this, no)) : resume.call(this);
      };
      AudioContext.prototype.close = function () {
        waiting.get(this)?.(new DOMException("The context is closed", "InvalidStateError"));
        return close.call(this);
      };
      globalThis.AudioContext = class extends AudioContext {
        // TRLC-LINKS: REQ-SND-786
        constructor(o?: AudioContextOptions) {
          super(o);
          g.made.push(this);
          if (fails(this)) void suspend.call(this);
          if (fails(this) && lies) Object.defineProperty(this, "state", { value: "running" });
        }
      };
    },
    { n: failing, lies: says },
  );
}
const made = (page: Page) => page.evaluate(() => (globalThis as Global).made.length);
// TRLC-LINKS: REQ-SND-786
async function choose(page: Page, name: string): Promise<void> {
  await open(page);
  await (await find(page, name)).locator(".who").click();
}

// TRLC-LINKS: REQ-SND-786
async function firstDeviceFails({ page }: Args): Promise<void> {
  await devicesFail(page, 1);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  expect(await made(page)).toBe(2);
}
test("a sound plays although the first device failed", firstDeviceFails);

// TRLC-LINKS: REQ-SND-786
async function saysItRuns({ page }: Args): Promise<void> {
  await devicesFail(page, 1, true);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  expect(await made(page)).toBe(2);
}
test("a device that says it runs and asks for no sound is replaced", saysItRuns);

// TRLC-LINKS: REQ-SND-786
async function failsWhilePlaying({ page }: Args): Promise<void> {
  await devicesFail(page, 0);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.evaluate(async () => {
    const g = globalThis as Global;
    g.failing = 1;
    await g.made[0].suspend();
  });
  await expect.poll(() => made(page)).toBe(2);
  await expect.poll(() => page.evaluate(() => (globalThis as Global).made[0].state)).toBe("closed");
  await expectSound(page, true);
  await expect(page.locator(".what")).toContainText("Playing");
}
test("a sound plays on when its device fails", failsWhilePlaying);

// TRLC-LINKS: REQ-SND-786
async function stopsWithoutAWord({ page }: Args): Promise<void> {
  await devicesFail(page, 0);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.evaluate(async () => {
    const g = globalThis as Global;
    g.failing = 1;
    Object.defineProperty(g.made[0], "state", { value: "running" });
    await g.made[0].suspend();
  });
  await expect.poll(() => made(page)).toBe(2);
  await expectSound(page, true);
}
test("a sound plays on when its device stops and still says that it runs", stopsWithoutAWord);

// TRLC-LINKS: REQ-SND-755, REQ-SND-786
async function noDeviceRuns({ page }: Args): Promise<void> {
  await devicesFail(page, 2);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByText("The sound output of this computer does not start. Check it, then press Play again."),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("no device that runs is told in plain words, and Play tries again", noDeviceRuns);

/** The engine of the first `n` devices never says or plays anything, as after an error of the audio device. */
// TRLC-LINKS: REQ-SND-786
async function enginesAreMute(page: Page, n: number): Promise<void> {
  await page.addInitScript((mute) => {
    let count = 0;
    globalThis.AudioWorkletNode = class extends AudioWorkletNode {
      // TRLC-LINKS: REQ-SND-786
      constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...a);
        if (count++ < mute) this.port.postMessage = () => {};
      }
    };
  }, n);
}
// TRLC-LINKS: REQ-SND-786
async function startsByItself({ page }: Args): Promise<void> {
  await enginesAreMute(page, 1);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText("No sound came out. The sound output was started again.")).toBeVisible({
    timeout: 10_000,
  });
  await expectSound(page, true);
  await expect(page.locator(".what")).toContainText("Playing");
}
test("a sound that plays and is not heard is started again by the studio", startsByItself);
// TRLC-LINKS: REQ-SND-786
async function silenceIsTold({ page }: Args): Promise<void> {
  await enginesAreMute(page, 2);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const again = page.getByRole("button", { name: "No sound. Try again" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  await again.click();
  await expectSound(page, true);
  await expect(again).toBeHidden();
  await expect(page.locator(".what")).toContainText("Playing");
}
test("a sound that is still not heard then says so, and starts again when asked", silenceIsTold);

/** Every device needs so long to begin, as on a computer that is busy. */
// TRLC-LINKS: REQ-SND-786
async function devicesAreSlow(page: Page, ms: number): Promise<void> {
  await page.addInitScript((slow) => {
    const { resume, suspend } = AudioContext.prototype;
    const made = new WeakMap<AudioContext, number>();
    AudioContext.prototype.resume = async function () {
      const left = (made.get(this) ?? 0) + slow - performance.now();
      await new Promise((r) => setTimeout(r, Math.max(0, left)));
      return resume.call(this);
    };
    globalThis.AudioContext = class extends AudioContext {
      // TRLC-LINKS: REQ-SND-786
      constructor(o?: AudioContextOptions) {
        super(o);
        made.set(this, performance.now());
        void suspend.call(this);
      }
    };
  }, ms);
}
// TRLC-LINKS: REQ-SND-786
async function slowDevicePlays({ page }: Args): Promise<void> {
  await devicesAreSlow(page, 4000);
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".what")).toContainText("Starting the sound…");
  await expectSound(page, true);
  await expect(page.locator(".what")).toContainText("Playing");
}
test("a sound plays although every device needs four seconds to begin", slowDevicePlays);
// TRLC-LINKS: REQ-SND-786
async function fourDevicesBreak({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    const { resume, suspend } = AudioContext.prototype;
    const broken = new Set<AudioContext>();
    let count = 0;
    AudioContext.prototype.resume = function () {
      if (!broken.has(this)) return resume.call(this);
      setTimeout(() => this.dispatchEvent(new Event("error")), 20);
      return new Promise(() => {});
    };
    globalThis.AudioContext = class extends AudioContext {
      // TRLC-LINKS: REQ-SND-786
      constructor(o?: AudioContextOptions) {
        super(o);
        if (count++ >= 4) return;
        broken.add(this);
        void suspend.call(this);
      }
    };
  });
  await choose(page, "tape echo");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("a sound plays although four devices fail one after the other", fourDevicesBreak);
// TRLC-LINKS: REQ-SND-786
async function engineNeverLoads({ page }: Args): Promise<void> {
  await page.addInitScript(() => {
    const { addModule } = AudioWorklet.prototype;
    let first = true;
    AudioWorklet.prototype.addModule = function (url) {
      const lost = first;
      first = false;
      return lost ? new Promise(() => {}) : addModule.call(this, url);
    };
  });
  await choose(page, "tape echo");
  const play = page.getByRole("button", { name: "Play", exact: true });
  await play.click();
  const told = page.getByText("The part of the studio that makes the sound could not be loaded.");
  await expect(told).toBeVisible({ timeout: 30_000 });
  await play.click();
  await expectSound(page, true);
}
test("a load of the sound engine that never ends is told, and Play tries again", engineNeverLoads);
// TRLC-LINKS: REQ-SND-786
async function handsMayRest({ page }: Args): Promise<void> {
  await choose(page, "Marimba");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
  await page.getByRole("combobox", { name: "Source" }).selectOption("Keyboard only");
  await expectSound(page, false);
  await page.waitForTimeout(6000); // (longer than the studio waits for a sound)
  await expect(page.locator(".what")).toContainText("Playing");
}
test("a silence between the player's own notes is right", handsMayRest);

/** Holds the Faust compiler back until it is let go. */
// TRLC-LINKS: REQ-SND-786
async function compilerWaits(page: Page): Promise<() => void> {
  let go = () => {};
  const held = new Promise<void>((done) => {
    go = done;
  });
  await page.route("**/faust/*.wasm", async (r) => {
    await held;
    await r.continue();
  });
  return go;
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-719, REQ-SND-786
async function playBeforeTheFirstCompile({ page }: Args): Promise<void> {
  const go = await compilerWaits(page);
  await open(page, "create");
  await beginKind(page, "Drive");
  const play = page.getByRole("button", { name: "Play", exact: true });
  await expect(play).toBeEnabled();
  await play.click();
  await expect(page.locator(".what")).not.toContainText("Playing");
  go();
  await expectSound(page, true);
  await expect(page.locator(".what")).toContainText("Playing");
}
test("Play before the first compile is ready plays when it is", playBeforeTheFirstCompile);
// TRLC-LINKS: REQ-SND-701, REQ-SND-719, REQ-SND-786
async function playAtOnce({ page }: Args): Promise<void> {
  await open(page, "create");
  await beginKind(page, "Drive");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expectSound(page, true);
}
test("Play right after a new sound was opened is heard", playAtOnce);
/** The page listens to the keys and plays nothing by itself, so nothing else looks after the device. */
// TRLC-LINKS: REQ-SND-786
async function failsBetweenTwoKeys({ page }: Args): Promise<void> {
  await devicesFail(page, 0);
  await open(page, "create");
  await beginKind(page, "Synth");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Keyboard" }).click();
  await page.locator('[data-note="60"]').hover();
  await page.mouse.down();
  await expectSound(page, true);
  await page.mouse.up();
  await expect(page.locator(".what")).not.toContainText("Playing");
  await page.evaluate(async () => {
    const g = globalThis as Global;
    g.failing = 1;
    await g.made[0].suspend();
  });
  await expect.poll(() => made(page), { message: "a new device is made before the next key" }).toBe(2);
  await page.mouse.down();
  await expectSound(page, true);
  await page.mouse.up();
}
test("a device that fails while only the keys are played is replaced", failsBetweenTwoKeys);
