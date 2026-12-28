// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Values from a file that somebody else wrote: each gets the type and the range that it must have, whatever is there.
import { clamp } from "./values.ts";

export type Fields = Readonly<Record<string, unknown>>;
/** An object's fields; none for anything else. */
// TRLC-LINKS: REQ-SND-690
export function fieldsOf(v: unknown): Fields {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Fields) : {};
}
/** The first items of a list; none for anything else. */
// TRLC-LINKS: REQ-SND-690
export function itemsOf(v: unknown, most: number): unknown[] {
  return Array.isArray(v) ? v.slice(0, most) : [];
}
/** A finite number within its range. */
// TRLC-LINKS: REQ-SND-690
export function num(v: unknown, [lo, hi]: readonly [number, number], otherwise = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : otherwise;
}
// TRLC-LINKS: REQ-SND-690
export function whole(v: unknown, range: readonly [number, number], otherwise = 0): number {
  return Math.round(num(v, range, otherwise));
}
// TRLC-LINKS: REQ-SND-690
export function textOf(v: unknown, longest: number): string {
  return typeof v === "string" ? v.slice(0, longest) : "";
}
// TRLC-LINKS: REQ-SND-690
export function oneOf<const T extends string>(v: unknown, all: readonly T[]): T | undefined {
  return all.find((x) => x === v);
}
