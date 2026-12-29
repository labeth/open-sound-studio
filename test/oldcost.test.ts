// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Impulse responses that an older studio has stored count with the cost of today.
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { type DataItem, KIND_IR, KIND_MODEL } from "../src/lib/dataitem.ts";
import { dataItems, loadData, takeData } from "../src/state/data.ts";
import { db } from "../src/state/db.ts";

const FILE = readFileSync(new URL("../../open-sharc-sounds/crates/soundpack/abi/limits.toml", import.meta.url), "utf8");
const of = (key: string) => Number(new RegExp(`^${key} = (\\d+)$`, "m").exec(FILE)![1]);
const old = (kind: number) => ({ id: `${kind}`, name: `${kind}`, kind, cycles: 5 }) as DataItem;
// TRLC-LINKS: REQ-SND-768
async function countAsToday(): Promise<void> {
  const today = [KIND_MODEL, KIND_IR].map((kind) => (kind === KIND_IR ? of("ir") + of("ir_wait") : 5));
  vi.spyOn(db, "all").mockResolvedValue([old(KIND_MODEL), old(KIND_IR)]);
  await loadData();
  expect(dataItems.value.map((d) => d.cycles)).toEqual(today);
  dataItems.value = [];
  for (const kind of [KIND_MODEL, KIND_IR]) takeData(`${kind}`, old(kind));
  expect(dataItems.value.map((d) => d.cycles)).toEqual(today);
}
test("stored impulse responses cost what they cost today, also from another window", countAsToday);
