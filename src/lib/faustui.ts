// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// From the UI description that Faust writes to the parameters and pages of a module
// (docs/sound-modules.md §4). The unit's builder follows the same rules.

import { namesOf } from "./names.ts";
import type { SoundClass } from "./ohx.ts";
import { CLASSES } from "./ohx.ts";
import { effectFault, faultsOf, isFollowed, isWheel, voicesOf } from "./polyphony.ts";

export type Widget = "knob" | "slider" | "menu" | "radio" | "switch" | "button" | "meter" | "number";

export interface UiItem {
  /** Parameter index; for a meter, the meter index. */
  p: number;
  label: string;
  widget: Widget;
  unit?: string;
  scale?: "lin" | "log" | "exp";
  choices?: [string, number][];
  tip?: string;
  /** Meters have no parameter record, so their range is here. */
  min?: number;
  max?: number;
}
export interface UiPage {
  title: string;
  items: UiItem[];
}
export interface ModuleUi {
  v: 1;
  name: string;
  class: SoundClass;
  pages: UiPage[];
  look: { color: string; icon: string };
}
export interface Param {
  label: string;
  min: number;
  max: number;
  def: number;
  step: number;
  smooth: boolean;
  integer: boolean;
  tempo: boolean;
  /** Not a number to turn but a choice from the library: an impulse response or a neural model. */
  resource?: "ir" | "model";
  /** A switch: while it is on the sound holds its level on purpose, such as a freeze. */
  hold?: true;
}

/** Where each value lives in the compiled program: part 0 is the voice, part 1 `effect`. */
export interface Slot {
  part: 0 | 1;
  index: number;
}
/** A control of the pitch wheel, which stays in its range. */
export interface WheelSlot extends Slot {
  min: number;
  max: number;
}
export interface DrumKey extends Slot {
  note: number;
  label: string;
}
/** A control that follows a MIDI controller, over its whole range. */
export interface Follower extends Slot {
  n: number;
  min: number;
  max: number;
}
export interface FaustItem {
  type: string;
  label: string;
  items?: FaustItem[];
  index?: number;
  meta?: Record<string, string>[];
  init?: number;
  min?: number;
  max?: number;
  step?: number;
}
export interface FaustJson {
  name: string;
  size: number;
  inputs: number;
  outputs: number;
  meta?: Record<string, string>[];
  ui: FaustItem[];
}

/** Room a sound takes: a share of a DSP, a DSP for itself, or both. */
export type SoundSize = "normal" | "large" | "unit";
// TRLC-LINKS: REQ-SND-733
export function sizeOf(declared: string): SoundSize {
  return declared === "large" || declared === "unit" ? declared : "normal";
}
/** `factor`: a control of the pitch wheel that is a factor for the frequency; `bend` is in semitones. */
export type WheelControl = "bend" | "factor";
export type VoiceControl = "freq" | "key" | "gain" | "vel" | "gate" | "mod" | "sustain";
export interface ModuleInfo {
  title: string;
  module: string;
  cls: SoundClass;
  author: string;
  license: string;
  version: string;
  description: string;
  tags: string[];
  nIn: number;
  nOut: number;
  voices: number;
  size: SoundSize;
  /** The checks find no fault, and it does not reach its goals yet: its description says what does not work. */
  unfinished: boolean;
  /** The most samples of an impulse response that it plays; 0 is all. */
  irSamples: number;
  params: Param[];
  /** The places of each parameter: two when the voices and `effect` share a control. */
  slots: Slot[][];
  ui: ModuleUi;
  meters: Slot[];
  drumKeys: DrumKey[];
  /** Voice controls driven by notes, not by the player. */
  voice: Partial<Record<VoiceControl, Slot[]> & Record<WheelControl, WheelSlot[]>>;
  /** Left out when there is none. */
  controllers?: Follower[];
  problems: string[];
}

export const CLASS_COLOR: Record<SoundClass, string> = {
  drive: "#e4572e",
  amp: "#d98e04",
  cab: "#a8773a",
  dynamics: "#4c9f70",
  eq: "#2fa3a0",
  modulation: "#5b7fde",
  delay: "#3ba7db",
  reverb: "#8a6fe0",
  pitch: "#c65bcf",
  synth: "#e0559a",
  keys: "#c9b458",
  drums: "#e07a5f",
  utility: "#8c96a0",
  midi: "#6bbf3f",
};

