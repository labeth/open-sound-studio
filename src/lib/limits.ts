// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The room for sounds on each DSP: the numbers of the module contract (docs/sound-modules.md §6), which
// the unit and soundc read from the same file.
import TEXT from "../../../open-sharc-sounds/crates/soundpack/abi/limits.toml?raw";

const TOOLS = { tuner: 0, looper: 1, metronome: 1 } as const;
export type Tool = keyof typeof TOOLS;
export interface Limits {
  /** Cycles of a block, and what the engine itself takes of them on each DSP. */
  block: number;
  engine: readonly [number, number];
  /** Cycles of a block for sounds on each DSP, the tools switched off. */
  room: readonly [number, number];
  /** The most cycles that any sound can have: what the engine leaves on the emptier DSP. */
  most: number;
  /** What the unit does around each sound in a chain. */
  each: number;
  /** What a stereo signal costs before a sound with one input. */
  mixed: number;
  /** The way of a signal to the other DSP. */
  moved: number;
  /** The most nodes on a DSP that play an amp model or an impulse response. */
  models: number;
  responses: number;
  /** Cycles that an impulse response adds, whatever its length: its own work, and the wait until it is done. */
  response: number;
  /** Instructions, and words of internal memory, for the sounds of a DSP. */
  code: number;
  internal: number;
  /** The most of a sound that shares its DSP, and the cycles of one that has a DSP to itself. */
  sound: { cycles: number; code: number; internal: number; large: number };
  /** What a sound's file may say; limits.toml explains each. */
  file: {
    controlMost: number;
    controlParts: number;
    uiBytes: number;
    settingsBytes: number;
    settingsMost: number;
    versionMost: number;
  };
  /** What runs only while the player uses it: its DSP and its cycles. */
  tools: { name: Tool; dsp: 0 | 1; cycles: number }[];
}
// TRLC-LINKS: REQ-SND-066
export function readLimits(text: string): Limits {
  const all = new Map([...text.matchAll(/^(\w+) = (\d+)$/gm)].map((m) => [m[1], Number(m[2])]));
  const of = (key: string): number => {
    const n = all.get(key);
    if (n === undefined) throw new Error(`limits.toml lacks ${key}`);
    return n;
  };
  const engine = [of("engine_dsp1"), of("engine_dsp2")] as const;
  const room = [of("full") - engine[0], of("full") - engine[1]] as const;
  return {
    block: of("block"),
    engine,
    room,
    most: Math.max(...room),
    each: of("sound"),
    mixed: of("mono"),
    moved: of("gain2"),
    models: of("model_nodes"),
    responses: of("ir_nodes"),
    response: of("ir") + of("ir_wait"),
    code: of("code_words"),
    internal: of("internal_words"),
    sound: {
      cycles: of("normal_cycles"),
      code: of("normal_code"),
      internal: of("normal_internal"),
      large: of("large_cycles"),
    },
    file: {
      controlMost: of("control_most"),
      controlParts: of("control_parts"),
      uiBytes: of("ui_bytes"),
      settingsBytes: of("settings_bytes"),
      settingsMost: of("settings_most"),
      versionMost: of("version_most"),
    },
    tools: (Object.keys(TOOLS) as Tool[]).map((name) => ({ name, dsp: TOOLS[name], cycles: of(name) })),
  };
}
export const LIMITS = readLimits(TEXT);
