// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page's side of the preview engine. Created on the first user gesture that asks for sound.

import { after, type Device, latencyOf, openDevice, runs } from "./device.ts";
import { EngineMemory } from "./memory.ts";
import type { FromEngine, Heard, Levels, Phrase, PlayedPart, Side, SlotSpec, ToEngine } from "./messages.ts";
import type { NoteEvent } from "./voices.ts";

interface Plug {
  stream: MediaStream;
  src: MediaStreamAudioSourceNode;
}
const PLAYED = 0;
const LISTENED = 1;
/** What browsers do to an input for the sake of speech. */
const AS_IT_COMES = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  voiceIsolation: false,
};
const CHANGED = "The browser or the computer changes the sound of this input, so it cannot be listened to exactly.";
const NO_CHANNEL = "This audio input does not have that channel.";
const NO_DEVICE = "The sound output of this computer does not start. Check it, then press Play again.";
/** How long a device may take to begin, in milliseconds. One that keeps silent is replaced soon; on a computer that is
 * busy every device is slow, so the one in its place gets more time. */
const PATIENCE = { first: 2000, second: 10_000 };
/** Devices that fail at once are replaced for so long, with this pause between them. */
const TRIES = { until: 10_000, pause: 300 };
class Engine {
  device: Device | null = null;
  private starting: Promise<void> | null = null;
  private readonly told = new EngineMemory();
  /** What is plugged into each input of the engine: the one that is played, and the one that is only listened to. */
  private readonly plugged: (Plug | null)[] = [null, null];
  private listener: MessagePort | null = null;
  private volume = 0.7;
  onLevels: (l: Levels) => void = () => {};
  onError: (text: string, side: Side) => void = () => {};

  // TRLC-LINKS: REQ-SND-701, REQ-SND-786
  get running(): boolean {
    return this.device?.ctx.state === "running";
  }
  // TRLC-LINKS: REQ-SND-701
  start(): Promise<void> {
    return this.once(() => this.run());
  }
  /** Takes a new device although the old one seems to run. */
  // TRLC-LINKS: REQ-SND-786
  renew(): Promise<void> {
    return this.once(async () => {
      await this.boot();
      await this.run();
    });
  }
  /** Who asks while a device starts waits for the same one. */
  // TRLC-LINKS: REQ-SND-701
  private once(work: () => Promise<void>): Promise<void> {
    this.starting ??= work().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }
  /** A device that does not come to run is replaced. */
  // TRLC-LINKS: REQ-SND-701, REQ-SND-786
  private async run(): Promise<void> {
    if (await runs(this.device ?? (await this.boot()), PATIENCE.first)) return;
    const until = performance.now() + TRIES.until;
    while (!(await runs(await this.boot(), PATIENCE.second))) {
      if (performance.now() > until) throw new Error(NO_DEVICE);
      await after(TRIES.pause);
    }
  }
  /** A device in the place of the old one, told all that the old one was told. */
  // TRLC-LINKS: REQ-SND-701, REQ-SND-786
  private async boot(): Promise<Device> {
    const device = await openDevice();
    const { ctx, node, out } = device;
    node.port.onmessage = (e: MessageEvent<FromEngine>) => this.from(device, e.data);
    out.gain.value = this.volume ** 2;
    for (const m of this.told.all()) node.port.postMessage(m);
    void this.device?.ctx.close();
    this.device = device;
    this.listener?.postMessage({ m: "clock" } satisfies Heard);
    this.plugged.forEach((p, at) => p && this.plug(at, p.stream));
    ctx.onstatechange = () => this.lost(device);
    return device;
  }
  /** Nothing is taken from a device that was replaced: its frames are of another count. */
  // TRLC-LINKS: REQ-SND-714, REQ-SND-716, REQ-SND-790
  private from(device: Device, m: FromEngine): void {
    if (device !== this.device) return;
    if (m.m === "levels") this.onLevels(m);
    else if (m.m === "error") this.onError(m.text, m.side);
    else this.listener?.postMessage(m);
  }
  /** The page never suspends a device: one that is suspended has failed. While nothing plays and the page only
   * listens, nothing else notices it. */
  // TRLC-LINKS: REQ-SND-786
  private lost(device: Device): void {
    if (device !== this.device || device.ctx.state !== "suspended") return;
    this.start().catch((e: Error) => this.onError(e.message, 0));
  }
  // TRLC-LINKS: REQ-SND-701
  send(m: ToEngine): void {
    this.told.keep(m);
    this.device?.node.port.postMessage(m);
  }
  // TRLC-LINKS: REQ-SND-714
  setVolume(v: number): void {
    this.volume = v;
    const { device } = this;
    device?.out.gain.setTargetAtTime(v ** 2, device.ctx.currentTime, 0.015);
  }
  // TRLC-LINKS: REQ-SND-701, REQ-SND-715
  chain(side: Side, mods: SlotSpec[], played?: PlayedPart): void {
    this.send({ m: "chain", side, mods, played });
  }
  /** A sound that was stopped begins anew, with nothing left of what it held. */
  // TRLC-LINKS: REQ-SND-789
  again(): void {
    for (const m of this.told.chains()) this.device?.node.port.postMessage(m);
  }
  // TRLC-LINKS: REQ-SND-711
  phrase(p: Phrase | null): void {
    this.send({ m: "phrase", phrase: p });
  }
  // TRLC-LINKS: REQ-SND-713
  note(e: NoteEvent): void {
    this.send({ m: "note", e });
  }

