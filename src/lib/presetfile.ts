// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The file form of a preset, as the unit stores and sends it (open-helixlt-firmware
// docs/preset-format.md §5): blocks by part and place, values in the order of the parameters.
import type { ModuleInfo } from "./faustui.ts";
import { Keeper } from "./kept.ts";
import {
  blocksOf,
  type Control,
  type DataChoice,
  emptyPattern,
  emptyPreset,
  type Kept,
  type KeptJob,
  type KeysSetup,
  LANES,
  LONGEST_MODULE,
  LONGEST_NAME,
  MAX_BLOCKS,
  type Mix,
  MOST_SWING,
  newKey,
  PARTS,
  type Part,
  type Pattern,
  type PedalMap,
  PLAIN_JOBS,
  type Preset,
  type PresetBlock,
  SNAPSHOTS,
  type Snapshot,
  SWITCHES,
  type SwitchDo,
} from "./preset.ts";
import { commonest } from "./snapvalues.ts";
import { type Fields, fieldsOf, itemsOf, num, oneOf, textOf, whole } from "./untrusted.ts";
import { fromPos, toPos } from "./values.ts";

export type At = [Part, number];
export interface BlockFile {
  module: string;
  version: string;
  item?: string;
  on?: boolean;
  stereo?: boolean;
  values?: (number | null)[];
  data?: { param: number; item: string; name: string }[];
  /** For a studio that does not have the sound; the unit passes over it. */
  controls?: Control[];
}
export interface PartFile extends Partial<Mix & KeysSetup> {
  blocks?: BlockFile[];
  swing?: number;
  chain?: number[];
  notes?: number[];
  patterns?: Partial<Pattern>[];
}
interface SwitchFile {
  do: string;
  at?: At;
  param?: number;
  n?: number;
  [unknown: string]: unknown;
}
interface PedalFile {
  do: string;
  at?: At;
  param?: number;
  heel?: number;
  toe?: number;
  [unknown: string]: unknown;
}
interface SnapshotFile {
  name?: string;
  on?: At[];
  tempo?: number;
  values?: [Part, number, number, number][];
}
export interface PresetFile {
  v: number;
  name?: string;
  tempo?: number;
  snapshot?: number;
  parts: Partial<Record<Part, PartFile>>;
  midi_source?: Partial<Preset["midi"]>;
  snapshots?: SnapshotFile[];
  footswitches?: SwitchFile[];
  pedals?: PedalFile[];
}
/** What says which sound a block means. */
export type Meant = Pick<PresetBlock, "module"> & Partial<Pick<PresetBlock, "item" | "sound">>;
/** Finds what is known about the sound of a block. */
export type InfoOf = (b: Meant) => ModuleInfo | undefined;

// TRLC-LINKS: REQ-SND-691
export function controlsOf(info: ModuleInfo): Control[] {
  const items = info.ui.pages.flatMap((g) => g.items).filter((x) => x.widget !== "meter");
  const scales = new Map(items.map((x) => [x.p, x.scale]));
  return info.params.map((q, n) => ({ ...q, scale: scales.get(n) }));
}
const UNKNOWN = /^#(\d+)$/;
/** The controls of a block, by number or by label: those of its sound, or if that is missing those that it had. `#n`
 * names one of which nothing is known. */
