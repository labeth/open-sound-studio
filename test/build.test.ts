// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The preview and the unit's builder with the same sounds: the same controls (the same sound is in
// compare.test.ts).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { Param } from "../src/lib/faustui.ts";
import { CLASSES, readModule, writeModule } from "../src/lib/ohx.ts";
import { infoFromC, setDeclares } from "../src/lib/source.ts";
import { BUILD_MS, describeWithBuilder, SOUNDC } from "./builder.ts";
import { good, parts } from "./helpers.ts";

const dir = mkdtempSync(join(tmpdir(), "studio-build-"));
afterAll(() => rmSync(dir, { recursive: true }));
// TRLC-LINKS: REQ-SND-701
function soundc(...args: string[]) {
  return execFileSync(SOUNDC, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
/** A new sound from the template of a class, as the page makes it, and its file. */
// TRLC-LINKS: REQ-SND-703
function fresh(cls: string): { source: string; file: string } {
  const text = readFileSync(new URL(`../src/templates/${cls}.dsp`, import.meta.url), "utf8");
  const source = setDeclares(text, { name: `New ${cls}`, author: "Test", helix_module: `org.test.${cls}` });
  const file = join(dir, `${cls}.dsp`);
  writeFileSync(file, source);
  return { source, file };
}
/** A parameter in the single precision of the file. */
// TRLC-LINKS: REQ-SND-723
function single(p: Param): Param {
  return { ...p, min: Math.fround(p.min), max: Math.fround(p.max), def: Math.fround(p.def), step: Math.fround(p.step) };
}
describeWithBuilder(() => {
  // TRLC-LINKS: REQ-SND-701, REQ-SND-704, REQ-SND-724
  async function giveTheTemplateTheSamePanel(
    cls:
      | "drive"
      | "amp"
      | "cab"
      | "dynamics"
      | "eq"
      | "modulation"
      | "delay"
      | "reverb"
      | "pitch"
      | "synth"
      | "keys"
      | "drums"
      | "utility",
  ): Promise<void> {
    const { source, file } = fresh(cls);
    const module = join(dir, `${cls}.ohx`);
    soundc("build", file, "-o", module);
    const built = await readModule(readFileSync(module));
    const { info } = await good(source);
    expect(built.ui).toEqual(info.ui);
    expect(built.params).toEqual(info.params.map(single));
    expect(built.header).toMatchObject({ cls, nIn: info.nIn, nOut: info.nOut, size: "normal" });
  }
  test.each(CLASSES.filter((c) => c !== "midi"))(
    "give the %s template the same panel",
    { timeout: BUILD_MS },
    giveTheTemplateTheSamePanel,
  );
  // TRLC-LINKS: REQ-SND-703, REQ-SND-704
  async function giveTheTemplateInCTheSamePanel(): Promise<void> {
    const [source, ui] = ["c", "ui.json"].map((e) => readFileSync(`src/templates/midi.${e}`, "utf8"));
    const named = setDeclares(source, { author: "Test", helix_module: "org.test.midi" });
    writeFileSync(join(dir, "midi.c"), named);
    writeFileSync(join(dir, "midi.ui.json"), ui);
    soundc("build", join(dir, "midi.c"), "-o", join(dir, "midi.ohx"));
    const built = await readModule(readFileSync(join(dir, "midi.ohx")));
    const info = infoFromC(named, ui);
    expect(built.ui).toEqual(info.ui);
    expect(built.params.map((p) => p.label)).toEqual(info.params.map((p) => p.label));
  }
  test("give the C template the same panel", { timeout: BUILD_MS }, giveTheTemplateInCTheSamePanel);
  // TRLC-LINKS: REQ-SND-723, REQ-SND-724
  async function readTheFilesThatThePageWrites(): Promise<void> {
    const real = await readModule(new Uint8Array(readFileSync("test/files/clean_boost.ohx")));
    const file = join(dir, "page.ohx");
    writeFileSync(
      file,
      await writeModule({ ...real, source: parts.source, presets: [{ name: "Up", params: { Gain: 6 } }] }, null),
    );
    expect(soundc("source", file)).toBe(parts.source);
  }
  test("read the files that the page writes", readTheFilesThatThePageWrites);
});
