// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The libraries of Faust, by the short names that everybody gives them. A sound that does not have them all gets a line
// for each one that a new part of it uses.
import type { Change } from "./edit.ts";
import { definitionsOf, type Program } from "./tree.ts";

const STANDARD: Record<string, string> = {
  aa: "aanl.lib",
  sf: "all.lib",
  an: "analyzers.lib",
  ba: "basics.lib",
  co: "compressors.lib",
  de: "delays.lib",
  dm: "demos.lib",
  dx: "dx7.lib",
  en: "envelopes.lib",
  fd: "fds.lib",
  fi: "filters.lib",
  ho: "hoa.lib",
  it: "interpolators.lib",
  la: "linearalgebra.lib",
  ma: "maths.lib",
  mi: "mi.lib",
  ef: "misceffects.lib",
  os: "oscillators.lib",
  no: "noises.lib",
  pf: "phaflangers.lib",
  pl: "platform.lib",
  pm: "physmodels.lib",
  qu: "quantizers.lib",
  rm: "reducemaps.lib",
  re: "reverbs.lib",
  ro: "routes.lib",
  sp: "spats.lib",
  si: "signals.lib",
  so: "soundfiles.lib",
  sy: "synths.lib",
  ve: "vaeffects.lib",
  vl: "version.lib",
  wa: "webaudio.lib",
  wd: "wdmodels.lib",
};
const ALL = /\bimport\s*\(\s*"stdfaust\.lib"\s*\)/;
/** The changes, and before them the lines that they need. */
// TRLC-LINKS: REQ-SND-953
export function withLibraries({ text, body }: Program, list: Change[]): Change[] {
  if (ALL.test(text)) return list;
  const own = definitionsOf(body);
  const has = new Set(own.map((d) => d.name));
  const written = list.map((c) => c.insert.replace(/\/\/.*|"[^"]*"/g, "")).join("\n");
  // (what is behind a part's own `with` is not seen here, and a second line of that name does no harm)
  const used = [...written.matchAll(/(?<![\w.])([a-z]{2})\./g)].map((m) => m[1]);
  const lacks = [...new Set(used)].filter((n) => STANDARD[n] && !has.has(n));
  if (!lacks.length) return list;
  const at = own[0]?.from ?? 0;
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const insert = lacks.map((n) => `${n} = library("${STANDARD[n]}");\n`).join("");
  return [{ from, to: from, insert }, ...list];
}
