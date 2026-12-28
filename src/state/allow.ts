// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The yes that lets the unit use a sound. It counts for one file, known by its bytes, and never for a maker.
import { signal } from "@preact/signals";
import { hex, sha256 } from "../lib/bytes.ts";
import type { RemoteItem } from "../lib/records.ts";
import { fail, notify } from "./app.ts";
import type { Sound } from "./library.ts";
import { originOf } from "./makers.ts";
import { items, refresh, unit } from "./unit.ts";

/** Has the player made this sound, or said yes to it, or is it of the studio's own library? */
// TRLC-LINKS: REQ-SND-650
export function isAgreed(s: Sound): boolean {
  const o = originOf(s);
  return !o || !!o.allowed || !!o.takenOver;
}
/** Does the unit keep it without using it, for want of a yes or after a stop? */
// TRLC-LINKS: REQ-SND-650, REQ-SND-651
export function isKept({ sound }: RemoteItem): boolean {
  return !!sound && (sound.waiting || sound.held);
}
/** For the bytes that were sent, whatever the unit calls them. */
// TRLC-LINKS: REQ-SND-650
export async function allowSent(data: Uint8Array): Promise<void> {
  const id = hex((await sha256(data)).subarray(0, 16));
  if (!items.value.some((i) => i.id === id && i.sound?.waiting)) return;
  await unit().allowItem(id);
  await refresh();
}

/** A sound of the unit's list, which the studio has not seen: the player is always asked. */
export const allowing = signal<RemoteItem | null>(null);
/** Was it, or a file of its name, held back after the unit stopped? */
// TRLC-LINKS: REQ-SND-651
export function stoppedOnce({ sound }: RemoteItem): boolean {
  return !!sound && (sound.held || sound.namesake);
}
// TRLC-LINKS: REQ-SND-651
export async function answerAllow(yes: boolean): Promise<void> {
  const it = allowing.value;
  allowing.value = null;
  if (!it || !yes) return;
  try {
    const { waits } = await unit().allowItem(it.id, stoppedOnce(it));
    await refresh();
    if (waits) notify(`${it.name} still waits: it was held back in the meantime.`, { tone: "bad" });
  } catch (e) {
    fail(e, `${it.name} is still not allowed.`);
  }
}