class Names {
  readonly controls: Control[] | undefined;
  // TRLC-LINKS: REQ-SND-691, REQ-SND-743
  constructor(b: Pick<PresetBlock, "controls"> | undefined, info: ModuleInfo | undefined) {
    this.controls = info ? controlsOf(info) : b?.controls;
  }
  // TRLC-LINKS: REQ-SND-743
  label(n: number): string {
    return this.controls?.[n]?.label ?? `#${n}`;
  }
  // TRLC-LINKS: REQ-SND-743
  index(label: string): number {
    const m = UNKNOWN.exec(label);
    return m ? Number(m[1]) : (this.controls?.findIndex((q) => q.label === label) ?? -1);
  }
  // TRLC-LINKS: REQ-SND-743
  param(n: number): Control | undefined {
    return this.controls?.[n];
  }
  /** Every parameter number that these settings have something to say about. */
  // TRLC-LINKS: REQ-SND-743, REQ-SND-934
  count(labels: readonly string[]): number {
    return this.controls?.length ?? 1 + Math.max(-1, ...labels.map((k) => this.index(k)));
  }
  /** What was written while the controls were unknown, by the labels that they turn out to have. */
  // TRLC-LINKS: REQ-SND-691
  named<T>(all: Record<string, T>): Record<string, T> {
    return Object.fromEntries(Object.entries(all).map(([label, v]) => [this.now(label), v]));
  }
  // TRLC-LINKS: REQ-SND-691
  now(label: string): string {
    return UNKNOWN.test(label) ? this.label(this.index(label)) : label;
  }
}