const VOICE = ["freq", "key", "gain", "vel", "gate", "bend", "mod", "sustain"] as const;
export const MAX_PARAMS = 40;
const MAX_METERS = 4;
const PAGE = 6;
type Meta = Record<string, string>;
// TRLC-LINKS: REQ-SND-704
function flat(m: Meta[] = []): Meta {
  return Object.assign({}, ...m);
}
// TRLC-LINKS: REQ-SND-704
function isGroup(it: FaustItem): boolean {
  return /group$/.test(it.type);
}

/** `menu{'Off':0;'On':1}` -> [["Off",0],["On",1]] */
// TRLC-LINKS: REQ-SND-704
export function parseChoices(style: string): [string, number][] {
  return [...style.matchAll(/'((?:[^'\\]|\\.)*)'\s*:\s*(-?[\d.]+(?:e-?\d+)?)/gi)].map((m) => [m[1], Number(m[2])]);
}

const BY_TYPE: Record<string, Widget> = { checkbox: "switch", button: "button", nentry: "number", vslider: "slider" };
const BY_STYLE: Record<string, Widget> = { menu: "menu", radio: "radio", knob: "knob", numerical: "number" };
const TOGGLES = ["button", "checkbox"];
/** A list without choices is a number. */
// TRLC-LINKS: REQ-SND-704
function widgetOf(it: FaustItem, style: string): Widget {
  const by = TOGGLES.includes(it.type) ? undefined : BY_STYLE[/^\w*/.exec(style)![0]];
  const list = by === "menu" || by === "radio";
  if (list && !parseChoices(style).length) return "number";
  return by ?? BY_TYPE[it.type] ?? "knob";
}

