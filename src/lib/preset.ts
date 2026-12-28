// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A preset: three parts that play at once, eight snapshots, the footswitches and the pedals.
import type { Param, UiItem } from "./faustui.ts";
import type { Fields } from "./untrusted.ts";

export const PARTS = ["guitar", "keys", "drums"] as const;
export type Part = (typeof PARTS)[number];
export const PART_NAME: Record<Part, string> = { guitar: "Guitar", keys: "Keys", drums: "Drums" };
/** Sounds a part can hold. The first of keys and drums is the instrument. */
export const MAX_BLOCKS: Record<Part, number> = { guitar: 12, keys: 5, drums: 5 };
export const SNAPSHOTS = 8;
export const SWITCHES = 12;
/** FS6 and FS12 (counted from 0: 5 and 11) belong to the unit: footswitch mode, and tap or tuner. */
export const FIXED_SWITCH: Partial<Record<number, string>> = { 5: "Mode", 11: "Tap / Tuner" };
export const LANES: [note: number, name: string][] = [
  [36, "Kick"],
  [38, "Snare"],
  [42, "Closed hat"],
  [46, "Open hat"],
  [45, "Low tom"],
  [50, "High tom"],
  [39, "Clap"],
  [37, "Rim"],
];

/** Velocities that the pattern editor writes, and the most swing that the unit plays, in percent. */
export const HIT = 100;
export const ACCENT = 127;
export const MOST_SWING = 75;

export interface DataChoice {
  item: string;
  name: string;
}
/** A control as a sound had it when it was last here, so that its settings can be written without the sound. */
export type Control = Param & Pick<UiItem, "scale">;
export interface PresetBlock {
  /** Stays with the block when the chain is reordered; not in the file. */
  key: string;
  part: Part;
  module: string;
  version: string;
  item: string;
  /** The sound here that was chosen, by its id: another one can have the same module name. Not in the file. */
  sound?: string;
  on: boolean;
  /** A drive or an amplifier runs for each side of a stereo signal, and costs twice. */
  stereo: boolean;
  /** In the order of the parameters; not given when the sound was never here. */
  controls?: Control[];
  /** By label, so that values survive a new version of the sound. `#n` when its controls are unknown. */
  params: Record<string, number>;
  /** Impulse responses and models that data controls have chosen, by label. */
  data: Record<string, DataChoice>;
  /** Fields of its file that are unknown here. */
  more?: Fields;
}
/** Longest names, as on the unit. */
export const LONGEST_NAME = 24;
export const LONGEST_MODULE = 128;
export interface Snapshot {
  name: string;
  /** The tempo that the unit goes to with this snapshot. */
  tempo?: number;
  more?: Fields;
  used: boolean;
  on: Record<string, boolean>;
  params: Record<string, Record<string, number>>;
}
export const PLAIN_JOBS = ["none", "tap", "tuner", "preset_up", "preset_down", "play"] as const;
export type PlainJob = (typeof PLAIN_JOBS)[number];
/** A job that was set on the unit and is unknown here: its fields as they came, and the block that it names. */
export interface KeptJob {
  as: Fields;
  on?: string;
}
export type SwitchDo =
  | ({ do: "kept" } & KeptJob)
  | { do: PlainJob }
  | { do: "block"; block: string }
  | { do: "hold"; block: string; param: string }
  | { do: "snapshot"; n: number };
export interface PedalMap {
  pedal: 1 | 2;
  block: string;
  param: string;
  /** Values of the control at both ends, or places from 0 to 1 on a control that is unknown. */
  heel: number;
  toe: number;
}
export interface Mix {
  level: number;
  pan: number;
  mute: boolean;
}
export interface Pattern {
  steps: number;
  /** Velocity 0..127 per lane and step. */
  lanes: number[][];
}
export interface KeysSetup {
  octave: number;
  bend: number;
  velocity: "linear" | "soft" | "hard" | number;
}
export interface DrumSetup {
  swing: number;
  chain: number[];
  notes: number[];
  patterns: Pattern[];
}
export interface Preset {
  id: string;
  name: string;
  tempo: number;
  blocks: PresetBlock[];
  mix: Record<Part, Mix>;
  keys: KeysSetup;
  drums: DrumSetup;
  /** What a guitar-to-MIDI sound in the guitar part plays, and the MIDI channel it is sent to. */
  midi: { plays: "keys" | "drums" | null; channel: number };
  snapshots: Snapshot[];
  snapshot: number;
  switches: SwitchDo[];
  pedals: PedalMap[];
  /** What the unit or a newer studio wrote and this one does not know. */
  kept?: Kept;
  modified: number;
}
export type PedalNumber = PedalMap["pedal"];
export interface Kept {
  pedals?: Partial<Record<PedalNumber, KeptJob>>;
  parts?: Partial<Record<Part, Fields>>;
  more?: Fields;
}

