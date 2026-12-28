// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Is there still room for a part in the sound that is open? The sizes of parts were measured one by one; in a sound the
// compiler joins them, so their sum is near the truth and not the truth itself.
import { LIMITS, type Limits } from "./limits.ts";
import type { Measured } from "./ohx.ts";

export type PartSizes = Record<string, Measured>;
/** What the sum may be wrong by. Measured with 19 sounds, each two or three mono effects in a row: against a build of the
 * whole the sum was 3.6 % too small to 2 % too large in cycles, 4.8 % too small to 19 % too large in code, and exact in
 * state. Constants, some tens of words, are shared by the parts, so their sum is up to twice too large. Instruments and
 * stereo parts were not among them, hence the wider share. */
export const OFF = 0.25;
/** `large`: it needs a DSP for itself. */
export type Room = "fits" | "large" | "too much";
export interface Estimate {
  room: Room;
  /** The answer is the same for every sum within what the estimate may be wrong. */
  sure: boolean;
  /** Parts without a size: they come on top. */
  unknown: number;
}
const FIELDS = ["cycles", "code", "state", "data"] as const;
/** `voices`: how often a part runs, for one that is in the voice of an instrument; its program and its data are there
 * once. */
// TRLC-LINKS: REQ-SND-993
function times({ cycles, code, state, data }: Measured, voices: number): Measured {
  return { cycles: cycles * voices, code, state: state * voices, data };
}
// TRLC-LINKS: REQ-SND-993
function sum(all: Measured[]): Measured {
  const of = (k: (typeof FIELDS)[number]) => all.reduce((n, u) => n + u[k], 0);
  return { cycles: of("cycles"), code: of("code"), state: of("state"), data: of("data") };
}
// TRLC-LINKS: REQ-SND-993
function roomOf(u: Measured, l: Limits): Room {
  const words = u.state + u.data;
  if (u.cycles > l.sound.large || u.code > l.code || words > l.internal) return "too much";
  const normal = u.cycles <= l.sound.cycles && u.code <= l.sound.code && words <= l.sound.internal;
  return normal ? "fits" : "large";
}
export interface Wanted {
  /** The open sound as it was measured; nothing when nobody has. */
  sound: Measured | undefined;
  /** What has come since then, and what is about to: null for a part without a size. */
  parts: { size: Measured | null; voices: number }[];
}
/** Whether the sound still fits into the unit with these parts. */
// TRLC-LINKS: REQ-SND-993
export function estimate({ sound, parts }: Wanted, l: Limits = LIMITS): Estimate {
  const known = parts.flatMap(({ size, voices }) => (size ? [times(size, voices)] : []));
  const unknown = parts.length - known.length + (sound ? 0 : 1);
  const at = (off: number) => roomOf(sum([...(sound ? [sound] : []), scaled(sum(known), 1 + off)]), l);
  const [least, room, most] = [at(-OFF), at(0), at(OFF)];
  // (what has no size can only make it more)
  const sure = least === most && (unknown === 0 || least === "too much");
  return { room, sure, unknown };
}
// TRLC-LINKS: REQ-SND-993
function scaled(u: Measured, by: number): Measured {
  return { cycles: u.cycles * by, code: u.code * by, state: u.state * by, data: u.data * by };
}
