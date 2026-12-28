// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { EngineMemory } from "../src/audio/memory.ts";
import type { ToEngine } from "../src/audio/messages.ts";

const param = (side: 0 | 1, i: number, v: number): ToEngine => ({ m: "param", side, node: 0, i, v });
// TRLC-LINKS: REQ-SND-786
function keepsTheLastOfEach(): void {
  const memory = new EngineMemory();
  const told: ToEngine[] = [
    { m: "chain", side: 0, mods: [] },
    { m: "tempo", bpm: 90 },
    param(0, 1, 0.2),
    param(0, 2, 0.4),
    param(0, 1, 0.3),
    { m: "on", side: 0, node: 0, on: false },
    { m: "note", e: { t: "on", note: 60, vel: 1 } },
    { m: "tempo", bpm: 120 },
  ];
  told.forEach((m) => memory.keep(m));
  const [chain, , , second, third, off, , tempo] = told;
  expect(memory.all()).toEqual([chain, second, third, off, tempo]);
}
test("an engine is told the last value of everything, and no note", keepsTheLastOfEach);

// TRLC-LINKS: REQ-SND-786
function newChainBringsItsValues(): void {
  const memory = new EngineMemory();
  const chain: ToEngine = { m: "chain", side: 0, mods: [] };
  for (const m of [param(0, 1, 0.2), param(1, 1, 0.7), chain, param(0, 3, 0.9)]) memory.keep(m);
  expect(memory.all()).toEqual([param(1, 1, 0.7), chain, param(0, 3, 0.9)]);
}
// TRLC-LINKS: REQ-SND-789
function startsAgainWithItsValues(): void {
  const memory = new EngineMemory();
  const chain: ToEngine = { m: "chain", side: 0, mods: [] };
  const off: ToEngine = { m: "on", side: 0, node: 0, on: false };
  for (const m of [chain, param(0, 1, 0.2), { m: "play", on: true } as ToEngine, off]) memory.keep(m);
  expect(memory.chains()).toEqual([chain, param(0, 1, 0.2), off]);
}
test("a sound that begins anew has its values, and nothing else is told again", startsAgainWithItsValues);
test("a new chain forgets the values of the one before on its side", newChainBringsItsValues);