  // TRLC-LINKS: REQ-SND-712
  async openLive(deviceId?: string): Promise<void> {
    await this.start();
    const stream = await streamOf(deviceId, 2);
    this.closeLive(); // (after the wait, so that of two calls only the last stays open)
    this.plug(PLAYED, stream);
    this.send({ m: "live", on: true });
  }
  // TRLC-LINKS: REQ-SND-712
  private plug(at: number, stream: MediaStream): void {
    const { ctx, node } = this.device!;
    const src = ctx.createMediaStreamSource(stream);
    src.connect(node, 0, at);
    this.plugged[at] = { stream, src };
  }
  // TRLC-LINKS: REQ-SND-712, REQ-SND-790
  private unplug(at: number): void {
    const plug = this.plugged[at];
    plug?.src.disconnect();
    plug?.stream.getTracks().forEach((t) => t.stop());
    this.plugged[at] = null;
  }
  // TRLC-LINKS: REQ-SND-712
  closeLive(): void {
    this.unplug(PLAYED);
    this.send({ m: "live", on: false });
  }
  /** Listens to one channel of an input, counted from 0, and never plays it. */
  // TRLC-LINKS: REQ-SND-790
  async openInput(deviceId: string | undefined, channel: number): Promise<void> {
    await this.start();
    const stream = await streamOf(deviceId, channel + 1);
    const fault = faultOf(stream, channel);
    if (fault) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(fault);
    }
    this.closeInput();
    this.plug(LISTENED, stream);
    stream.getAudioTracks()[0].onended = () => this.ended(stream);
    this.send({ m: "input", channel });
  }
  // TRLC-LINKS: REQ-SND-790
  private ended(stream: MediaStream): void {
    if (this.plugged[LISTENED]?.stream !== stream) return; // (another one was opened since)
    this.closeInput();
    this.listener?.postMessage({ m: "ended" } satisfies Heard);
  }
  // TRLC-LINKS: REQ-SND-790
  closeInput(): void {
    this.unplug(LISTENED);
    this.send({ m: "input", channel: null });
  }
  /** From now on this port is told what is heard and where the backing is (the messages of `Heard`). */
  // TRLC-LINKS: REQ-SND-790
  listen(port: MessagePort): void {
    this.listener = port;
    if (this.device) port.postMessage({ m: "clock" } satisfies Heard);
    this.send({ m: "listen" });
  }
  /** The audio device's own time, and how long after it a sound leaves the computer, in seconds. */
  // TRLC-LINKS: REQ-SND-790
  get clock(): { currentTime: number; outputLatency: number } | null {
    if (!this.device) return null;
    const { ctx } = this.device;
    return { currentTime: ctx.currentTime, outputLatency: latencyOf(ctx) };
  }
  // TRLC-LINKS: REQ-SND-712
  async decode(file: Blob): Promise<Phrase> {
    await this.start();
    const buf = await this.device!.ctx.decodeAudioData(await file.arrayBuffer());
    const max = Math.min(buf.length, 60 * 48000);
    return {
      t: "audio",
      left: buf.getChannelData(0).slice(0, max),
      right: buf.numberOfChannels > 1 ? buf.getChannelData(1).slice(0, max) : null,
    };
  }
}
/** An input as it is: a browser's help for speech would ruin an instrument. */
// TRLC-LINKS: REQ-SND-712, REQ-SND-790
function streamOf(deviceId: string | undefined, channels: number): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId === undefined ? undefined : { exact: deviceId },
      ...AS_IT_COMES,
      channelCount: { ideal: channels },
    },
  });
}
/** Why this input cannot be listened to, as far as the browser says it. */
// TRLC-LINKS: REQ-SND-790
function faultOf(stream: MediaStream, channel: number): string | null {
  const s = stream.getAudioTracks()[0].getSettings();
  const on = new Map(Object.entries(s));
  if (Object.keys(AS_IT_COMES).some((help) => on.get(help))) return CHANGED;
  return (s.channelCount ?? channel + 1) > channel ? null : NO_CHANNEL;
}
export const engine = new Engine();