// --- writing ---
class PresetWriter {
  private readonly p: Preset;
  private readonly info: InfoOf;
  private readonly forOthers: boolean;
  /** The values that the file gives as the blocks' own. */
  private readonly own = new Map<string, (number | null)[]>();
  // TRLC-LINKS: REQ-SND-743
  constructor(p: Preset, info: InfoOf, forOthers: boolean) {
    this.p = p;
    this.info = info;
    this.forOthers = forOthers;
    for (const b of p.blocks) this.own.set(b.key, this.shared(b));
  }
  /** Each value that most snapshots of the block have, so that few differ. An unused one is as the first. */
  // TRLC-LINKS: REQ-SND-934
  private shared(b: PresetBlock): (number | null)[] {
    const names = this.names(b.key);
    const all = this.p.snapshots.map((s) => this.params(b, s));
    const count = names.count([b.params, ...all].flatMap((x) => Object.keys(x)));
    return Array.from({ length: count }, (_, n) =>
      commonest(
        valueIn(names, b.params, n),
        all.map((x) => valueIn(names, x, n)),
      ),
    );
  }
  /** What a snapshot sets on the block, with the block's own values where it says nothing. */
  // TRLC-LINKS: REQ-SND-744, REQ-SND-934
  private params(b: PresetBlock, s: Snapshot): Record<string, number> {
    return { ...b.params, ...this.meant(s).params[b.key] };
  }
  /** An unused snapshot equals the first one, so that the unit has something sensible there. */
  // TRLC-LINKS: REQ-SND-744
  private meant(s: Snapshot): Snapshot {
    return s.used ? s : this.p.snapshots[0];
  }
  // TRLC-LINKS: REQ-SND-743
  private names(key: string): Names {
    const b = this.p.blocks.find((x) => x.key === key);
    return new Names(b, b && this.info(b));
  }
  // TRLC-LINKS: REQ-SND-743
  private at(key: string): At | null {
    const b = this.p.blocks.find((x) => x.key === key);
    return b ? [b.part, blocksOf(this.p, b.part).indexOf(b)] : null;
  }
  // TRLC-LINKS: REQ-SND-743
  private block(b: PresetBlock): BlockFile {
    const names = this.names(b.key);
    const data = Object.entries(b.data)
      .map(([label, d]) => ({ param: names.index(label), ...d }))
      .filter((d) => d.param >= 0);
    return {
      ...b.more,
      module: b.module,
      version: b.version,
      on: b.on,
      values: this.own.get(b.key),
      ...(b.item ? { item: b.item } : {}),
      ...(b.stereo ? { stereo: true } : {}),
      ...(data.length ? { data } : {}),
      ...(this.forOthers && names.controls ? { controls: names.controls } : {}),
    };
  }
  // TRLC-LINKS: REQ-SND-742, REQ-SND-743
  part(k: Part): PartFile {
    return { ...this.p.kept?.parts?.[k], ...this.p.mix[k], blocks: blocksOf(this.p, k).map((b) => this.block(b)) };
  }
  // TRLC-LINKS: REQ-SND-743, REQ-SND-744, REQ-SND-936
  snapshot(s: Snapshot): SnapshotFile {
    const from = this.meant(s);
    return {
      ...s.more,
      name: s.name,
      tempo: from.tempo ?? 0,
      on: this.p.blocks.filter((b) => from.on[b.key] ?? b.on).map((b) => this.at(b.key)!),
      values: this.p.blocks.flatMap((b) => this.changes(b, s)),
    };
  }
  /** Only what differs from the block's own value is written. */
  // TRLC-LINKS: REQ-SND-743, REQ-SND-744, REQ-SND-934
  private changes(b: PresetBlock, s: Snapshot): [Part, number, number, number][] {
    const names = this.names(b.key);
    const params = this.params(b, s);
    return this.own.get(b.key)!.flatMap((own, n) => {
      const v = valueIn(names, params, n);
      return v === null || v === own ? [] : [[...this.at(b.key)!, n, v] as [Part, number, number, number]];
    });
  }
  /** As it came, but for the place of its block. */
  // TRLC-LINKS: REQ-SND-936
  private kept({ as, on }: KeptJob): SwitchFile & PedalFile {
    return { do: "none", ...as, ...(on ? { at: this.at(on)! } : {}) };
  }
  // TRLC-LINKS: REQ-SND-743, REQ-SND-745
  footswitch(s: SwitchDo): SwitchFile {
    if (s.do === "kept") return this.kept(s);
    if (!("block" in s)) return s;
    const at = this.at(s.block);
    if (!at) return { do: "none" };
    return s.do === "hold" ? { do: "hold", at, param: this.names(s.block).index(s.param) } : { do: "block", at };
  }
  /** Heel and toe are positions 0..1 on the control. */
  // TRLC-LINKS: REQ-SND-743, REQ-SND-746
  pedal(pedal: 1 | 2): PedalFile {
    const m = this.p.pedals.find((x) => x.pedal === pedal);
    const kept = this.p.kept?.pedals?.[pedal];
    if (!m) return kept ? this.kept(kept) : { do: "none" };
    const names = this.names(m.block);
    const n = names.index(m.param);
    if (n < 0) return { do: "none" };
    const q = names.param(n);
    const pos = (v: number) => (q ? Number(toPos(q, q.scale, v).toFixed(4)) : v);
    return { do: "param", at: this.at(m.block)!, param: n, heel: pos(m.heel), toe: pos(m.toe) };
  }
}
/** Null where the unit writes the value itself: tempo, and the number of a data item. */
// TRLC-LINKS: REQ-SND-743, REQ-SND-934
function valueIn(names: Names, params: Record<string, number>, n: number): number | null {
  const q = names.param(n);
  if (q?.tempo || q?.resource) return null;
  return params[names.label(n)] ?? q?.def ?? null;
}
/** As the unit writes it: a lane without a hit is empty. */
// TRLC-LINKS: REQ-SND-743, REQ-SND-747
function played({ steps, lanes }: Pattern): Pattern {
  return { steps, lanes: lanes.map((l) => (l.some((v) => v > 0) ? l : [])) };
}
/** `forOthers`: with the controls of the sounds, for a studio that lacks one of them. */
// TRLC-LINKS: REQ-SND-691, REQ-SND-743
export function toFile(p: Preset, info: InfoOf, forOthers = false): PresetFile {
  const w = new PresetWriter(p, info, forOthers);
  return {
    ...p.kept?.more,
    v: 1,
    name: p.name,
    tempo: p.tempo,
    snapshot: p.snapshot,
    midi_source: p.midi,
    parts: {
      guitar: w.part("guitar"),
      keys: { ...w.part("keys"), ...p.keys },
      drums: { ...w.part("drums"), ...p.drums, patterns: p.drums.patterns.map(played) },
    },
    snapshots: p.snapshots.map((s) => w.snapshot(s)),
    footswitches: p.switches.map((s) => w.footswitch(s)),
    pedals: ([1, 2] as const).map((n) => w.pedal(n)),
  };
}

