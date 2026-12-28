// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Snapshots in a preset file list only what differs from the block's own value, and the unit keeps no more than 96
// such values. So the block's own value is the one that most snapshots have.

/** Values that the unit keeps, all snapshots together (firmware docs/preset-format.md §3). */
export const MOST_VALUES = 96;

type Value = number | null;
/** The value that most snapshots have; `own` when no other is more frequent. Null, which a snapshot cannot say,
 * when one of them has none. */
// TRLC-LINKS: REQ-SND-934
export function commonest(own: Value, inSnapshots: readonly Value[]): Value {
  if (inSnapshots.includes(null)) return null;
  const count = (v: Value) => inSnapshots.filter((x) => x === v).length;
  return inSnapshots.reduce((best, v) => (count(v) > count(best) ? v : best), own);
}
/** Why the unit cannot keep the preset, or null when it can. */
// TRLC-LINKS: REQ-SND-935
export function tooManyValues(f: { snapshots?: { name?: string; values?: unknown[] }[] }): string | null {
  const all = (f.snapshots ?? []).map((s) => ({ name: s.name, n: s.values?.length ?? 0 }));
  const sum = all.reduce((n, s) => n + s.n, 0);
  if (sum <= MOST_VALUES) return null;
  const most = all.reduce((a, b) => (b.n > a.n ? b : a));
  return (
    `The snapshots of this preset change ${sum} settings, and the unit keeps ${MOST_VALUES}. ` +
    `${most.name} changes ${most.n} of them. Choose "Use these settings in all snapshots" at a sound that shall not change.`
  );
}
