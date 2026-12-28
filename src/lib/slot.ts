// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The places of the unit for presets.
export const SLOTS = 128;
/** The slot that a text names, counted from 0; null when it names none. */
// TRLC-LINKS: REQ-SND-1004
export function slotIn(text: string): number | null {
  const n = /^\d+$/.test(text) ? Number(text) : 0;
  return n >= 1 && n <= SLOTS ? n - 1 : null;
}