// --- sounds that are missing ---
/** The labels of a block's settings, in all snapshots. */
// TRLC-LINKS: REQ-SND-691
function labelsOf(p: Preset, b: PresetBlock): string[] {
  const inSnapshots = p.snapshots.flatMap((s) => Object.keys(s.params[b.key] ?? {}));
  return [...new Set([...Object.keys(b.params), ...Object.keys(b.data), ...inSnapshots])];
}
/** The settings that the file cannot hold, as nothing says which control they belong to. */
// TRLC-LINKS: REQ-SND-691
export function homeless(p: Preset, info: InfoOf): string[] {
  return p.blocks.flatMap((b) => {
    const names = new Names(b, info(b));
    return labelsOf(p, b).filter((label) => names.index(label) < 0);
  });
}
/** Does the preset have settings with only a number, of a sound whose controls are known by now? */
// TRLC-LINKS: REQ-SND-691
export function hasNumbers(p: Preset, info: InfoOf): boolean {
  return p.blocks.some((b) => info(b) && labelsOf(p, b).some((label) => UNKNOWN.test(label)));
}
/** The pedal of a control that was unknown gets values of it in place of places on it. */
// TRLC-LINKS: REQ-SND-691
function pedalNow(m: PedalMap, names: Names): PedalMap {
  const q = UNKNOWN.test(m.param) ? names.param(names.index(m.param)) : undefined;
  return q ? { ...m, param: q.label, heel: fromPos(q, q.scale, m.heel), toe: fromPos(q, q.scale, m.toe) } : m;
}
/** The preset after a missing sound has come: settings that had only a number get their label. */
// TRLC-LINKS: REQ-SND-691
export function withNames(p: Preset, info: InfoOf): Preset {
  const all = new Map(p.blocks.map((b) => [b.key, new Names(b, info(b))]));
  const names = (key: string) => all.get(key)!; // a job or a pedal goes with its block
  return {
    ...p,
    blocks: p.blocks.map((b) => {
      const { controls } = names(b.key);
      return { ...b, controls, params: names(b.key).named(b.params), data: names(b.key).named(b.data) };
    }),
    snapshots: p.snapshots.map((s) => ({
      ...s,
      params: Object.fromEntries(Object.entries(s.params).map(([key, v]) => [key, all.get(key)?.named(v) ?? v])),
    })),
    switches: p.switches.map((s) => (s.do === "hold" ? { ...s, param: names(s.block).now(s.param) } : s)),
    pedals: p.pedals.map((m) => pedalNow(m, names(m.block))),
  };
}

