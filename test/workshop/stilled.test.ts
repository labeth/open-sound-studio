// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whatever moves a number can be taken away again, and the sound is as it was before.
import { describe, expect, test } from "vitest";
import { changed } from "../../src/workshop/edit.ts";
import { isMover, type Movable, type Mover, moversFor, moves } from "../../src/workshop/movers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { movedName, stilled } from "../../src/workshop/stilled.ts";
import { good } from "../helpers.ts";
import { type Beginning, beginning, withWay } from "./helpers.ts";
import { numbersOf } from "./movable.ts";

const BEGINNINGS: Beginning[] = ["guitar", "keys"];
/** The text with something that moves, and what is said and left when it is stopped. */
// TRLC-LINKS: REQ-SND-961
function stopped(moving: string): { text: string; says: string; name: string } {
  const program = parse(moving);
  const d = allDefinitions(program).find(isMover)!;
  const s = stilled(d, program)!;
  return { text: changed(moving, s.changes), says: s.says, name: movedName(moving, d) };
}
const knobsOf = async (text: string) => (await good(text)).info.params.map((p) => [p.label, p.def, p.min, p.max]);
// TRLC-LINKS: REQ-SND-961
async function isAsBefore(text: string, m: Movable, k: Mover): Promise<void> {
  const what = `“${m.target.name}” moved by ${k}`;
  const moving = withWay(text, moves(k, m, m.part));
  const s = stopped(moving);
  expect.soft(s.name, what).toBe(m.target.name);
  if (!m.target.knob) {
    expect.soft(s.text, what).toBe(text);
    expect.soft(s.says, what).toBe(`“${m.target.name}” stands still again, at ${m.target.v}.`);
    return;
  }
  // (a knob comes back in a line of its own)
  expect.soft(s.text, what).not.toMatch(/move_|low_end|\(sound\)/);
  expect.soft(await knobsOf(s.text), what).toEqual(await knobsOf(text));
}
describe.each(BEGINNINGS)("in the first sound for the %s", (which) => {
  // TRLC-LINKS: REQ-SND-961
  async function allStandStill(): Promise<void> {
    const text = beginning(which);
    const all = await numbersOf(text, which);
    expect(all.length).toBeGreaterThan(2);
    for (const m of all) for (const k of moversFor(m)) await isAsBefore(text, m, k);
  }
  test("what moves a number or a knob is taken away again, and all is as before", allStandStill, 60_000);
});
// TRLC-LINKS: REQ-SND-961
async function forgetsNothing(): Promise<void> {
  const text = beginning("guitar");
  const m = (await numbersOf(text, "guitar")).find((x) => !x.target.knob)!;
  const moving = withWay(text, moves("wave", m, m.part));
  // the ends were set to something else since
  expect(stopped(moving.replace(/(low_end = )[\d.]+/, "$1123")).text).toBe(text);
  // a line of the player's own above it is gone with it: the lower end is taken
  expect(stopped(moving.replace(/ It stood at [^\n]*/, "").replace(/(low_end = )[\d.]+/, "$1123")).says).toMatch(
    /at 123\.$/,
  );
}
test("it goes back to where it stood, whatever was turned since", forgetsNothing);
