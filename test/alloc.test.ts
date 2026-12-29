// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The same events to the page's voices and to the unit's (crates/soundc/c/voices.h, compiled here).
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Allocator, QUIET_BLOCKS } from "../src/audio/alloc.ts";

const at = (p: string) => join(import.meta.dirname, p);
/** What the unit's voices do with the events. */
// TRLC-LINKS: REQ-SND-709
function onTheUnit(voices: number, events: string[]): string[] {
  const program = join(mkdtempSync(join(tmpdir(), "voices-")), "voices");
  const flags = [`-DHX_NV=${voices}u`, `-I${at("../../open-sharc-sounds/crates/soundpack/abi")}`, "-ffp-contract=off"];
  execFileSync("cc", [...flags, at("files/voices.c"), "-o", program, "-lm"]);
  const out = execFileSync(program, { input: events.join("\n"), encoding: "utf8", maxBuffer: 1 << 26 });
  return out.trimEnd().split("\n");
}
const ACTIONS: Record<string, (a: Allocator, x: number[]) => void> = {
  n: (a, [note, vel, legato]) => {
    a.legato = legato === 1;
    a.noteOn({ note, vel });
  },
  f: (a, [note, legato]) => {
    a.legato = legato === 1;
    a.noteOff(note);
  },
  s: (a, [on]) => a.sustain(on === 1),
  a: (a) => a.allOff(),
};
// TRLC-LINKS: REQ-SND-709
function block(a: Allocator, peak: number): string {
  const one = (_: unknown, k: number) => {
    a.step(k);
    const v = a.voices[k];
    if (!v.asleep) a.listen(k, peak);
    return `${v.gate} ${Math.fround(v.freq).toFixed(2)} ${v.gain.toFixed(2)} ${+v.asleep} `;
  };
  return a.voices.map(one).join("");
}
// TRLC-LINKS: REQ-SND-709
function inThePage(voices: number, events: string[]): string[] {
  const a = new Allocator(voices);
  return events.flatMap((e) => {
    const x = e.slice(1).trim().split(" ").map(Number);
    if (e[0] === "b") return [block(a, x[0])];
    ACTIONS[e[0]](a, x);
    return [];
  });
}
/** Notes, pedal and pauses in an order that is always the same. */
// TRLC-LINKS: REQ-SND-709
function play(count: number): string[] {
  let seed = 7;
  const draw = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 16) % n;
  };
  const blocks = (n: number, peak: number) => Array<string>(n).fill(`b ${peak}`);
  const some = [
    ...Array(4).fill(() => [`n ${40 + draw(14)} ${(1 + draw(4)) / 4} ${draw(2)}`]),
    ...Array(4).fill(() => [`f ${40 + draw(14)} ${draw(2)}`]),
    () => [`s ${draw(2)}`],
    () => (draw(8) ? [] : ["a"]),
    () => blocks(1 + draw(3), 0.5),
    () => blocks(1 + draw(2), 0),
    () => (draw(6) ? [] : blocks(QUIET_BLOCKS - 2 + draw(5), 0)),
  ] as (() => string[])[];
  return [...Array.from({ length: count }, () => some[draw(some.length)]()).flat(), "b 0"];
}
// TRLC-LINKS: REQ-SND-709
function theVoicesOfThePageAreThoseOfTheUnit(voices: number): void {
  const events = play(6000);
  const [page, unit] = [inThePage(voices, events), onTheUnit(voices, events)];
  const first = page.findIndex((l, i) => l.trimEnd() !== unit[i].trimEnd());
  expect(first < 0 ? "same" : { block: first, page: page[first], unit: unit[first] }).toBe("same");
  expect(page).toHaveLength(unit.length);
}
test.each([1, 2, 6])(
  "with %i voices, the page and the unit play the same events alike",
  theVoicesOfThePageAreThoseOfTheUnit,
);
