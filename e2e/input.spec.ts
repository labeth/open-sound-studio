// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The player's input as a listener gets it: every sample as the device gave it, and none of it in the output.
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { build, type InlineConfig, type PreviewServer, preview } from "vite";
import type { engine as Engine } from "../src/audio/engine.ts";
import type { Heard } from "../src/audio/messages.ts";
import { browser, giveMicrophone, withMicrophone } from "./browsers.ts";
import { test } from "./trace.ts";

type Global = typeof globalThis & { engine: typeof Engine; told: Heard[] };
type Piece = { frame: number; samples: number[] };
const RATE = 48000;
const SECONDS = 4;
const TONES = [440, 1320]; // hertz: whole cycles in each piece
const [FAINT, LOUD] = [0.01, 0.4]; // of each tone
const HEARD = 0.05; // Firefox makes up a tone of 0.1 for its microphone
/** What the microphone of these tests hears: two tones, faint for two seconds and loud for two. */
const SOUND = Int16Array.from({ length: SECONDS * RATE }, tones);
const file = join(tmpdir(), `studio-input-${process.pid}.wav`);
const built = join(tmpdir(), `studio-listening-${process.pid}`);

// TRLC-LINKS: REQ-SND-790
function tones(_: unknown, i: number): number {
  const size = i < 2 * RATE ? FAINT : LOUD;
  return Math.round(32767 * size * TONES.reduce((sum, f) => sum + Math.sin((2 * Math.PI * f * i) / RATE), 0));
}
/** A WAV file with one channel of 16 bits. */
// TRLC-LINKS: REQ-SND-790
function wavFile(): Buffer {
  const b = Buffer.alloc(44 + SOUND.byteLength);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  [16, 0x10001, RATE, 2 * RATE, 0x100002].forEach((v, i) => b.writeUInt32LE(v, 16 + 4 * i));
  b.write("data", 36);
  b.writeUInt32LE(SOUND.byteLength, 40);
  Buffer.from(SOUND.buffer).copy(b, 44);
  return b;
}
writeFileSync(file, wavFile());
test.use(withMicrophone(`--use-file-for-fake-audio-capture=${file}`));
const site = {
  root: "e2e/listening",
  configFile: false,
  base: "./",
  logLevel: "error",
  build: { outDir: built, emptyOutDir: true, target: "es2022", assetsInlineLimit: 0 },
  worker: { format: "es" },
  preview: { host: "127.0.0.1", port: 0 },
} satisfies InlineConfig;
let server: PreviewServer;
test.beforeAll(async () => {
  await build(site);
  server = await preview(site);
});
test.afterAll(() => server.close());
/** Opens the page; whatever it is told is kept in `told`. */
// TRLC-LINKS: REQ-SND-790
async function openListening(page: Page): Promise<void> {
  await giveMicrophone(page);
  await page.goto(server.resolvedUrls!.local[0]);
  await page.waitForFunction(() => "engine" in globalThis);
  await page.evaluate(() => {
    const g = globalThis as Global;
    const { port1, port2 } = new MessageChannel();
    g.told = [];
    port1.onmessage = (e) => g.told.push(e.data);
    g.engine.listen(port2);
  });
}
/** The pieces that have come, once there are so many. */
// TRLC-LINKS: REQ-SND-790
async function pieces(page: Page, count: number): Promise<Piece[]> {
  await page.waitForFunction((n) => (globalThis as Global).told.filter((m) => m.m === "heard").length >= n, count);
  return page.evaluate(() =>
    (globalThis as Global).told.flatMap((m) => (m.m === "heard" ? [{ frame: m.frame, samples: [...m.samples] }] : [])),
  );
}
/** The sizes of the tones in a piece, and of all that is not the tones. */
// TRLC-LINKS: REQ-SND-790
function measure(x: number[]): { sizes: number[]; rest: number } {
  const mean = (f: (i: number) => number) => (2 * x.reduce((sum, v, i) => sum + v * f(i), 0)) / x.length;
  const parts = TONES.map((f) => {
    const w = (2 * Math.PI * f) / RATE;
    return { w, s: mean((i) => Math.sin(w * i)), c: mean((i) => Math.cos(w * i)) };
  });
  const rest = x.map(
    (v, i) => v - parts.reduce((sum, { w, s, c }) => sum + s * Math.sin(w * i) + c * Math.cos(w * i), 0),
  );
  return { sizes: parts.map(({ s, c }) => Math.hypot(s, c)), rest: Math.max(...rest.map(Math.abs)) };
}
/**
 * The browser's microphone runs at 44.1 kHz, so the browser converts: a straight line between two samples is wrong by
 * (2 pi f / 44100)^2 / 8 = 0.4 % of a tone at 1320 Hz, once for the file and once for the page. Hence 1 %.
 */