// TRLC-LINKS: REQ-SND-747
export function emptyPattern(steps = 16): Pattern {
  return { steps, lanes: LANES.map(() => Array<number>(steps).fill(0)) };
}
// TRLC-LINKS: REQ-SND-742
function mix(): Mix {
  return { level: 0, pan: 0, mute: false };
}
// TRLC-LINKS: REQ-SND-742
export function newKey(): string {
  return crypto.randomUUID().slice(0, 8);
}
// TRLC-LINKS: REQ-SND-742
export function emptyPreset(name = "New preset"): Preset {
  return {
    id: crypto.randomUUID(),
    name,
    tempo: 120,
    blocks: [],
    snapshot: 0,
    pedals: [],
    modified: Date.now(),
    mix: { guitar: mix(), keys: mix(), drums: mix() },
    keys: { octave: 0, bend: 2, velocity: "linear" },
    drums: { swing: 0, chain: [0], notes: LANES.map((l) => l[0]), patterns: [emptyPattern()] },
    midi: { plays: null, channel: 0 },
    snapshots: Array.from({ length: SNAPSHOTS }, (_, i) => ({
      name: `Snapshot ${i + 1}`,
      used: i === 0,
      on: {},
      params: {},
    })),
    switches: Array.from({ length: SWITCHES }, () => ({ do: "none" })),
  };
}
// TRLC-LINKS: REQ-SND-742
export function blocksOf(p: Preset, part: Part): PresetBlock[] {
  return p.blocks.filter((b) => b.part === part);
}
// TRLC-LINKS: REQ-SND-744
export function isOn(p: Preset, b: PresetBlock): boolean {
  return p.snapshots[p.snapshot].on[b.key] ?? b.on;
}
/** Values of a block as the current snapshot has them. */
// TRLC-LINKS: REQ-SND-744
export function paramsOf(p: Preset, b: PresetBlock): Record<string, number> {
  return { ...b.params, ...p.snapshots[p.snapshot].params[b.key] };
}

// --- changes; each returns a new preset ---
// TRLC-LINKS: REQ-SND-744
export function inSnapshot(p: Preset, f: (s: Snapshot) => Snapshot): Preset {
  return { ...p, snapshots: p.snapshots.map((s, i) => (i === p.snapshot ? f(s) : s)) };
}
/** Put a block at a place in its part; it gets the first free footswitch when it is new. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-745
export function withBlock(p: Preset, b: PresetBlock, at: number): Preset {
  const isNew = !p.blocks.some((x) => x.key === b.key);
  const mine = blocksOf(p, b.part).filter((x) => x.key !== b.key);
  mine.splice(at, 0, b);
  const free = isNew ? p.switches.findIndex((w, i) => w.do === "none" && !FIXED_SWITCH[i]) : -1;
  return {
    ...p,
    blocks: [...p.blocks.filter((x) => x.part !== b.part), ...mine],
    switches: p.switches.map((w, i): SwitchDo => (i === free ? { do: "block", block: b.key } : w)),
  };
}
// TRLC-LINKS: REQ-SND-745, REQ-SND-936
function names(w: SwitchDo, key: string): boolean {
  return "block" in w ? w.block === key : w.do === "kept" && w.on === key;
}
// TRLC-LINKS: REQ-SND-936
export function withoutKeptPedal(p: Preset, drop: (job: KeptJob, pedal: PedalNumber) => boolean): Preset {
  if (!p.kept?.pedals) return p;
  const left = ([1, 2] as const).filter((n) => p.kept?.pedals?.[n] && !drop(p.kept.pedals[n], n));
  const pedals = Object.fromEntries(left.map((n) => [n, p.kept?.pedals?.[n]]));
  return { ...p, kept: { ...p.kept, pedals } };
}
/** Take a block out, with the jobs that name it. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-745, REQ-SND-746, REQ-SND-936
export function withoutBlock(p: Preset, key: string): Preset {
  return {
    ...withoutKeptPedal(p, (job) => job.on === key),
    blocks: p.blocks.filter((b) => b.key !== key),
    switches: p.switches.map((w): SwitchDo => (names(w, key) ? { do: "none" } : w)),
    pedals: p.pedals.filter((m) => m.block !== key),
  };
}
/** Go to a snapshot; an unused one starts as a copy of the current one. */
// TRLC-LINKS: REQ-SND-744
export function atSnapshot(p: Preset, n: number): Preset {
  const from = p.snapshots[p.snapshot];
  const copy = (s: Snapshot): Snapshot => ({
    ...s,
    tempo: from.tempo,
    used: true,
    on: { ...from.on },
    params: structuredClone(from.params),
  });
  return { ...p, snapshot: n, snapshots: p.snapshots.map((s, i) => (i === n && !s.used ? copy(s) : s)) };
}
