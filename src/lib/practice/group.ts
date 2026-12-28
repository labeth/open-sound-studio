// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
/** The values by a key, in their order. */
// TRLC-LINKS: REQ-SND-906
export function grouped<T, K>(all: readonly T[], keyOf: (v: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const v of all) {
    const key = keyOf(v);
    const group = groups.get(key);
    if (group) group.push(v);
    else groups.set(key, [v]);
  }
  return groups;
}
