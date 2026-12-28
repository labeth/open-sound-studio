// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Values of controls: their place on the control, their grid, and the text both the studio and the
// unit show.
import type { Param, UiItem } from "./faustui.ts";

// TRLC-LINKS: REQ-SND-705
export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

type Scale = NonNullable<UiItem["scale"]>;
interface Curve {
  /** Value to 0..1 and back, for x in 0..1 between min and max. */
  to(p: Param, v: number): number;
  from(p: Param, u: number): number;
}
// TRLC-LINKS: REQ-SND-705
function bend(p: Param): number {
  return Math.min(p.max - p.min, 8);
}
const CURVES: Record<Scale, Curve> = {
  lin: { to: (p, v) => (v - p.min) / (p.max - p.min), from: (p, u) => p.min + u * (p.max - p.min) },
  log: { to: (p, v) => Math.log(v / p.min) / Math.log(p.max / p.min), from: (p, u) => p.min * (p.max / p.min) ** u },
  exp: {
    to: (p, v) => (Math.exp(CURVES.lin.to(p, v) * bend(p)) - 1) / (Math.exp(bend(p)) - 1),
    from: (p, u) => CURVES.lin.from(p, Math.log(1 + u * (Math.exp(bend(p)) - 1)) / bend(p)),
  },
};
/** A logarithmic scale needs a positive range. */
// TRLC-LINKS: REQ-SND-705
function curve(p: Param, scale: Scale = "lin"): Curve {
  return scale === "log" && p.min <= 0 ? CURVES.lin : CURVES[scale];
}

/** Position 0..1 of a value on its control. */
// TRLC-LINKS: REQ-SND-705
export function toPos(p: Param, scale: UiItem["scale"], v: number): number {
  return p.max === p.min ? 0 : curve(p, scale).to(p, clamp(v, p.min, p.max));
}
// TRLC-LINKS: REQ-SND-705
export function fromPos(p: Param, scale: UiItem["scale"], u: number): number {
  return quantise(p, curve(p, scale).from(p, clamp(u, 0, 1)));
}
/** The nearest value on the grid of the control. */
// TRLC-LINKS: REQ-SND-705
export function quantise(p: Param, v: number): number {
  const q = p.step > 0 ? p.min + Math.round((v - p.min) / p.step) * p.step : v;
  return clamp(Number(q.toPrecision(8)), p.min, p.max);
}

/** The number of the choice nearest to a value. */
// TRLC-LINKS: REQ-SND-706
export function choiceAt(choices: [string, number][], v: number): number {
  const far = choices.map((c) => Math.abs(c[1] - v));
  return far.indexOf(Math.min(...far));
}
/** The text of a value as both the studio and the unit print it. */
// TRLC-LINKS: REQ-SND-706
export function formatValue(p: Param, item: Pick<UiItem, "widget" | "choices" | "unit">, v: number): string {
  if (item.choices?.length) return item.choices[choiceAt(item.choices, v)][0];
  if (item.widget === "switch") return v >= 0.5 ? "On" : "Off";
  return formatNumber(v, p.step, item.unit);
}
const BIG: Record<string, string> = { hz: "kHz", ms: "s" };
/** At most two decimals and three figures, and no more decimals than the step needs. */
// TRLC-LINKS: REQ-SND-706
function decimals(v: number, step: number): number {
  const byStep = [0.9999, 0.0999, 0].findIndex((x) => step >= x);
  const bySize = [99.95, 9.995, 0].findIndex((x) => Math.abs(v) >= x);
  return Math.min(byStep, bySize);
}
// TRLC-LINKS: REQ-SND-706
export function formatNumber(v: number, step: number, unit = ""): string {
  const big = Math.abs(v) >= 1000 ? BIG[unit.toLowerCase()] : undefined;
  const k = big ? 1000 : 1;
  const text = (v / k)
    .toFixed(decimals(v / k, step / k))
    .replace(/^-(0(\.0+)?)$/, "$1")
    .replace("-", "\u2212");
  return `${text} ${big ?? unit}`.trim();
}
/** A number typed by hand: a comma or a point, and `k` for thousands. */
// TRLC-LINKS: REQ-SND-705
export function parseNumber(text: string): number | null {
  const m = /^\s*(-?[\d.,]+)\s*(k?)/i.exec(text.replace("\u2212", "-"));
  const v = m ? Number(m[1].replace(",", ".")) * (m[2] ? 1000 : 1) : NaN;
  return Number.isFinite(v) ? v : null;
}
