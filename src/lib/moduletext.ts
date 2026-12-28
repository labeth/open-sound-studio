// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The JSON parts of a sound module: its control panel and its presets. A file may come from anybody,
// so both are held to the rules that the unit's own reader has (soundpack, module.rs).
import { DecodeError } from "./bytes.ts";
import type { ModuleUi, Param } from "./faustui.ts";
import { LIMITS } from "./limits.ts";

/** A setting that travels with the sound: values by the label of the control. */
export interface ModulePreset {
  name: string;
  params: Record<string, number>;
}
type Json = Record<string, unknown>;
const MAX_METERS = 4;
const WIDGETS = ["knob", "slider", "menu", "radio", "switch", "button", "meter", "number"];
const utf8 = new TextDecoder("utf-8", { fatal: true });

// TRLC-LINKS: REQ-SND-724
function check(ok: boolean, what: string): void {
  if (!ok) throw new DecodeError(`${what} of this sound is not valid.`);
}
// TRLC-LINKS: REQ-SND-724
function isObject(x: unknown): x is Json {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
// TRLC-LINKS: REQ-SND-724
function list(x: unknown): Json[] {
  return Array.isArray(x) ? x.filter(isObject) : [];
}
// TRLC-LINKS: REQ-SND-724
function parse(b: Uint8Array, what: string): Json {
  let j: unknown = null;
  try {
    j = JSON.parse(utf8.decode(b));
  } catch {
    // told below, in words for the player
  }
  check(isObject(j) && j.v === 1, what);
  return j as Json;
}
/** Is this a place among `n` parameters or meters? */
// TRLC-LINKS: REQ-SND-724
function isIndex(p: unknown, n: number): boolean {
  return Number.isInteger(p) && (p as number) >= 0 && (p as number) < n;
}
// TRLC-LINKS: REQ-SND-724
function checkItem(it: Json, params: number): void {
  check(WIDGETS.includes(it.widget as string), "The kind of a control");
  check(typeof it.label === "string", "The name of a control");
  check(isIndex(it.p, it.widget === "meter" ? MAX_METERS : params), "The number of a control");
  check(it.choices === undefined || isChoices(it.choices), "The list of a control");
}
// TRLC-LINKS: REQ-SND-724
function isChoices(x: unknown): boolean {
  return Array.isArray(x) && x.length > 0 && x.every((c) => typeof c?.[0] === "string" && Number.isFinite(c[1]));
}
// TRLC-LINKS: REQ-SND-970
function checkMost(n: number, most: number, what: string): void {
  if (n > most) throw new DecodeError(`This sound has ${n} ${what}; a sound can have ${most}.`);
}
/** The control panel of a sound with `params` parameters. */
// ENGMODEL-LINKS: IF-SND-MODULE-UI, DO-SND-MODULE-UI
// TRLC-LINKS: REQ-SND-724, REQ-SND-970
export function readUi(b: Uint8Array, params: number): ModuleUi {
  checkMost(b.length, LIMITS.file.uiBytes, "bytes of user interface");
  const ui = parse(b, "The control panel");
  check(typeof ui.name === "string", "The name");
  check(Array.isArray(ui.pages), "The control panel");
  const pages = list(ui.pages);
  check(
    pages.every((p) => Array.isArray(p.items)),
    "A page",
  );
  for (const it of pages.flatMap((p) => list(p.items))) checkItem(it, params);
  return ui as unknown as ModuleUi;
}

// TRLC-LINKS: REQ-SND-723
export function presetsText(module: string, presets: ModulePreset[]): string | null {
  return presets.length ? JSON.stringify({ v: 1, module, presets }) : null;
}
/** Presets of a sound that has been edited: values of controls that are gone go, and the others stay in range. */
// TRLC-LINKS: REQ-SND-727
export function fitPresets(presets: ModulePreset[], params: Param[]): ModulePreset[] {
  const by = new Map(params.map((q) => [q.label, q]));
  const value = (label: string, v: number): [string, number][] => {
    const q = by.get(label);
    return q ? [[label, Math.min(q.max, Math.max(q.min, v))]] : [];
  };
  return presets.map((p) => ({
    name: p.name,
    params: Object.fromEntries(Object.entries(p.params).flatMap(([l, v]) => value(l, v))),
  }));
}
// TRLC-LINKS: REQ-SND-724
function inRange(q: Param | undefined, v: unknown): boolean {
  return q !== undefined && typeof v === "number" && Math.min(q.max, Math.max(q.min, v)) === v;
}
// TRLC-LINKS: REQ-SND-724
function checkPreset(p: Json, params: Map<string, Param>): void {
  check(typeof p.name === "string" && p.name !== "", "The name of a preset");
  check(isObject(p.params), "A preset");
  for (const [label, v] of Object.entries(p.params as Json)) {
    check(inRange(params.get(label), v), `The preset value of ${label}`);
  }
}
// TRLC-LINKS: REQ-SND-724, REQ-SND-970
export function readPresets(b: Uint8Array | undefined, of: { module: string; params: Param[] }): ModulePreset[] {
  if (!b) return [];
  checkMost(b.length, LIMITS.file.settingsBytes, "bytes of ready-made settings");
  const j = parse(b, "The list of presets");
  check(j.module === of.module, "The list of presets");
  const params = new Map(of.params.map((q) => [q.label, q]));
  const presets = list(j.presets);
  checkMost(presets.length, LIMITS.file.settingsMost, "ready-made settings");
  for (const p of presets) checkPreset(p, params);
  return presets as unknown as ModulePreset[];
}
