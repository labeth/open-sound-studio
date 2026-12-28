// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Presets that are there from the start, for someone who wants to play before building anything.
import {
  ACCENT,
  emptyPreset,
  HIT,
  LANES,
  newKey,
  type Part,
  type Preset,
  type PresetBlock,
  withBlock,
} from "./preset.ts";

/** A sound of the library by the last parts of its module name, with the controls that are not at their default. */
type Step = [module: string, params?: Record<string, number>];
export interface Ready {
  name: string;
  about: string;
  part: Part;
  tempo: number;
  chain: Step[];
  /** Drums: one line for each drum of the pattern editor that plays; x is a beat, X an accent. */
  beat?: Record<string, string>;
}
export const READY: Ready[] = [
  {
    name: "Chime Clean",
    about: "Sparkling clean with a slow chorus",
    part: "guitar",
    tempo: 100,
    chain: [["dynamics.opto"], ["amp.chime"], ["cab.g212alnico"], ["modulation.classic_chorus"], ["reverb.plate"]],
  },
  {
    name: "Edge of Breakup",
    about: "Cleans up when you play softly",
    part: "guitar",
    tempo: 110,
    chain: [["drive.middle"], ["amp.opencrunch"], ["cab.g412woody"], ["delay.tape_echo"], ["reverb.room"]],
  },
  {
    name: "Tight Riff",
    about: "Heavy, short and gated",
    part: "guitar",
    tempo: 140,
    chain: [["dynamics.gate"], ["amp.precise"], ["cab.g412over"], ["eq.guitar7"], ["reverb.ambience"]],
  },
  {
    name: "Endless Swell",
    about: "Every note fades in and hangs in the air",
    part: "guitar",
    tempo: 80,
    chain: [["dynamics.swell"], ["amp.cleanlarge"], ["cab.g112open"], ["delay.dual_delay"], ["reverb.shimmer"]],
  },
  {
    name: "Late Night Keys",
    about: "Electric piano for your keyboard",
    part: "keys",
    tempo: 90,
    chain: [["keys.tine"], ["modulation.drift_chorus"], ["reverb.plate"]],
  },
  {
    name: "Club Pulse",
    about: "Analogue drums with a pattern to change",
    part: "drums",
    tempo: 124,
    chain: [["drums.clubanalog"], ["reverb.ambience"]],
    beat: {
      Kick: "X...X...X...X...",
      Clap: "....X.......X...",
      "Closed hat": "x.x.x.x.x.x.x.xx",
      "Open hat": "..x...x...x...x.",
    },
  },
];
const VELOCITY: Record<string, number> = { x: HIT, X: ACCENT };
// TRLC-LINKS: REQ-SND-747, REQ-SND-777
function lanesOf(beat: Record<string, string>): number[][] {
  return LANES.map(([, name]) => [...(beat[name] ?? ".".repeat(16))].map((c) => VELOCITY[c] ?? 0));
}
// TRLC-LINKS: REQ-SND-777
function blockOf(part: Part, [module, params = {}]: Step): PresetBlock {
  const name = `org.openhelix.${module}`;
  return { key: newKey(), part, module: name, version: "", item: "", on: true, stereo: false, params, data: {} };
}
/** A preset of the player's own, made after a ready one. */
// TRLC-LINKS: REQ-SND-777
export function presetOf({ name, tempo, part, chain, beat }: Ready, versionOf: (module: string) => string): Preset {
  const empty = { ...emptyPreset(name), tempo };
  const blocks = chain.map((s) => blockOf(part, s)).map((b) => ({ ...b, version: versionOf(b.module) }));
  const p = blocks.reduce((q, b, at) => withBlock(q, b, at), empty);
  return beat ? { ...p, drums: { ...p.drums, patterns: [{ steps: 16, lanes: lanesOf(beat) }] } } : p;
}
