// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a file says that the studio has no name for, such as a job of a newer unit: kept as it came, within bounds,
// for the file can be a stranger's.
import { type Fields, fieldsOf } from "./untrusted.ts";

const DEEPEST = 6;
const LONGEST = 256;
/** Values that one file may bring, all together. */
const MOST = 2000;
/** One of these is no name of a field: it would change the object that holds it. */
const NO_NAMES = ["__proto__", "constructor", "prototype"];

export class Keeper {
  private left = MOST;
  /** The fields but those in `known`; nothing when there are no others. */
  // TRLC-LINKS: REQ-SND-936
  rest(f: Fields, known: readonly string[]): Fields | undefined {
    const more = Object.entries(f).filter(([k]) => !known.includes(k));
    return more.length ? fieldsOf(this.copy(Object.fromEntries(more), DEEPEST)) : undefined;
  }
  // TRLC-LINKS: REQ-SND-936
  private copy(v: unknown, deep: number): unknown {
    if (this.left-- <= 0 || deep === 0) return null;
    if (Array.isArray(v)) return v.slice(0, Math.max(0, this.left)).map((x) => this.copy(x, deep - 1));
    if (typeof v === "string") return v.slice(0, LONGEST);
    if (typeof v !== "object" || v === null) return v;
    return this.fields(v, deep);
  }
  // TRLC-LINKS: REQ-SND-936
  private fields(v: object, deep: number): Fields {
    const named = Object.entries(v).filter(([k]) => k.length <= LONGEST && !NO_NAMES.includes(k));
    return Object.fromEntries(
      named.slice(0, Math.max(0, this.left)).map(([k, x]) => [k, this.copy(x, deep - 1)] as const),
    );
  }
}