const CONVERTED = 0.01;
// TRLC-LINKS: REQ-SND-790
async function neitherLevelledNorCleaned({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  await page.evaluate(() => (globalThis as Global).engine.openInput(undefined, 0));
  const all = (await pieces(page, 100)).map((p) => measure(p.samples)); // 5 s: the faint and the loud
  for (const size of [FAINT, LOUD]) {
    const near = all.filter(({ sizes }) => sizes.every((s) => Math.abs(s / size - 1) < CONVERTED));
    // 35 of the 40 pieces of 2 s: the edges are between two pieces, and the input starts within one.
    expect(near.length, `pieces with tones of ${size}`).toBeGreaterThanOrEqual(35);
    expect(Math.max(...near.map(({ rest }) => rest / size))).toBeLessThan(2 * CONVERTED);
  }
}
// Only Chromium takes a file for its microphone.
test.describe("with a file for a microphone", () => {
  test.skip(browser !== "chromium", "this browser cannot take a file for its microphone");
  test("a steady tone keeps its size, faint and loud", neitherLevelledNorCleaned);
});

/** Without a conversion each sample is the same number: an input of 48 kHz that another audio program plays. */
// TRLC-LINKS: REQ-SND-790
async function sampleBySample({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  await page.evaluate(async () => {
    const ctx = new AudioContext({ sampleRate: 48000 });
    const noise = ctx.createBuffer(1, 48000, 48000);
    const x = noise.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = (i + 1) / 65536; // each value tells its place
    const [from, to] = [
      new AudioBufferSourceNode(ctx, { buffer: noise, loop: true }),
      ctx.createMediaStreamDestination(),
    ];
    from.connect(to);
    from.start();
    MediaDevices.prototype.getUserMedia = async () => to.stream;
    await (globalThis as Global).engine.openInput(undefined, 0);
  });
  const all = await pieces(page, 40);
  const good = all.filter(({ samples }) =>
    samples.every((v, i) => i === 0 || v * 65536 === ((samples[i - 1] * 65536) % 48000) + 1),
  );
  // Two audio programs of one browser can miss each other as they start, which leaves a gap in the first pieces.
  expect(good.length).toBeGreaterThanOrEqual(30);
}
test("without a conversion each sample is the same number", sampleBySample);

// TRLC-LINKS: REQ-SND-790
async function neverPlayed({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  const top = await page.evaluate(async () => {
    const { engine } = globalThis as Global;
    let [loudest, reports] = [0, 0];
    await engine.openInput(undefined, 0);
    await new Promise<void>((done) => {
      engine.onLevels = (l) => {
        loudest = Math.max(loudest, l.inPeak, ...l.outPeak);
        if (++reports > 150) done();
      };
    });
    return loudest;
  });
  const heard = (await pieces(page, 80)).map(({ samples }) => Math.max(...samples));
  expect(Math.max(...heard), "the input is not silent").toBeGreaterThan(HEARD);
  expect(top).toBe(0);
}
test("nothing of it is played", neverPlayed);

/** The browser says that it changes the sound, or has one channel, whatever it is asked for. */
// TRLC-LINKS: REQ-SND-790
async function refuses(page: Page, channel: number, says: MediaTrackSettings): Promise<string> {
  await openListening(page);
  return page.evaluate(
    async ([at, more]) => {
      const { getSettings } = MediaStreamTrack.prototype;
      MediaStreamTrack.prototype.getSettings = function () {
        return { ...getSettings.call(this), ...more };
      };
      const { engine } = globalThis as Global;
      return engine.openInput(undefined, at).then(
        () => "opened",
        (e: Error) => e.message,
      );
    },
    [channel, says] as const,
  );
}
for (const help of ["echoCancellation", "noiseSuppression", "autoGainControl", "voiceIsolation"] as const)
  test(`an input with ${help} is refused`, async ({ page }) => {
    expect(await refuses(page, 0, { [help]: true })).toMatch(/changes the sound of this input/);
  });
test("a channel that the input does not have is refused", async ({ page }) => {
  expect(await refuses(page, 1, { channelCount: 1 })).toBe("This audio input does not have that channel.");
});

/** The browser fires this when the device goes away, but not when the page itself stops the track. */
// TRLC-LINKS: REQ-SND-790
async function ends({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  await page.evaluate(async () => {
    const { mediaDevices } = navigator;
    const ask = mediaDevices.getUserMedia.bind(mediaDevices);
    const tracks: MediaStreamTrack[] = [];
    Object.assign(globalThis, { tracks });
    MediaDevices.prototype.getUserMedia = async (c) => {
      const stream = await ask(c);
      tracks.push(...stream.getAudioTracks());
      return stream;
    };
    const { engine } = globalThis as Global;
    await engine.openInput(undefined, 0);
    await engine.openInput(undefined, 0);
  });
  await pieces(page, 5);
  const endings = (which: number) =>
    page.evaluate(async (i) => {
      const g = globalThis as Global & { tracks: MediaStreamTrack[] };
      g.tracks[i].dispatchEvent(new Event("ended"));
      await new Promise((r) => setTimeout(r, 200));
      return { told: g.told.filter((m) => m.m === "ended").length, state: g.tracks[i].readyState };
    }, which);
  expect(await endings(0), "one that is no longer listened to").toEqual({ told: 0, state: "ended" });
  expect(await endings(1)).toEqual({ told: 1, state: "ended" });
}
test("the end of the input is told", ends);

/** Frames count from 0 on a new device: the listener is told before the first of them, and hears on. */
// TRLC-LINKS: REQ-SND-786, REQ-SND-790
async function newDevice({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  await page.evaluate(async () => {
    const { engine } = globalThis as Global;
    await engine.openInput(undefined, 0);
    engine.phrase({ t: "audio", left: new Float32Array(48000), right: null });
    engine.send({ m: "play", on: true });
  });
  await pieces(page, 20);
  const before = await page.evaluate(async () => {
    const { engine, told } = globalThis as Global;
    const n = told.length;
    const { ctx } = engine.device!;
    ctx.resume = () => new Promise(() => {}); // as one that fails does
    await ctx.suspend();
    return n;
  });
  await page.waitForFunction(
    (n) => (globalThis as Global).told.slice(n).filter((m) => m.m === "heard").length > 5,
    before,
  );
  const told = await page.evaluate(() =>
    (globalThis as Global).told.map((m) => ({ m: m.m, frame: "frame" in m ? m.frame : -1 })),
  );
  const clocks = told.flatMap(({ m }, i) => (m === "clock" ? [i] : []));
  expect(clocks[0]).toBe(0);
  expect(clocks).toHaveLength(2);
  const after = told.slice(clocks[1] + 1);
  expect(after.find(({ m }) => m === "backing")!.frame).toBeLessThan(RATE);
  expect(after.find(({ m }) => m === "heard")!.frame).toBeLessThan(RATE);
}
test("a new audio device begins a new count and goes on listening", newDevice);

/** Clicks of a backing, heard by their frames: beat and frame belong together. */
// TRLC-LINKS: REQ-SND-790
async function tellsTheBacking({ page }: { page: Page }): Promise<void> {
  await openListening(page);
  const { told, clock } = await page.evaluate(async () => {
    const g = globalThis as Global;
    await g.engine.start();
    g.engine.send({ m: "tempo", bpm: 120 });
    g.engine.phrase({ t: "audio", left: new Float32Array(24000), right: null });
    g.engine.send({ m: "play", on: true });
    await new Promise((r) => setTimeout(r, 1200));
    g.engine.send({ m: "play", on: false });
    await new Promise((r) => setTimeout(r, 300));
    return { told: g.told.flatMap((m) => (m.m === "backing" ? [m] : [])), clock: g.engine.clock! };
  });
  // (A device that skips frames as it starts is told of at a beat above 0; the turn counts from the last.)
  const turn = told.findIndex((m, i) => i > 0 && m.beat === 0);
  const last = told[turn - 1];
  expect(told[0]).toMatchObject({ beat: 0, bpm: 120 });
  expect(told[turn]).toEqual({ m: "backing", frame: last.frame + 24000 * (1 - last.beat), beat: 0, bpm: 120 });
  expect(told.at(-1)).toMatchObject({ bpm: 0 });
  expect(clock.currentTime).toBeGreaterThan(told.at(-1)!.frame / RATE);
  expect(clock.outputLatency).toBeGreaterThanOrEqual(0);
}
test("the turns of the backing are told by the frame", tellsTheBacking);
