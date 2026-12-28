// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The names of a module's controls. A preset, a knob and a MIDI map know a control by its name, so each has one
// of its own (docs/sound-modules.md §4). The unit's builder follows the same rules (crates/soundc/src/names.rs).

export interface Labelled {
  label: string;
  /** Every named group around it but the outermost, from the outside in. */
  path: string[];
  part: 0 | 1;
  /** What it is but for its name: the voices and `effect` share a control that is the same in both. */
  same: string;
}
// TRLC-LINKS: REQ-SND-131
function isShared(a: Labelled, b: Labelled): boolean {
  return a.part !== b.part && a.same === b.same;
}
/** A label that stands in several groups gets the names of its groups in front, as many as it takes, from the
 * inside out. Two in the same groups keep one name. */
// TRLC-LINKS: REQ-SND-131
export function namesOf(all: Labelled[]): string[] {
  const depths = all.map(() => 0);
  const name = (c: Labelled, i: number) => [...c.path.slice(c.path.length - depths[i]), c.label].join(" ");
  for (;;) {
    const names = all.map(name);
    const taken = (c: Labelled, i: number) => all.some((d, j) => j !== i && names[j] === names[i] && !isShared(c, d));
    const longer = all.flatMap((c, i) => (depths[i] < c.path.length && taken(c, i) ? [i] : []));
    if (!longer.length) return names;
    for (const i of longer) depths[i]++;
  }
}
