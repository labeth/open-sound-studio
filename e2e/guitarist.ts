// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A guitarist for the tests: sound that comes in through the browser's audio input in real time, together with the
// clicks of the studio. The page is not touched for it: only the browser's question for the microphone is answered
// with this sound, and the messages of the engine say when a click is.
import type { Page } from "@playwright/test";
import type { Told } from "../src/lib/practice/listener.ts";

type Clicked = { frame: number; beat: number; bpm: number };
interface Player {
  /** Plays samples at 48 kHz so that sample 0 is at the next first beat of the backing, or at once. */
  play(url: string, when: "with the clicks" | "now"): Promise<void>;
  stop(): void;
  /** What the page's own listener said of it, but for the levels and beats. */
  told: Told[];
}
type Global = typeof globalThis & { guitarist: Player };

// TRLC-LINKS: REQ-SND-919
function sitDown(): void {
  const Plain = AudioContext;
  let device: AudioContext | null = null;
  // The page asks for the microphone in its own time; who plays before that waits.
  let heardBy: (out: MediaStreamAudioDestinationNode) => void;
  let asked = new Promise<MediaStreamAudioDestinationNode>((done) => (heardBy = done));
  let source: AudioBufferSourceNode | null = null;
  let waiting: ((c: Clicked) => void) | null = null;
  globalThis.AudioContext = class extends Plain {
    // TRLC-LINKS: REQ-SND-919
    constructor(o?: AudioContextOptions) {
      super(o);
      device = this;
    }
  };
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (this: MessagePort, ...a: [unknown, ...unknown[]]) {
    const m = a[0] as { m?: string } & Clicked;
    if (m?.m === "backing" && m.bpm > 0 && waiting) {
      waiting(m);
      waiting = null;
    }
    post.apply(this, a as Parameters<typeof post>);
  } as typeof post;
  // (on the kind: WebKit forgets what is set on the object itself)
  MediaDevices.prototype.getUserMedia = async () => {
    // On the clock of the studio's own device: with two of them a busy computer would tear holes into the sound.
    const out = device!.createMediaStreamDestination();
    heardBy(out);
    asked = Promise.resolve(out);
    return out.stream;
  };
  const Hands = Worker;
  globalThis.Worker = class extends Hands {
    // TRLC-LINKS: REQ-SND-919
    constructor(url: string | URL, o?: WorkerOptions) {
      super(url, o);
      this.addEventListener("message", ({ data }: MessageEvent<Told>) => {
        if (["mark", "offset", "strums", "tuned"].includes(data?.m)) guitarist.told.push(data);
      });
    }
  };
  const guitarist: Player = {
    told: [],
    // TRLC-LINKS: REQ-SND-919
    async play(url, when) {
      const x = new Float32Array(await (await fetch(url)).arrayBuffer());
      const buffer = device!.createBuffer(1, x.length, 48000);
      buffer.copyToChannel(x, 0);
      source = new AudioBufferSourceNode(device!, { buffer });
      source.connect(await asked);
      const start = (c: Clicked | null) => {
        const now = device!.currentTime;
        const at = c ? c.frame / 48000 - (c.beat * 60) / c.bpm : now;
        source!.start(Math.max(now, at), Math.max(0, now - at));
      };
      if (when === "now") start(null);
      else waiting = start;
    },
    // TRLC-LINKS: REQ-SND-919
    stop() {
      waiting = null;
      source?.stop();
    },
  };
  Object.assign(globalThis, { guitarist });
}
/** Before the page opens. */
// TRLC-LINKS: REQ-SND-919
export async function invite(page: Page): Promise<void> {
  await page.addInitScript(sitDown);
}
let count = 0;
/** Hands the guitarist something to play; with the clicks it begins with the first of them. */
// TRLC-LINKS: REQ-SND-919
export async function play(page: Page, x: Float32Array, when: "with the clicks" | "now"): Promise<void> {
  const name = `sound-${count++}.f32`;
  await page.route(`**/${name}`, (r) => r.fulfill({ body: Buffer.from(x.buffer, x.byteOffset, x.byteLength) }));
  await page.evaluate(([n, w]) => (globalThis as Global).guitarist.play(`./${n}`, w as "now"), [name, when]);
}
// TRLC-LINKS: REQ-SND-919
export async function hush(page: Page): Promise<void> {
  await page.evaluate(() => (globalThis as Global).guitarist.stop());
}

/** What the page's listener has said since the last time this was asked. */
// TRLC-LINKS: REQ-SND-919
export function said(page: Page): Promise<Told[]> {
  return page.evaluate(() => (globalThis as Global).guitarist.told.splice(0));
}

const RATE = 48000;
const hertz = (note: number): number => 440 * 2 ** ((note - 69) / 12);
/** A string that this file makes itself: partials that fade, the high ones first. */
// TRLC-LINKS: REQ-SND-919
export function pluck(x: Float32Array, note: number, at: number): void {
  for (let k = 1; k <= 12; k++) {
    const w = (2 * Math.PI * hertz(note) * k * Math.sqrt(1 + 6e-5 * k * k)) / RATE;
    if (w > 0.7) break;
    const size = (0.06 * Math.abs(Math.sin(k * 0.63))) / k;
    for (let i = Math.round(at * RATE); i < x.length; i++) {
      const t = i - at * RATE;
      x[i] += size * Math.exp((-t / RATE) * (0.8 + 0.4 * k)) * Math.sin(w * t + k * k);
    }
  }
}
// TRLC-LINKS: REQ-SND-919
export function notes(seconds: number, ...all: [at: number, note: number][]): Float32Array {
  const x = new Float32Array(Math.round(seconds * RATE)).map((_, i) => 1e-5 * Math.sin(i * i));
  for (const [at, note] of all) pluck(x, note, at);
  return x;
}
const E_MINOR = [40, 47, 52, 55, 59, 64];
const STRING = 0.006; // seconds from one string to the next
/** One strum of E minor that crosses the strings one after the other. */
// TRLC-LINKS: REQ-SND-974
function strum(up: boolean): Float32Array {
  const order = up ? E_MINOR.toReversed() : E_MINOR;
  return notes(1.5, ...order.map((note, i): [number, number] => [i * STRING, note]));
}
/** Four rounds of the pattern Campfire after one bar of clicks, each strum stopped by the next. */
// TRLC-LINKS: REQ-SND-974
export function campfire(bpm: number, late: number): Float32Array {
  const [down, up] = [strum(false), strum(true)];
  const eighth = 30 / bpm;
  const x = new Float32Array(Math.round((40 * eighth + 1) * RATE));
  for (let i = 0; i < 32; i++) {
    const way = "D-DU-UDU"[i % 8];
    if (way === "-") continue;
    // The beat of a strum is its middle.
    const at = Math.round(((8 + i) * eighth + late - 2.5 * STRING) * RATE);
    x.fill(0, at);
    x.set((way === "U" ? up : down).subarray(0, x.length - at), at);
  }
  return x;
}
