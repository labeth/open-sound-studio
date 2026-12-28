// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// An audio device of the browser with the preview engine on it.
import workletUrl from "./engine.worklet.ts?worker&url";

export interface Device {
  ctx: AudioContext;
  node: AudioWorkletNode;
  /** What is heard, and the input before the chain, for the scopes. */
  scope: AnalyserNode;
  scopeIn: AnalyserNode;
  out: GainNode;
}
const LOADING = 20_000; // milliseconds
const NOT_LOADED =
  "The part of the studio that makes the sound could not be loaded. Check the connection to the internet, then press Play again.";
/** A load that never ends is told like one that fails. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-786
async function loadEngine(ctx: AudioContext): Promise<void> {
  const loaded = ctx.audioWorklet.addModule(workletUrl).then(
    () => true,
    () => false,
  );
  if (await Promise.race([loaded, after(LOADING)])) return;
  void ctx.close();
  throw new Error(NOT_LOADED);
}
/** Only Firefox knows this rule of style. */
// TRLC-LINKS: REQ-SND-1002
function isFirefox(): boolean {
  return CSS.supports("-moz-appearance", "none");
}
/** How long after its time a sound leaves the computer, in seconds. Firefox works that out on the thread of the page,
 * waits for the sound driver while it holds a lock that the driver may want too, and then the page stands still for
 * ever. It is not asked: there the beat on the screen is early by what the driver takes. */
// TRLC-LINKS: REQ-SND-1002
export function latencyOf(ctx: AudioContext): number {
  return (isFirefox() ? 0 : ctx.outputLatency) || ctx.baseLatency;
}
/** False, after so many milliseconds. */
// TRLC-LINKS: REQ-SND-786
export function after(ms: number): Promise<boolean> {
  return new Promise((r) => setTimeout(r, ms, false));
}
// TRLC-LINKS: REQ-SND-701
export async function openDevice(): Promise<Device> {
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
  await loadEngine(ctx);
  const node = new AudioWorkletNode(ctx, "studio-engine", {
    numberOfInputs: 2, // (what is played, and what is only listened to)
    numberOfOutputs: 2,
    outputChannelCount: [2, 1],
    channelCount: 2,
  });
  const analyser = () =>
    new AnalyserNode(ctx, { fftSize: 8192, smoothingTimeConstant: 0.75, minDecibels: -100, maxDecibels: 0 });
  const [scope, scopeIn, out] = [analyser(), analyser(), new GainNode(ctx)];
  node.connect(scope, 0);
  node.connect(scopeIn, 1);
  node.connect(out, 0).connect(ctx.destination);
  return { ctx, node, scope, scopeIn, out };
}
/** Does the engine on it work, or come to work within so many milliseconds? It reports many times a second. The browser calls a device
 * running before it has asked for any sound, and the promise of one that failed is never kept. One that fails although
 * it was told to run does not come back. */
// TRLC-LINKS: REQ-SND-786
export function runs({ ctx, node }: Device, patience: number): Promise<boolean> {
  const works = new Promise<boolean>((r) => {
    node.port.addEventListener("message", () => r(true), { once: true });
  });
  ctx.resume().catch(() => {}); // (it is broken off when the device is closed)
  const fails = new Promise<boolean>((r) => {
    ctx.addEventListener("error", () => r(false), { once: true });
  });
  return Promise.race([works, fails, after(patience)]);
}
