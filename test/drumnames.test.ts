// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { expect, test } from "vitest";
import { drumNames } from "../src/lib/drumnames.ts";
import { infoFromC } from "../src/lib/source.ts";
import { good } from "./helpers.ts";

const kit = (cls: string, inputs = 0) =>
  infoFromC(`/* declare name "A"; declare helix_class "${cls}"; */`, JSON.stringify({ inputs, outputs: 2, ui: [] }));
// TRLC-LINKS: REQ-SND-710
async function drumsHaveNames(): Promise<void> {
  const names = drumNames(kit("drums"));
  expect(names.map((d) => d.note)).toEqual(Array.from({ length: 47 }, (_, i) => 35 + i)); // General MIDI's 35 to 81
  expect(new Set(names.map((d) => d.label)).size).toBe(47);
  const named = (note: number) => names.find((d) => d.note === note)!.label;
  expect([36, 38, 42, 46, 49, 51, 56, 60, 75, 81].map(named)).toEqual([
    "Kick",
    "Snare",
    "Hat",
    "Open hat",
    "Crash",
    "Ride",
    "Cowbell",
    "Bongo 1",
    "Claves",
    "Triangle 2",
  ]);
  expect(drumNames(kit("keys"))).toEqual([]);
  expect(drumNames(kit("drums", 1))).toEqual([]);
  const own = await good('declare helix_class "drums"; process = button("Boom [hidden:1][midi:key 36]") <: _, _;');
  expect(drumNames(own.info)).toMatchObject([{ note: 36, label: "Boom" }]);
}
test("the keys of a kit have the names of its drums", drumsHaveNames);
