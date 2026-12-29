// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The ready presets against the library: what they name is there, and each can be heard.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { Chain, ModuleNode, type ModuleSpec } from "../src/audio/dsp.ts";
import { patternPhrase, phrase } from "../src/audio/phrases.ts";
import { render } from "../src/audio/print.ts";
import { collect } from "../src/lib/bundle.ts";
import { specOf } from "../src/lib/faustmodule.ts";
import type { ModuleInfo } from "../src/lib/faustui.ts";
import type { PresetBlock } from "../src/lib/preset.ts";
import { presetOf, READY, type Ready } from "../src/lib/ready.ts";
import { infoFromC } from "../src/lib/source.ts";
import { compileC, hasEmcc } from "../tools/csound.mjs";
import { BUILD_MS } from "./builder.ts";
import { good } from "./helpers.ts";

const LIBRARY = new URL("../../open-sharc-sounds/library/", import.meta.url);
// TRLC-LINKS: REQ-SND-777
async function shared(name: string): Promise<string | null> {
  const file = new URL(`lib/${name}`, LIBRARY);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}
/** The file of a sound without its ending. */
// TRLC-LINKS: REQ-SND-777
function pathOf(module: string): string {
  return fileURLToPath(new URL(module.replace("org.openhelix.", "").replace(".", "/"), LIBRARY));
}
// TRLC-LINKS: REQ-SND-777
function isInC({ module }: Pick<PresetBlock, "module">): boolean {
  return existsSync(`${pathOf(module)}.c`);
}
// TRLC-LINKS: REQ-SND-777, REQ-SND-783
function builtFromC(path: string): { info: ModuleInfo; spec: ModuleSpec } {
  const info = infoFromC(readFileSync(`${path}.c`, "utf8"), readFileSync(`${path}.ui.json`, "utf8"));
  const { code, shape } = compileC(`${path}.c`, 0, info);
  return { info, spec: specOf(info, { key: "", main: { ...shape.main, code }, effect: null, second: null }) };
}
// TRLC-LINKS: REQ-SND-777
async function nodeOf(b: PresetBlock): Promise<ModuleNode> {
  const path = pathOf(b.module);
  const { info, spec } = isInC(b)
    ? builtFromC(path)
    : await good(await collect(readFileSync(`${path}.dsp`, "utf8"), shared));
  expect(info.module).toBe(b.module);
  expect(Object.keys(b.params).filter((label) => !info.params.some((p) => p.label === label))).toEqual([]);
  return new ModuleNode(spec, 48000, { values: info.params.map((p) => b.params[p.label] ?? p.def) });
}
describe("a ready preset", () => {
  // TRLC-LINKS: REQ-SND-777
  async function isMadeOfSoundsThatAreThereAndIsHeard(r: Ready): Promise<void> {
    const p = presetOf(r, () => "1.0.0");
    expect(p.blocks).toHaveLength(r.chain.length);
    const chain = new Chain(await Promise.all(p.blocks.map(nodeOf)));
    const plays = { guitar: phrase("riff"), keys: phrase("pads"), drums: patternPhrase(p.drums, p.tempo) };
    let most = 0;
    for (const { l } of render(chain, plays[r.part as keyof typeof plays], 6000))
      most = Math.max(most, ...l.map(Math.abs));
    expect(most).toBeGreaterThan(0.05);
    expect(most).toBeLessThan(1);
  }
  /** One with a sound in C needs the compiler for C. */
  // TRLC-LINKS: REQ-SND-777
  function cannotBeBuilt(r: Ready): boolean {
    return !hasEmcc() && presetOf(r, () => "1.0.0").blocks.some(isInC);
  }
  for (const r of READY)
    test.skipIf(cannotBeBuilt(r))(`${r.name} has sounds that are there, and is heard`, { timeout: BUILD_MS }, () =>
      isMadeOfSoundsThatAreThereAndIsHeard(r),
    );
});
