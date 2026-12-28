// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The keys part plays what the unit would play. The numbers are those of the unit's app/keys.rs.
import { describe, expect, test } from "vitest";
import { PlayedKeys } from "../src/lib/keysetup.ts";
import type { KeysSetup } from "../src/lib/preset.ts";

const setup = (s: Partial<KeysSetup>): KeysSetup => ({ octave: 0, bend: 2, velocity: "linear", ...s });
const on = (note: number, vel = 0.5) => ({ t: "on", note, vel }) as const;
describe("the keys part", () => {
  // TRLC-LINKS: REQ-SND-938
  function transposes(): void {
    const k = new PlayedKeys();
    expect(k.through(on(60), setup({ octave: -1 }))).toEqual(on(48));
    expect(k.through({ t: "off", note: 60 }, setup({ octave: 2 }))).toEqual({ t: "off", note: 48 }); // changed meanwhile
    expect(k.through(on(120), setup({ octave: 1 }))).toBeNull();
    expect(k.through(on(5), setup({ octave: -1 }))).toBeNull();
    expect(k.through(on(60), null)).toEqual(on(60));
  }
  test("transposes, and a key ends the note that it began", transposes);
  // TRLC-LINKS: REQ-SND-938
  function hasItsTouch(): void {
    const vel = (velocity: KeysSetup["velocity"]) =>
      (new PlayedKeys().through(on(60, 0.25), setup({ velocity })) as { vel: number }).vel;
    expect([vel("linear"), vel("soft"), vel("hard"), vel(127)]).toEqual([0.25, 0.5, 0.0625, 1]);
  }
  test("has its velocity curve", hasItsTouch);
  // TRLC-LINKS: REQ-SND-938
  function bendsAsFarAsItSays(): void {
    const k = new PlayedKeys();
    expect(k.through({ t: "bend", semitones: -2 }, setup({ bend: 12 }))).toEqual({ t: "bend", semitones: -12 });
    expect(k.through({ t: "mod", value: 1 }, setup({}))).toEqual({ t: "mod", value: 1 });
  }
  test("bends as far as it says", bendsAsFarAsItSays);
});