// --- reading ---
/** What the unit's number format holds with some room. */
const ANY = [-1e9, 1e9] as const;
const MOST_CONTROLS = 40;
/** The fields of each part of the file. What has other ones is kept as it came. */
const KNOWN = {
  preset: ["v", "name", "tempo", "snapshot", "parts", "midi_source", "snapshots", "footswitches", "pedals"],
  part: ["level", "pan", "mute", "blocks"],
  keys: ["octave", "bend", "velocity"],
  drums: ["swing", "chain", "notes", "patterns"],
  guitar: [],
  block: ["module", "version", "item", "on", "stereo", "values", "data", "controls"],
  snapshot: ["name", "on", "tempo", "values"],
} as const;
const MOST_CHAIN = 32;
const MOST_BLOCKS = PARTS.reduce((n, k) => n + MAX_BLOCKS[k], 0);
const SCALES = ["lin", "log", "exp"] as const;
const VELOCITIES = ["linear", "soft", "hard"] as const;
// TRLC-LINKS: REQ-SND-690, REQ-SND-691
function control(v: unknown, n: number): Control {
  const f = fieldsOf(v);
  const min = num(f.min, ANY);
  const max = num(f.max, [min, ANY[1]], min);
  return {
    ...{ label: textOf(f.label, 32) || `#${n}`, min, max },
    ...{ def: num(f.def, [min, max], min), step: num(f.step, [0, ANY[1]]) },
    ...{ smooth: f.smooth === true, integer: f.integer === true, tempo: f.tempo === true },
    ...{ scale: oneOf(f.scale, SCALES), resource: oneOf(f.resource, ["ir", "model"]) },
  };
}
/** The controls that a file brings for a sound that is missing here. */
// TRLC-LINKS: REQ-SND-690, REQ-SND-691
function controlsIn(b: Fields): Control[] | undefined {
  const all = itemsOf(b.controls, MOST_CONTROLS).map(control);
  return all.length ? all : undefined;
}
/** The number of a control. */
// TRLC-LINKS: REQ-SND-690
function numberOf(v: unknown): number {
  return whole(v, [0, MOST_CONTROLS - 1]);
}
/** The value of a control with its label, within the range of the control; null for what is none. */
// TRLC-LINKS: REQ-SND-690, REQ-SND-743
function setting(names: Names, n: unknown, v: unknown): [string, number] | null {
  if (typeof v !== "number" || n !== numberOf(n)) return null;
  const q = names.param(n);
  if (!q && names.controls) return null;
  const value = num(v, q ? [q.min, q.max] : ANY, q?.def ?? 0);
  return [names.label(n), value];
}
// TRLC-LINKS: REQ-SND-690, REQ-SND-743
function choice(names: Names, x: Fields): [string, DataChoice] {
  return [names.label(numberOf(x.param)), { item: textOf(x.item, 32), name: textOf(x.name, 80) }];
}

