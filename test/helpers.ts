// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What several tests share: the compiler, a module file, and short ways to run a sound.

import { Chain, ModuleNode } from "../src/audio/dsp.ts";
import { render } from "../src/audio/print.ts";
import { compileSound, type FaustCompiler } from "../src/lib/faustmodule.ts";
import type { Param } from "../src/lib/faustui.ts";
import { type ModuleParts, writeParams } from "../src/lib/ohx.ts";
import { loadFaust } from "../tools/copy-faust.mjs";

let made: Promise<FaustCompiler> | null = null;
// TRLC-LINKS: REQ-SND-701
export function faust(): Promise<FaustCompiler> {
  return (made ??= loadFaust());
}
// TRLC-LINKS: REQ-SND-701
export async function compile(source: string) {
  return compileSound(await faust(), source, "test");
}
// TRLC-LINKS: REQ-SND-701
export async function good(source: string) {
  const r = await compile(source);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  return r;
}
// TRLC-LINKS: REQ-SND-702
export async function refusal(source: string) {
  const r = await compile(source);
  if (r.ok) throw new Error("The source compiled.");
  return r.diagnostics;
}
// TRLC-LINKS: REQ-SND-708
export async function node(source: string): Promise<ModuleNode> {
  return new ModuleNode((await good(source)).spec, 48000);
}
/** Sample `at` of the left channel in each of the next blocks. */
// TRLC-LINKS: REQ-SND-708
export function samples(n: ModuleNode, blocks: number, at = 0): number[] {
  const out: number[] = [];
  for (const o of render(new Chain([n]), null, blocks)) out.push(o.l[at]);
  return out;
}
/** A DSP image without code: its header, the class, and the table of these parameters. */
// TRLC-LINKS: REQ-SND-977
export function imageOf(params: Param[]): Uint8Array {
  const table = writeParams(params);
  const image = new Uint8Array(4 * (16 + 12) + 16 * params.length);
  const v = new DataView(image.buffer);
  v.setUint32(4 * 5, 12 + 4 * params.length, true); // words of data
  v.setUint32(4 * 14, params.length, true);
  v.setUint32(4 * (16 + 4), 12, true); // where the table is
  params.forEach((_, k) => {
    const at = 4 * 28 + 16 * k;
    image.set(table.subarray(20 * k, 20 * k + 12), at);
    image.set(table.subarray(20 * k + 16, 20 * k + 20), at + 12);
  });
  return image;
}
const TIME: Param = {
  label: "Time",
  min: 20,
  max: 1000,
  def: 380,
  step: 1,
  smooth: true,
  integer: true,
  tempo: false,
};
export const parts: ModuleParts = {
  header: {
    nIn: 1,
    nOut: 2,
    cls: "delay",
    events: 0,
    emits: 0,
    stateInt: 100,
    stateExt: 9000,
    cycles: 4200,
    cyclesBound: 5000,
    codeWords48: 321,
    experimental: false,
    unfinished: false,
    size: "normal",
    irSamples: 0,
  },
  params: [TIME],
  ui: {
    v: 1,
    name: "Écho",
    class: "delay",
    pages: [{ title: "Main", items: [{ p: 0, label: "Time", widget: "knob", unit: "ms" }] }],
    look: { color: "#3ba7db", icon: "delay" },
  },
  meta: { name: "Écho", module: "org.example.delay.echo", version: "1.2.0" },
  licence: { spdx: "GPL-3.0-or-later", author: "A", title: "Écho", redistributable: true },
  source: "process = _;",
  presets: [{ name: "Slap", params: { Time: 90 } }],
  images: [imageOf([TIME])],
};
/** The sound above with these parts, and with an image that has its parameters. */
// TRLC-LINKS: REQ-SND-977
export function partsWith(p: Partial<ModuleParts>): ModuleParts {
  return { ...parts, images: [imageOf(p.params ?? parts.params)], ...p };
}
