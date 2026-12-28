// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What was worked out from a wave is kept as long as the wave is: the pictures ask for it with every frame.
// TRLC-LINKS: REQ-SND-967
export function onceFor<T>(make: (x: Float32Array, key: string) => T): (x: Float32Array, key: string) => T {
  const all = new WeakMap<Float32Array, Map<string, T>>();
  return (x, key) => {
    const mine = all.get(x) ?? new Map<string, T>();
    all.set(x, mine);
    const there = mine.get(key);
    if (there !== undefined) return there;
    const made = make(x, key);
    mine.set(key, made);
    return made;
  };
}