class PresetReader {
  readonly p: Preset;
  readonly kept: Kept = {};
  private readonly keeper = new Keeper();
  private readonly info: InfoOf;
  // TRLC-LINKS: REQ-SND-743
  constructor(name: string, info: InfoOf) {
    this.p = emptyPreset(name || "Preset");
    this.info = info;
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743
  private at(v: unknown): PresetBlock | undefined {
    const [k, place] = itemsOf(v, 2);
    const part = oneOf(k, PARTS);
    return part && typeof place === "number" ? blocksOf(this.p, part)[place] : undefined;
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-742, REQ-SND-743
  part(k: Part, f: Fields): void {
    this.p.mix[k] = { level: num(f.level, [-60, 12]), pan: num(f.pan, [-1, 1]), mute: f.mute === true };
    this.p.blocks.push(...itemsOf(f.blocks, MAX_BLOCKS[k]).map((b) => this.block(k, fieldsOf(b))));
    const more = this.keeper.rest(f, [...KNOWN.part, ...KNOWN[k]]);
    if (more) this.kept.parts = { ...this.kept.parts, [k]: more };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743
  private block(part: Part, b: Fields): PresetBlock {
    const meant = { module: textOf(b.module, LONGEST_MODULE), item: textOf(b.item, 32) };
    const names = new Names({ controls: controlsIn(b) }, this.info(meant));
    const values = itemsOf(b.values, MOST_CONTROLS).map((v, n) => setting(names, n, v));
    return {
      ...{ ...meant, key: newKey(), part, version: textOf(b.version, 20) },
      ...{ on: b.on !== false, stereo: b.stereo === true, controls: names.controls },
      params: Object.fromEntries(values.filter((v) => v !== null)),
      data: Object.fromEntries(itemsOf(b.data, MOST_CONTROLS).map((x) => choice(names, fieldsOf(x)))),
      more: this.keeper.rest(b, KNOWN.block),
    };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743, REQ-SND-747
  drums(f: Fields): void {
    const patterns = itemsOf(f.patterns, 8).map((x) => pattern(fieldsOf(x)));
    const chain = itemsOf(f.chain, MOST_CHAIN).map((n) => whole(n, [0, Math.max(0, patterns.length - 1)]));
    const notes = itemsOf(f.notes, LANES.length);
    this.p.drums = {
      swing: num(f.swing, [0, MOST_SWING]),
      chain: Array.isArray(f.chain) ? chain : [0], // an empty one: the unit repeats the pattern that is chosen there
      notes: LANES.map(([note], i) => whole(notes[i], [0, 127], note)),
      patterns: patterns.length ? patterns : [emptyPattern()],
    };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743
  keys(f: Fields): void {
    const fixed = typeof f.velocity === "number" ? whole(f.velocity, [1, 127], 100) : "linear";
    this.p.keys = {
      octave: whole(f.octave, [-3, 3]),
      bend: num(f.bend, [0, 24], 2),
      velocity: oneOf(f.velocity, VELOCITIES) ?? fixed,
    };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743, REQ-SND-744
  snapshot(s: Fields, n: number): void {
    const on = new Set(itemsOf(s.on, MOST_BLOCKS).map((a) => this.at(a)?.key));
    const params: Snapshot["params"] = {};
    for (const x of itemsOf(s.values, MOST_BLOCKS * MOST_CONTROLS)) {
      const [part, place, k, v] = itemsOf(x, 4);
      const b = this.at([part, place]);
      const set = b && setting(this.names(b), k, v);
      if (set) params[b.key] = { ...params[b.key], [set[0]]: set[1] };
    }
    const tempo = num(s.tempo, [0, 300]);
    const more = this.keeper.rest(s, KNOWN.snapshot);
    this.p.snapshots[n] = {
      name: textOf(s.name, LONGEST_NAME) || `Snapshot ${n + 1}`,
      used: true,
      on: Object.fromEntries(this.p.blocks.map((b) => [b.key, on.has(b.key)])),
      params,
      ...(tempo ? { tempo } : {}),
      ...(more ? { more } : {}),
    };
  }
  /** One that nobody has named or changed is still free, as it was written. */
  // TRLC-LINKS: REQ-SND-744, REQ-SND-934
  findUnused(current: number): void {
    const [first, ...others] = this.p.snapshots;
    const text = ({ on, params, tempo, more }: Snapshot) => JSON.stringify([on, params, tempo, more]);
    others.forEach((s, i) => {
      const n = i + 1;
      if (n !== current && s.name === `Snapshot ${n + 1}` && text(s) === text(first)) s.used = false;
    });
  }
  // TRLC-LINKS: REQ-SND-936
  private keep(job: Fields): KeptJob {
    const on = this.at(job.at)?.key;
    return { as: this.keeper.rest(job, [])!, ...(on ? { on } : {}) };
  }
  /** What the file has beside all that the studio knows; undefined when there is nothing. */
  // TRLC-LINKS: REQ-SND-936
  others(f: Fields): Kept | undefined {
    const more = this.keeper.rest(f, KNOWN.preset);
    if (more) this.kept.more = more;
    return Object.keys(this.kept).length ? this.kept : undefined;
  }
  // TRLC-LINKS: REQ-SND-691, REQ-SND-743
  private names(b: PresetBlock): Names {
    return new Names(b, this.info(b));
  }
  /** A job that the studio does not know stays as it is; without a name it is none. */
  // TRLC-LINKS: REQ-SND-690, REQ-SND-936
  private unknown(job: Fields): SwitchDo {
    return typeof job.do === "string" ? { do: "kept", ...this.keep(job) } : { do: "none" };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-743, REQ-SND-745
  footswitch(s: Fields): SwitchDo {
    if (s.do === "snapshot") return { do: s.do, n: whole(s.n, [0, SNAPSHOTS - 1]) };
    const plain = oneOf(s.do, PLAIN_JOBS);
    if (plain) return { do: plain };
    if (s.do !== "block" && s.do !== "hold") return this.unknown(s);
    const b = this.at(s.at);
    if (!b) return { do: "none" };
    if (s.do === "block") return { do: s.do, block: b.key };
    return { do: s.do, block: b.key, param: this.names(b).label(numberOf(s.param)) };
  }
  // TRLC-LINKS: REQ-SND-936
  private keepPedal(m: Fields, pedal: PedalMap["pedal"]): void {
    if (typeof m.do === "string" && m.do !== "param" && m.do !== "none")
      this.kept.pedals = { ...this.kept.pedals, [pedal]: this.keep(m) };
  }
  // TRLC-LINKS: REQ-SND-690, REQ-SND-691, REQ-SND-743, REQ-SND-746
  pedal(m: Fields, n: number): PedalMap[] {
    const pedal = n ? 2 : 1;
    this.keepPedal(m, pedal);
    const b = m.do === "param" ? this.at(m.at) : undefined;
    if (!b) return [];
    const names = this.names(b);
    const k = numberOf(m.param);
    const q = names.param(k);
    if (!q && names.controls) return [];
    const value = (u: number) => (q ? fromPos(q, q.scale, u) : u);
    const ends = { heel: value(num(m.heel, [0, 1])), toe: value(num(m.toe, [0, 1], 1)) };
    return [{ pedal, block: b.key, param: names.label(k), ...ends }];
  }
}
// TRLC-LINKS: REQ-SND-690, REQ-SND-743, REQ-SND-747
function pattern(f: Fields): Pattern {
  const steps = whole(f.steps, [1, 32], 16);
  const lanes = itemsOf(f.lanes, LANES.length).map((l) => itemsOf(l, steps));
  const lane = (l: number) => Array.from({ length: steps }, (_, s) => whole(lanes[l]?.[s], [0, 127]));
  return { steps, lanes: LANES.map((_, l) => lane(l)) };
}
// TRLC-LINKS: REQ-SND-690, REQ-SND-743
function parse(json: string): Fields {
  const f = fieldsOf(JSON.parse(json));
  if (f.v !== 1 || typeof f.parts !== "object" || !f.parts) throw new Error("This is not a preset file.");
  return f;
}
// TRLC-LINKS: REQ-SND-690, REQ-SND-743
function midiOf(m: Fields): Preset["midi"] {
  return { plays: oneOf(m.plays, ["keys", "drums"]) ?? null, channel: whole(m.channel, [0, 16]) };
}
/** Read a preset file or the unit's answer. Every value is checked; blocks of unknown sounds stay. */
// TRLC-LINKS: REQ-SND-690, REQ-SND-743
export function fromFile(json: string, info: InfoOf): Preset {
  const f = parse(json);
  const r = new PresetReader(textOf(f.name, LONGEST_NAME), info);
  const parts = fieldsOf(f.parts);
  for (const k of PARTS) r.part(k, fieldsOf(parts[k]));
  r.keys(fieldsOf(parts.keys));
  r.drums(fieldsOf(parts.drums));
  itemsOf(f.snapshots, SNAPSHOTS).forEach((s, n) => r.snapshot(fieldsOf(s), n));
  const snapshot = whole(f.snapshot, [0, SNAPSHOTS - 1]);
  r.findUnused(snapshot);
  const switches = itemsOf(f.footswitches, SWITCHES).map((s) => r.footswitch(fieldsOf(s)));
  const pedals = itemsOf(f.pedals, 2).flatMap((m, n) => r.pedal(fieldsOf(m), n));
  const kept = r.others(f);
  return {
    ...r.p,
    tempo: num(f.tempo, [20, 300], 120),
    snapshot,
    midi: midiOf(fieldsOf(f.midi_source)),
    switches: r.p.switches.map((s, i) => switches[i] ?? s),
    pedals,
    ...(kept ? { kept } : {}),
  };
}