const isClass = (c: string): c is SoundClass => (CLASSES as readonly string[]).includes(c);
/** The class a program declares, or a guess from its inputs. */
// TRLC-LINKS: REQ-SND-704
function classOf(meta: Meta, nIn: number, problems: string[]): SoundClass {
  const c = meta.helix_class ?? "";
  if (isClass(c)) return c;
  const guess = nIn === 0 ? "synth" : "utility";
  problems.push(c ? `"${c}" is not a sound class.` : `No class declared. Add: declare helix_class "${guess}";`);
  return guess;
}
// TRLC-LINKS: REQ-SND-704
function tagList(tags = ""): string[] {
  return tags
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

const NO_META = {
  helix_module: "",
  author: "",
  license: "",
  version: "1.0.0",
  description: "",
  nvoices: "",
  options: "",
  tags: "",
  helix_size: "",
  helix_unfinished: "",
  helix_ir_samples: "0",
};
/** The module without its controls. */
// TRLC-LINKS: REQ-SND-704
function describe(main: FaustJson, nOut: number): ModuleInfo {
  const own = flat(main.meta);
  const meta = { ...NO_META, ...own };
  const { count, problems } = voicesOf(meta.nvoices, meta.options);
  const cls = classOf(own, main.inputs, problems);
  const title = own.name || main.name || "Untitled";
  return {
    title,
    cls,
    problems,
    module: meta.helix_module,
    author: meta.author,
    license: meta.license,
    version: meta.version,
    description: meta.description,
    tags: tagList(meta.tags),
    nIn: main.inputs,
    nOut,
    voices: count,
    size: sizeOf(meta.helix_size),
    unfinished: meta.helix_unfinished === "1",
    irSamples: Math.max(0, Number(meta.helix_ir_samples) || 0),
    params: [],
    slots: [],
    meters: [],
    drumKeys: [],
    voice: {},
    ui: { v: 1, name: title, class: cls, pages: [], look: { color: CLASS_COLOR[cls], icon: cls } },
  };
}

/** A control, the program it is in, and the top-level group around it. */
interface Found {
  it: FaustItem;
  part: 0 | 1;
  group: string;
  path: string[];
}
type Place = Omit<Found, "it"> & { depth: number };
/** Faust's name of a group without one. */
const NAMELESS = "0x00";
/** The controls in order. The whole panel is one group; a group inside it is a page, and deeper ones are not. */
// TRLC-LINKS: REQ-SND-704
function found(items: FaustItem[], at: Place): Found[] {
  const { part, group, path } = at;
  return items.flatMap((it) =>
    isGroup(it) ? found(it.items ?? [], inside(at, it.label.trim())) : [{ it, part, group, path }],
  );
}
/** The place inside a group; the outermost and those without a name do not count. */
// TRLC-LINKS: REQ-SND-704, REQ-SND-131
function inside(at: Place, label: string): Place {
  const depth = at.depth + 1;
  if (at.depth === 0 || ["", NAMELESS].includes(label)) return { ...at, depth };
  return { part: at.part, group: at.depth === 1 ? label : at.group, path: [...at.path, label], depth };
}

/** Faust sorts the orders of a group as text: 10 comes before 2, but not before 02. */
// TRLC-LINKS: REQ-SND-704
function misordered(items: FaustItem[]): string[] {
  const orders = items.map((it) => ({ it, n: Object.keys(flat(it.meta)).find((k) => /^\d+$/.test(k)) }));
  const most = Math.max(...orders.map((o) => o.n?.length ?? 0));
  const short = orders.find((o) => o.n && o.n.length < most);
  const inside = items.flatMap((it) => misordered(it.items ?? []));
  if (!short?.n) return inside;
  const { it, n } = short;
  return [
    `${it.label.trim()}: write its order [${n}] as [${n.padStart(most, "0")}], as long as the others.`,
    ...inside,
  ];
}
/** What a control of the voices is to notes; the pitch wheel is known by its metadata too. */
// TRLC-LINKS: REQ-SND-709
function voiceName(it: FaustItem): (typeof VOICE)[number] | undefined {
  const wheel = midiOf(it).some(isWheel);
  const label = it.label.trim() === "velocity" ? "vel" : it.label.trim();
  return VOICE.find((name) => name === label) ?? (wheel ? "bend" : undefined);
}
// TRLC-LINKS: REQ-SND-099
function midiOf(it: FaustItem): string[] {
  return (it.meta ?? []).flatMap((m) => m.midi?.trim() ?? []);
}
/** Collects the controls of a program and its `effect`. */
class Reader {
  readonly info: ModuleInfo;
  /** Where the controls of the pitch wheel rest. */
  readonly rests: number[] = [];
  // TRLC-LINKS: REQ-SND-704
  constructor(info: ModuleInfo) {
    this.info = info;
  }
  // TRLC-LINKS: REQ-SND-704
  read({ it, part, group }: Found): void {
    const slot: Slot = { part, index: it.index ?? 0 };
    this.unfollowed(it, part);
    if (it.type.endsWith("bargraph")) this.meter(it, slot, group);
    else if (!this.driven(it, slot)) this.control(it, slot, group);
  }
  // TRLC-LINKS: REQ-SND-099
  private unfollowed(it: FaustItem, part: 0 | 1): void {
    const voices = this.info.voices > 0 && part === 0;
    for (const text of midiOf(it).filter((t) => !isFollowed(t, voices)))
      this.info.problems.push(`${it.label.trim()}: it does not follow [midi:${text}] here.`);
  }
  /** Pages of six: a meter takes a place like a control, as on the unit's screen. */
  // TRLC-LINKS: REQ-SND-704
  private show(title: string, item: UiItem): void {
    const { pages } = this.info.ui;
    const early = pages.find((g) => g.title === title)?.items.find((x) => x.widget === "meter");
    if (early && item.widget !== "meter")
      this.info.problems.push(
        `The meter "${early.label}" comes before the control "${item.label}" of its group: order it after the controls.`,
      );
    const last = pages.at(-1);
    if (last?.title === title && last.items.length < PAGE) last.items.push(item);
    else pages.push({ title, items: [item] });
  }
  // TRLC-LINKS: REQ-SND-704, REQ-SND-714
  private meter(it: FaustItem, slot: Slot, group: string): void {
    const { meters, problems } = this.info;
    if (meters.length >= MAX_METERS)
      return void problems.push(`Meter "${it.label}" is left out: a module has at most ${MAX_METERS}.`);
    this.show(group, {
      ...shown(it, flat(it.meta), meters.length),
      widget: "meter",
      min: it.min ?? 0,
      max: it.max ?? 1,
    });
    meters.push(slot);
  }
  /** Controls that notes drive: drum keys, and the voice controls of an instrument. */
  // TRLC-LINKS: REQ-SND-709, REQ-SND-710
  private driven(it: FaustItem, slot: Slot): boolean {
    return this.info.voices > 0 ? this.voiceControl(it, slot) : this.drumKey(it, slot);
  }
  // TRLC-LINKS: REQ-SND-709
  private voiceControl(it: FaustItem, slot: Slot): boolean {
    const own = slot.part === 0 ? voiceName(it) : undefined;
    if (own === "bend") this.wheel(it, slot);
    else if (own) (this.info.voice[own] ??= []).push(slot);
    return own !== undefined;
  }
  // TRLC-LINKS: REQ-SND-709
  private wheel({ init = 0, min = 0, max = 0 }: FaustItem, slot: Slot): void {
    this.rests.push(init);
    (this.info.voice[init === 1 ? "factor" : "bend"] ??= []).push({ ...slot, min, max });
  }
  // TRLC-LINKS: REQ-SND-710
  private drumKey(it: FaustItem, slot: Slot): boolean {
    const keys = (it.meta ?? []).flatMap((m) => /^key\s+(\d+)/.exec(m.midi ?? "")?.[1] ?? []).map(Number);
    this.info.drumKeys.push(...keys.map((note) => ({ ...slot, note, label: it.label.trim() })));
    return keys.length > 0;
  }
  // TRLC-LINKS: REQ-SND-704
  private control(it: FaustItem, slot: Slot, group: string): void {
    const { params, slots, problems } = this.info;
    const meta = flat(it.meta);
    const q = param(it, meta);
    this.follows(it, q, slot);
    problems.push(...mistakes(it, q, meta));
    const twin = params.findIndex((x) => x.label === q.label);
    if (twin >= 0) return this.again(twin, q, slot);
    if (params.length >= MAX_PARAMS)
      return void problems.push(`Control "${q.label}" is left out: a module has at most ${MAX_PARAMS}.`);
    if (meta.hidden !== "1" && !q.tempo) this.show(group, shown(it, meta, params.length));
    params.push(q);
    slots.push([slot]);
  }
  // TRLC-LINKS: REQ-SND-940
  private follows(it: FaustItem, { min, max }: Param, slot: Slot): void {
    for (const m of it.meta ?? []) {
      const n = /^\s*ctrl\s+(\d+)(?!\S)/.exec(m.midi ?? "")?.[1];
      if (n) (this.info.controllers ??= []).push({ ...slot, n: Number(n), min, max });
    }
  }
  /** A label that is there already: the same control in the voices and in `effect`, or a mistake. */
  // TRLC-LINKS: REQ-SND-704
  private again(twin: number, q: Param, slot: Slot): void {
    const { params, slots, problems } = this.info;
    const same = JSON.stringify(params[twin]) === JSON.stringify(q);
    if (same && slots[twin].every((s) => s.part !== slot.part)) slots[twin].push(slot);
    else problems.push(`Two controls are named "${q.label}", and no group tells them apart.`);
  }
}
// TRLC-LINKS: REQ-SND-704
function unit(m: Meta): { unit?: string } {
  return m.unit ? { unit: m.unit } : {};
}
// TRLC-LINKS: REQ-SND-704, REQ-SND-728
function resource(m: Meta): Pick<Param, "resource"> {
  return m.resource === "ir" || m.resource === "model" ? { resource: m.resource } : {};
}
// TRLC-LINKS: REQ-SND-704
function hold(m: Meta): Pick<Param, "hold"> {
  return m.hold !== undefined ? { hold: true } : {};
}
// TRLC-LINKS: REQ-SND-704
function isTempo(it: FaustItem): boolean {
  return it.label.trim() === "tempo";
}
/** Whole numbers only: a switch, a list of whole numbers, or a number box with whole steps. */
// TRLC-LINKS: REQ-SND-704
function isInteger(it: FaustItem, range: number[], step: number): boolean {
  const choices = parseChoices(flat(it.meta).style ?? "").map(([, v]) => v);
  if (![...range, ...choices].every(Number.isInteger)) return false;
  const stepped = it.type === "nentry" && step >= 1 && Number.isInteger(step);
  return stepped || choices.length > 0 || TOGGLES.includes(it.type);
}
/** Controls that glide to a new value. */
// TRLC-LINKS: REQ-SND-704, REQ-SND-708
function glides(it: FaustItem, meta: Meta): boolean {
  return !isTempo(it) && meta.smooth !== "0" && !parseChoices(meta.style ?? "").length;
}
/** The parameter record of a control. */
// TRLC-LINKS: REQ-SND-704
function param(it: FaustItem, meta: Meta): Param {
  const {
    min,
    max,
    init: def,
    step,
  } = { min: 0, max: 1, init: 0, step: 0, ...it, ...(TOGGLES.includes(it.type) ? { step: 1 } : {}) };
  const tempo = isTempo(it);
  const integer = !tempo && isInteger(it, [min, max, def], step);
  return {
    label: it.label.trim(),
    min,
    max,
    def,
    step,
    integer,
    tempo,
    smooth: !integer && glides(it, meta),
    ...resource(meta),
    ...hold(meta),
  };
}
/** What a control says of itself but cannot be. */
// TRLC-LINKS: REQ-SND-704, REQ-SND-728
function mistakes(it: FaustItem, q: Param, meta: Meta): string[] {
  const said: string[] = [];
  if (q.resource && !q.integer) said.push(`${q.label}: a choice of the library needs an nentry with whole numbers.`);
  if (q.hold && (meta.hold !== "1" || it.type !== "checkbox")) said.push(`${q.label}: [hold:1] needs a checkbox.`);
  return said;
}
/** How a control is shown. */
// TRLC-LINKS: REQ-SND-704
function shown(it: FaustItem, meta: Meta, p: number): UiItem {
  const style = meta.style ?? "";
  const choices = parseChoices(style);
  const { scale } = meta;
  return {
    p,
    label: it.label.trim(),
    widget: widgetOf(it, style),
    ...unit(meta),
    scale: scale === "log" || scale === "exp" ? scale : "lin",
    ...(choices.length ? { choices } : {}),
    ...(meta.tooltip ? { tip: meta.tooltip } : {}),
  };
}

const NO_VOICES =
  'No key plays this sound: "freq" and "gate" are ordinary controls. For a sound with 8 voices, add the line: declare nvoices "8";';
/** Written for notes, as Faust's own instruments are, whose number of voices is often left out. */
// TRLC-LINKS: REQ-SND-704, REQ-SND-709
function awaitsNotes({ voices, params }: ModuleInfo): boolean {
  const has = (...names: string[]) => params.some((p) => names.includes(p.label));
  return voices === 0 && has("freq", "key") && has("gate");
}
/** Whether a control is known by its label or by a note, so that it keeps its label. */
// TRLC-LINKS: REQ-SND-131
function isKnown({ it, part }: Found, voices: number): boolean {
  if (it.type.endsWith("bargraph") || ["tempo", "legato"].includes(it.label.trim())) return true;
  if (midiOf(it).some((m) => /^key\s*\d/.test(m))) return true;
  return voices > 0 && part === 0 && voiceName(it) !== undefined;
}
/** The controls with names of their own. */
// TRLC-LINKS: REQ-SND-131
function named(voices: number, all: Found[]): Found[] {
  const free = all.filter((f) => !isKnown(f, voices));
  const names = namesOf(
    free.map(({ it, part, path }) => {
      const { label, ...same } = param(it, flat(it.meta));
      return { label, path, part, same: JSON.stringify(same) };
    }),
  );
  const nameOf = new Map(free.map((f, i) => [f, names[i]]));
  return all.map((f) => ({ ...f, it: { ...f.it, label: nameOf.get(f) ?? f.it.label } }));
}
// TRLC-LINKS: REQ-SND-704
function tooMany(nIn: number, nOut: number): string {
  return `The program has ${nIn} inputs and ${nOut} outputs. A sound has at most two of each: look at the line with process.`;
}
/** What the unit's builder refuses in the whole of a program. */
// TRLC-LINKS: REQ-SND-099, REQ-SND-704
function refused(r: Reader, voice: number, effect: FaustJson | null): string[] {
  const { nIn, nOut, voices } = r.info;
  return [
    ...(voices > 0 ? faultsOf(Object.keys(r.info.voice), r.rests) : []),
    ...(effect ? effectFault(voices, voice, effect.inputs) : []),
    ...(Math.max(nIn, nOut) > 2 ? [tooMany(nIn, nOut)] : []),
    ...(awaitsNotes(r.info) ? [NO_VOICES] : []),
    ...(nOut === 0 ? ["The program has no output."] : []),
  ];
}
// TRLC-LINKS: REQ-SND-704
export function fromFaust(main: FaustJson, effect: FaustJson | null = null): ModuleInfo {
  const info = describe(main, (effect ?? main).outputs);
  const r = new Reader(info);
  const parts: [FaustItem[], 0 | 1][] = [
    [main.ui, 0],
    [effect?.ui ?? [], 1],
  ];
  info.problems.push(...parts.flatMap(([ui]) => misordered(ui)));
  for (const f of named(
    info.voices,
    parts.flatMap(([ui, part]) => found(ui, { part, group: "", path: [], depth: 0 })),
  ))
    r.read(f);
  info.problems.push(...refused(r, main.outputs, effect));
  return info;
}

/** `declare key "value";` lines, for C modules and for programs that do not compile. */
// TRLC-LINKS: REQ-SND-704
export function declares(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/declare\s+(\w+)\s+"((?:[^"\\]|\\.)*)"\s*;/g)) out[m[1]] = m[2];
  return out;
}
