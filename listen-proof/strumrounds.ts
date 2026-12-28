// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The way of a stroke over four rounds, where a player really repeated a bar: the same sixteenth in four bars that follow
// each other. The truth is that of the clear strums among them; what is added up are all of them, as on the page.
//   node listen-proof/strumrounds.ts EVENTS JAMS OUT.json...      (OUT.json of strumruns.ts, "played")
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Way } from "../src/lib/practice/pattern.ts";
import { type HeardStroke, wayOver } from "../src/lib/practice/rounds.ts";
import { dampedOf, wayOf } from "../src/lib/practice/strummark.ts";
import type { Tried } from "./strumruns.ts";
import { recordings } from "./trials.ts";

const BARS = 4; // rounds
const PARTS = 4; // steps in a beat
const ENOUGH = 3; // rounds in which the step has to be there
const KNOWN = 2; // clear strums that tell the truth
const SOME = 0.5; // how well string and time agree in a strum with some order
interface Beats {
  annotations: { namespace: string; data: { time: number }[] }[];
}
/** What was heard of a strum, as the page has it. */
// TRLC-LINKS: REQ-SND-912
function strokeOf({ heard }: Tried): HeardStroke | null {
  if (!heard) return null;
  return { at: 0, way: wayOf(heard), sure: heard.way, muted: dampedOf(heard), there: 5, level: 0 };
}
/** The way that all of them went; "both ways" when they differ. */
// TRLC-LINKS: REQ-SND-912
function wayOfAll(some: Tried[]): Way | "both ways" {
  const down = some.filter((t) => t.order > 0).length;
  if (down && down < some.length) return "both ways";
  return down ? "down" : "up";
}
/** The way of the clear strums; with too few of them that of the strums with some order, which is less certain. */
// TRLC-LINKS: REQ-SND-912
function truthOf(same: Tried[]): string {
  const clear = same.filter((t) => t.went);
  if (clear.length >= KNOWN) return `went ${wayOfAll(clear)}`;
  const some = same.filter((t) => Math.abs(t.order) >= SOME);
  return some.length >= ENOUGH ? `probably went ${wayOfAll(some)}` : "not known";
}
/** The strums of each step in four bars; the name says take, first bar and step. */
// TRLC-LINKS: REQ-SND-912
function steps(folder: string, jams: string, all: Tried[]): Map<string, Tried[]> {
  const takes = new Map(recordings(folder).map((r) => [r.name, r]));
  const beats = new Map<string, number>();
  const found = new Map<string, Tried[]>();
  for (const t of all.filter((q) => q.in.includes("all as played"))) {
    const [take, n] = t.id.split(" ");
    const beat = beats.get(take) ?? beatOf(join(jams, `${take}.jams`));
    beats.set(take, beat);
    const step = Math.round((takes.get(take)!.events[Number(n)].at / beat) * PARTS);
    const bar = Math.floor(step / (4 * PARTS));
    const name = `${take} ${Math.floor(bar / BARS)} ${step % (4 * PARTS)}`;
    found.set(name, [...(found.get(name) ?? []), t]);
  }
  return found;
}
/** Seconds of a beat; the takes were played to a click from 0 on. */
// TRLC-LINKS: REQ-SND-912
function beatOf(file: string): number {
  const { annotations } = JSON.parse(readFileSync(file, "utf8")) as Beats;
  const all = annotations.find((a) => a.namespace === "beat_position")!.data;
  return (all.at(-1)!.time - all[0].time) / (all.length - 1);
}
// TRLC-LINKS: REQ-SND-912
function main([folder, jams, ...files]: string[]): void {
  const all = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Tried[]);
  const known = [...steps(folder, jams, all).values()].filter((same) => same.length >= ENOUGH);
  const count = new Map<string, number>();
  for (const same of known) {
    const taken = same.slice(0, BARS).map((t) => [strokeOf(t)]);
    const said = wayOver({ marks: [], taken, extras: [], twice: [], lost: 0, strings: [] }, 0) ?? "not sure";
    const name = `${truthOf(same)}: said ${said}`;
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  console.log(`${known.length} steps that were strummed in ${ENOUGH} or ${BARS} of ${BARS} bars`);
  for (const [name, n] of [...count].sort()) console.log(name.padEnd(52), n);
}
main(process.argv.slice(2));
