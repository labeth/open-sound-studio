// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The tables of what strumruns.ts wrote, at the studio's own limits or at others; and the limits that keep the wrong
// answers below a share, for down and for up, which may only be asked of the learning players.
//   node listen-proof/strumsums.ts [--limits SHARE] OUT.json...
import { readFileSync } from "node:fs";
import { dampedOf, LIMITS, wayOf } from "../src/lib/practice/strummark.ts";
import type { Tried } from "./strumruns.ts";

const percent = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(1)}` : "-").padStart(5);
/** Shares of right, wrong and not sure, and of how many. */
// TRLC-LINKS: REQ-SND-912
function shares(all: { told: boolean | null; truth: boolean }[]): string {
  const n = (f: (told: boolean | null, truth: boolean) => boolean) => all.filter((a) => f(a.told, a.truth)).length;
  const [right, wrong] = [n((told, truth) => told === truth), n((told, truth) => told === !truth)];
  const rest = all.length - right - wrong;
  return `${[right, wrong, rest].map((k) => percent(k, all.length)).join(" ")} (${all.length})`.padEnd(26);
}
// TRLC-LINKS: REQ-SND-912
function line(name: string, all: Tried[]): string {
  const heard = all.flatMap((t) => (t.heard ? [{ ...t, heard: t.heard }] : []));
  const off = heard.map((t) => Math.abs(t.heard.off)).sort((a, b) => a - b);
  const at = (q: number) => (off[Math.floor(q * (off.length - 1))] ?? Number.NaN).toFixed(0).padStart(4);
  const ways = (went: number) =>
    heard.flatMap((t) => {
      const way = wayOf(t.heard);
      return t.went === went && !t.damped ? [{ told: way && way === "down", truth: went > 0 }] : [];
    });
  const damped = heard.map((t) => ({ told: dampedOf(t.heard), truth: t.damped }));
  return [
    ...[name.padEnd(28), String(all.length).padStart(5), percent(heard.length, all.length)],
    ...[at(0.5), at(0.95), percent(off.filter((o) => o > 60).length, off.length)],
    ...[shares(ways(1)), shares(ways(-1)), shares(damped)],
  ].join("  ");
}
const HEAD =
  "                                 n  found  half  95%  >60ms  down: right wrong unsure    up: right wrong unsure      damped: right wrong unsure";
// TRLC-LINKS: REQ-SND-912
function table(all: Tried[]): void {
  console.log(HEAD);
  for (const name of new Set(all.flatMap((t) => t.in)))
    console.log(
      line(
        name,
        all.filter((t) => t.in.includes(name)),
      ),
    );
}
const KINDS: [string, (t: Tried) => boolean][] = [
  ["all strums as played", () => true],
  ["clear order", (t) => t.went !== 0],
  ["some order (0.5 or more)", (t) => t.went === 0 && Math.abs(t.order) >= 0.5],
  ["no order", (t) => t.went === 0 && Math.abs(t.order) < 0.5],
];
/** How often a way is named, also where the strings do not tell one; and whether it is that of most of the strings. */
// TRLC-LINKS: REQ-SND-912
function claims(all: Tried[]): void {
  const played = all.filter((t) => t.in.includes("all as played"));
  console.log(
    "                                 n  said: down    up  not sure  not heard   of those named, as most of the strings go",
  );
  for (const [name, of] of KINDS) {
    const some = played.filter(of);
    const said = some.map((t) => ({ t, way: t.heard && wayOf(t.heard) }));
    const named = said.filter((s) => s.way);
    const same = named.filter((s) => (s.way === "down") === s.t.order > 0).length;
    const share = (way: "down" | "up" | null) =>
      percent(said.filter((s) => s.t.heard && s.way === way).length, some.length);
    const lost = percent(some.filter((t) => !t.heard).length, some.length);
    console.log(
      name.padEnd(28),
      String(some.length).padStart(5),
      "     ",
      share("down"),
      share("up"),
      "   ",
      share(null),
      "    ",
      lost,
      "    ",
      percent(same, named.length),
      `(${named.length})`,
    );
  }
}
/** The lowest limit that at most a share of the others is above. */
// TRLC-LINKS: REQ-SND-912
function limitOver(others: number[], share: number): number {
  return others.toSorted((a, b) => b - a)[Math.floor(share * others.length)];
}
// TRLC-LINKS: REQ-SND-912
function limits(all: Tried[], share: number): void {
  const played = all.filter((t) => t.heard && t.went && t.in.some((n) => n.startsWith("clear")));
  const way = (went: number) => played.filter((t) => t.went === went).map((t) => t.heard!.way);
  const down = limitOver(way(-1), share);
  const up = -limitOver(
    way(1).map((v) => -v),
    share,
  );
  console.log(`At most ${100 * share} % wrong: down ${down.toFixed(2)}, up ${up.toFixed(2)}`, "now", LIMITS);
}
// TRLC-LINKS: REQ-SND-912
function main(args: string[]): void {
  const files = args.filter((a) => a.endsWith(".json"));
  const all = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Tried[]);
  table(all);
  claims(all);
  if (args[0] === "--limits") limits(all, Number(args[1]));
}
main(process.argv.slice(2));
