// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The live preview engine: phrase player, two chains for A/B, meters.
import { Chain, gainsOf, ModuleNode } from "./dsp.ts";
import type { Fault } from "./guard.ts";
import { Backing, RawInput } from "./hearing.ts";
import { BLOCK } from "./instance.ts";
import type { FromEngine, SlotSpec, ToEngine } from "./messages.ts";
import { Mixer } from "./mixer.ts";
import { Player } from "./player.ts";
import { type NoteEvent, stereo } from "./voices.ts";

declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, p: unknown): void;

const REPORT = Math.round(sampleRate / BLOCK / 30);
const STOPPED = "This sound got out of control and was stopped.";
const REASON: Record<Fault, string> = {
  loud: `${STOPPED} It grew far over full scale. In a sound of your own, look for a feedback that adds more than it loses.`,
  held: "This sound was much too loud and was stopped. It stayed at full level without a pause. In a sound of your own, turn its output down.",
  numbers: `${STOPPED} It made values that are not numbers. In a sound of your own, look for a division by zero or a filter that is not stable.`,
};
const TOO_SLOW =
  "This computer is too slow, or too busy, to play this in the preview. That says nothing about the unit.";
/** The share of the time from which on the sound breaks up. */
const FULL = 0.95;
const SECOND = 1000;
type Of<M extends ToEngine["m"]> = Extract<ToEngine, { m: M }>;

// TRLC-LINKS: REQ-SND-701
function nodesOf(mods: SlotSpec[]): ModuleNode[] {
  return mods.map((s) => Object.assign(new ModuleNode(s.spec, sampleRate, s), { on: s.on }));
}

class Engine extends AudioWorkletProcessor {
  private readonly mixer = new Mixer([new Chain([]), new Chain([])]);
  private readonly player = new Player();
  private readonly raw = new RawInput((m) => this.post(m));
  private readonly backing = new Backing(this.player, (m) => this.post(m));
  private playing = false;
  private live = false;
  private bpm = 120;
  private count = 0;
  private inPeak = 0;
  /** Milliseconds that the engine has worked since `since`: the clock is coarse, but right in the mean. */
  private work = 0;
  private since = Date.now();
  private readonly input = stereo();
  private readonly output = stereo();

