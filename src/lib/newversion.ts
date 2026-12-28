// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A preset of the unit that goes over to a new version of a sound. The unit knows a control by its number only, and a
// new version can have others: settings go over by the name of their control, and choices by their text.
import type { Param, UiItem } from "./faustui.ts";
import type { ModuleFile } from "./ohx.ts";
import type { At, BlockFile, PresetFile } from "./presetfile.ts";
import { clamp, fromPos, toPos } from "./values.ts";

/** What a version says of itself. */
export type Version = Pick<ModuleFile, "id" | "params" | "ui" | "meta">;
interface Knob {
  n: number;
  q: Param;
  item?: UiItem;
}
/** What the player has to know of the settings that did not go over as they were. */
export interface Lost {
  /** Their control, or their choice, is gone. */
  gone: number;
  /** Their value was outside the new range. */
  limited: number;
}
// TRLC-LINKS: REQ-SND-941
function knobs({ params, ui }: Version): Knob[] {
  const items = ui.pages.flatMap((g) => g.items).filter((x) => x.widget !== "meter");
  return params.map((q, n) => ({ n, q, item: items.find((x) => x.p === n) }));
}
/** Two versions of a sound, and the way of a setting from the one to the other. */
export class Change {
  readonly lost: Lost = { gone: 0, limited: 0 };
  private readonly from: Knob[];
  private readonly to: Knob[];
  private readonly old: Version;
  private readonly now: Version;
  // TRLC-LINKS: REQ-SND-941
  constructor(old: Version, now: Version) {
    [this.old, this.now, this.from, this.to] = [old, now, knobs(old), knobs(now)];
  }
  // TRLC-LINKS: REQ-SND-941
  private pair(n: number): [Knob, Knob] | null {
    const a = this.from[n];
    const b = a && this.to.find((x) => x.q.label === a.q.label && x.q.resource === a.q.resource);
    return b ? [a, b] : null;
  }
  /** The value of a control for the new version; null when it has none that means the same. */
  // TRLC-LINKS: REQ-SND-941
  private value([a, b]: [Knob, Knob], v: number): number | null {
    const text = a.item?.choices?.find(([, x]) => x === v)?.[0];
    if (text !== undefined && b.item?.choices) return b.item.choices.find(([t]) => t === text)?.[1] ?? null;
    const inside = clamp(v, b.q.min, b.q.max);
    if (inside !== v) this.lost.limited++;
    return inside;
  }
  /** The number and the value of a setting; null when it is lost. */
  // TRLC-LINKS: REQ-SND-941
  private setting(n: number, v: number): [number, number] | null {
    const both = this.pair(n);
    const to = both && this.value(both, v);
    if (both && to !== null) return [both[1].n, to];
    this.lost.gone++;
    return null;
  }
  /** All values of a block. Null, for a control that is new, is its default. */
  // TRLC-LINKS: REQ-SND-941
  private values(all: (number | null)[]): (number | null)[] {
    const out: (number | null)[] = this.to.map(() => null);
    all.forEach((v, n) => {
      const untouched = !this.pair(n) && v === this.from[n]?.q.def;
      const s = v === null || untouched ? null : this.setting(n, v);
      if (s) out[s[0]] = s[1];
    });
    return out;
  }
  // TRLC-LINKS: REQ-SND-941
  private block(b: BlockFile): BlockFile {
    const data = (b.data ?? []).flatMap((d) => {
      const both = this.pair(d.param);
      if (!both) this.lost.gone++;
      return both ? [{ ...d, param: both[1].n }] : [];
    });
    const { data: _, ...rest } = b;
    const version = this.now.meta.version ?? b.version;
    const moved = { ...rest, item: this.now.id, version, values: this.values(b.values ?? []) };
    return data.length ? { ...moved, data } : moved;
  }
  /** Where a pedal's end was: the same value, in the new range. */
  // TRLC-LINKS: REQ-SND-941
  private position([a, b]: [Knob, Knob], u: number): number {
    const isSame = a.q.min === b.q.min && a.q.max === b.q.max && a.item?.scale === b.item?.scale;
    return isSame ? u : toPos(b.q, b.item?.scale, fromPos(a.q, a.item?.scale, u));
  }
  /** What a footswitch or a pedal does with a control of the sound. */
  // TRLC-LINKS: REQ-SND-941
  private job<J extends { do: string; param?: number; heel?: number; toe?: number }>(j: J): J {
    if (j.param === undefined) return j;
    const both = this.pair(j.param);
    if (!both) {
      this.lost.gone++;
      return { do: "none" } as J;
    }
    const ends =
      j.do === "param" ? { heel: this.position(both, j.heel ?? 0), toe: this.position(both, j.toe ?? 1) } : {};
    return { ...j, param: both[1].n, ...ends };
  }
  /** Does the preset play the old version? */
  // TRLC-LINKS: REQ-SND-941
  isIn(p: PresetFile): boolean {
    return Object.values(p.parts).some((q) => q?.blocks?.some((b) => b.item === this.old.id));
  }
  // TRLC-LINKS: REQ-SND-941
  preset(p: PresetFile): PresetFile {
    const mine = (at: At | undefined) => !!at && p.parts[at[0]]?.blocks?.[at[1]]?.item === this.old.id;
    const parts = Object.fromEntries(
      Object.entries(p.parts).map(([k, q]) => [
        k,
        { ...q, blocks: q?.blocks?.map((b) => (b.item === this.old.id ? this.block(b) : b)) },
      ]),
    );
    const snapshots = p.snapshots?.map((s) => ({
      ...s,
      values: s.values?.flatMap((x): typeof s.values & {} => {
        const [part, place, n, v] = x;
        if (!mine([part, place])) return [x];
        const to = this.setting(n, v);
        return to ? [[part, place, ...to]] : [];
      }),
    }));
    const jobs = <J extends { do: string; at?: At }>(l: J[] | undefined) =>
      l?.map((j) => (mine(j.at) ? this.job(j) : j));
    return { ...p, parts, snapshots, footswitches: jobs(p.footswitches), pedals: jobs(p.pedals) };
  }
}
/** The unit keeps numbers as 32-bit floats. */
// TRLC-LINKS: REQ-SND-941
function isNear(there: unknown, sent: number): boolean {
  return typeof there === "number" && Math.abs(there - sent) <= 1e-5 * Math.max(1, Math.abs(sent));
}
// TRLC-LINKS: REQ-SND-941
function saysAll(there: object, sent: object): boolean {
  if (Array.isArray(sent) && !(Array.isArray(there) && there.length === sent.length)) return false;
  return Object.entries(sent).every(([k, x]) => says((there as Record<string, unknown>)[k], x));
}
/** Does what the unit has now say all that it was sent? Null was for the unit to fill in. */
// TRLC-LINKS: REQ-SND-941
export function says(there: unknown, sent: unknown): boolean {
  if (sent === null || sent === undefined) return true;
  if (typeof sent === "number") return isNear(there, sent);
  if (typeof sent !== "object") return there === sent;
  return typeof there === "object" && there !== null && saysAll(there, sent);
}
