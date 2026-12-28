// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whether data that comes from a file has the shape that the studio works with.

export type Check = (v: unknown) => boolean;
export const text: Check = (v) => typeof v === "string";
export const flag: Check = (v) => typeof v === "boolean";
export const number: Check = (v) => Number.isFinite(v);
export const bytes: Check = (v) => v instanceof Uint8Array;
// TRLC-LINKS: REQ-SND-670
export function oneOf(...values: readonly unknown[]): Check {
  return (v) => values.includes(v);
}
/** An integer from 0, below `end`. */
// TRLC-LINKS: REQ-SND-670
export function below(end: number): Check {
  return (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < end;
}
// TRLC-LINKS: REQ-SND-670
export function any(...checks: Check[]): Check {
  return (v) => checks.some((c) => c(v));
}
// TRLC-LINKS: REQ-SND-670
export function list(each: Check, length?: number): Check {
  return (v) => Array.isArray(v) && v.length === (length ?? v.length) && v.every(each);
}
// TRLC-LINKS: REQ-SND-670
function isObject(v: unknown): v is Record<string, unknown> {
  return Object.prototype.toString.call(v) === "[object Object]";
}
/** An object with values of one kind under any names. */
// TRLC-LINKS: REQ-SND-670
export function record(each: Check): Check {
  return (v) => isObject(v) && Object.values(v).every(each);
}
/** An object with these fields; `maybe` are those that it may lack. */
// TRLC-LINKS: REQ-SND-670
export function object(fields: Record<string, Check>, maybe: Record<string, Check> = {}): Check {
  return (v) =>
    isObject(v) &&
    Object.entries(fields).every(([k, c]) => c(v[k])) &&
    Object.entries(maybe).every(([k, c]) => v[k] === undefined || c(v[k]));
}