  // TRLC-LINKS: REQ-SND-701
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<ToEngine>) => this.message(e.data);
  }
  // TRLC-LINKS: REQ-SND-714
  private post(m: FromEngine): void {
    this.port.postMessage(m);
  }

  private readonly handlers: { [M in ToEngine["m"]]: (m: Of<M>) => void } = {
    chain: (m) => this.load(m),
    side: (m) => (this.mixer.side = m.side),
    param: (m) => this.mixer.chains[m.side].nodes[m.node]?.setParam(m.i, m.v),
    on: (m) => {
      const n = this.mixer.chains[m.side].nodes[m.node];
      if (n) n.on = m.on;
    },
    strip: (m) => this.mixer.setStrip(m.strip),
    note: (m) => this.event(m.e),
    phrase: (m) => {
      this.player.load(m.phrase);
      this.backing.change();
      this.event({ t: "panic" });
    },
    play: (m) => {
      if (m.on && !this.playing) this.mixer.begin();
      this.playing = m.on;
      this.player.rewind();
      this.backing.change();
      if (!m.on) this.event({ t: "panic" });
    },
    bypass: (m) => (this.mixer.dry = m.on),
    match: (m) => (this.mixer.match = m.on),
    tempo: (m) => {
      this.bpm = m.bpm;
      this.backing.change();
      for (const c of this.mixer.chains) c.tempo(m.bpm);
    },
    live: (m) => (this.live = m.on),
    input: (m) => this.raw.open(m.channel),
    listen: () => this.backing.change(),
  };
  // TRLC-LINKS: REQ-SND-701
  private message<M extends ToEngine["m"]>(m: Of<M>): void {
    this.handlers[m.m as M](m);
  }
  // TRLC-LINKS: REQ-SND-701
  private load({ side, mods, played }: Of<"chain">): void {
    try {
      const other = played && { chain: new Chain(nodesOf(played.mods)), gain: gainsOf(played.strip) };
      const c = new Chain(nodesOf(mods), other);
      c.tempo(this.bpm);
      this.mixer.replace(side, c);
      if (side === 0) this.mixer.guard.open();
    } catch (e) {
      this.post({ m: "error", side, text: e instanceof Error ? e.message : String(e) });
    }
  }
  // TRLC-LINKS: REQ-SND-709
  private event(e: NoteEvent): void {
    this.mixer.event(e);
  }

  // TRLC-LINKS: REQ-SND-708
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const start = Date.now();
    this.raw.take(currentFrame, inputs[1]);
    this.blocks(inputs, outputs);
    this.work += Date.now() - start;
    if (start - this.since >= SECOND) this.keepsUp(start);
    return true;
  }
  /** Rather silence with a reason than a sound in pieces. */
  // TRLC-LINKS: REQ-SND-784
  private keepsUp(now: number): void {
    const share = this.work / (now - this.since);
    this.work = 0;
    this.since = now;
    if (share > FULL && !this.mixer.guard.silent) this.stop(TOO_SLOW);
  }
  // TRLC-LINKS: REQ-SND-708
  private blocks(inputs: Float32Array[][], outputs: Float32Array[][]): void {
    const [[l, r], dry] = outputs;
    for (let at = 0; at < l.length; at += BLOCK) {
      this.source(inputs[0], at);
      const fault = this.mixer.block(this.input, this.output);
      if (fault) this.stop(REASON[fault]);
      l.set(this.output.l, at);
      r?.set(this.output.r, at);
      dry?.[0].set(this.input.l, at);
      if (++this.count >= REPORT) this.report();
    }
  }
  /** The input block: live input and phrase. */
  // TRLC-LINKS: REQ-SND-711, REQ-SND-712
  private source(ext: Float32Array[], at: number): void {
    const { l, r } = this.input;
    l.fill(0);
    r.fill(0);
    if (this.live && ext[0]) {
      l.set(ext[0].subarray(at, at + BLOCK));
      r.set((ext[1] ?? ext[0]).subarray(at, at + BLOCK));
    }
    this.play(currentFrame + at);
    for (const x of l) this.inPeak = Math.max(this.inPeak, Math.abs(x));
  }
  /** The next block of the phrase, which begins at this frame. */
  // TRLC-LINKS: REQ-SND-711, REQ-SND-790
  private play(frame: number): void {
    this.backing.before(frame, this.playing ? this.bpm : 0);
    if (!this.playing) return;
    const from = this.player.sample;
    this.player.block(this.input, (e) => this.event(e));
    this.backing.after(frame + BLOCK, from);
  }
  /** Until the chain is told again. */
  // TRLC-LINKS: REQ-SND-716, REQ-SND-784, REQ-SND-789
  private stop(text: string): void {
    this.mixer.guard.shut();
    this.post({ m: "error", side: this.mixer.side, text });
  }
  // TRLC-LINKS: REQ-SND-714
  private report(): void {
    const { nodes } = this.mixer.chains[this.mixer.side];
    const p = this.mixer.guard.takePeak();
    this.post({
      m: "levels",
      inPeak: this.inPeak,
      outPeak: [p.l, p.r],
      clipped: p.over,
      meters: nodes.map((n) => [0, 1, 2, 3].map((i) => n.meter(i))),
      voices: Math.max(0, ...nodes.map((n) => n.activeVoices)),
      pos: this.player.place,
      matchDb: 20 * Math.log10(this.mixer.gain),
    });
    this.inPeak = 0;
    this.count = 0;
  }
}
registerProcessor("studio-engine", Engine);
