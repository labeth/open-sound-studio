// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What of a program can be moved, as the page finds it.
import { type Movable, ofNumber, type Target } from "../../src/workshop/movers.ts";
import { offeredIn, type Turned } from "../../src/workshop/numbers.ts";
import { parse } from "../../src/workshop/parse.ts";
import { allDefinitions } from "../../src/workshop/probe.ts";
import { definitionsOf } from "../../src/workshop/tree.ts";
import { good } from "../helpers.ts";
import type { Beginning } from "./helpers.ts";

/** Every number and every knob that a slider is shown for in a program, with the part that it is in. */
// TRLC-LINKS: REQ-SND-984
export async function numbersOf(text: string, which: Beginning): Promise<Movable[]> {
  const program = parse(text);
  const all = allDefinitions(program);
  const { params } = (await good(text)).info;
  const targetOf = (n: Turned): Target | null => {
    if (n.t === "number") return ofNumber(n);
    const p = params.find((x) => x.label === n.label);
    const range = p && { lo: p.min, hi: p.max, log: p.min > 0 || undefined };
    return n.use && range ? { name: p.label, v: p.def, range, at: n.use.at, knob: n.use } : null;
  };
  return definitionsOf(program.body)
    .filter((d) => d.name !== "process")
    .flatMap((part) =>
      offeredIn(part.body, { text, all, outer: part }).flatMap((n): Movable[] => {
        const target = targetOf(n);
        return target
          ? [{ program, all, target, part, hears: which === "guitar", labels: params.map((p) => p.label) }]
          : [];
      }),
    );
}
