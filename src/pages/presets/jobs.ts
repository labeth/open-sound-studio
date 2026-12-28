// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a footswitch or a pedal can do, as the choices of a list.
import type { Param, UiItem, Widget } from "../../lib/faustui.ts";
import type { SoundClass } from "../../lib/ohx.ts";
import type { PlainJob, Preset, SwitchDo } from "../../lib/preset.ts";
import { isOn } from "../../lib/preset.ts";
import { soundOf } from "../../state/presets.ts";

export interface Controlled {
  /** Stands for the block and the control in a list. */
  id: string;
  block: string;
  text: string;
  item: UiItem;
  param: Param;
}
const PRESSED: Widget[] = ["button", "switch"];
const TURNED: Widget[] = ["knob", "slider", "number"];
/** The controls of the preset's sounds, of these kinds. */
// TRLC-LINKS: REQ-SND-745, REQ-SND-746
function controls(p: Preset, kinds: Widget[]): Controlled[] {
  return p.blocks.flatMap((b) => {
    const info = soundOf(b)?.info;
    if (!info) return [];
    const items = info.ui.pages
      .flatMap((g) => g.items)
      .filter((i) => kinds.includes(i.widget) && !info.params[i.p].resource);
    return items.map((item) => ({
      id: `${b.key}|${item.label}`,
      block: b.key,
      text: `${info.title}: ${item.label}`,
      item,
      param: info.params[item.p],
    }));
  });
}
// TRLC-LINKS: REQ-SND-745
export function buttons(p: Preset): Controlled[] {
  return controls(p, PRESSED);
}
// TRLC-LINKS: REQ-SND-746
export function knobs(p: Preset): Controlled[] {
  return controls(p, TURNED);
}

export const PLAIN: Record<PlainJob, string> = {
  none: "No job",
  tap: "Tap tempo",
  tuner: "Tuner",
  preset_up: "Next preset",
  preset_down: "Previous preset",
  play: "Start or stop the drums",
};
/** A job or a pedal that the unit has and the studio cannot change. */
export const ON_UNIT = "Set on the unit";
/** A job as the value of a list entry, and back. */
// TRLC-LINKS: REQ-SND-745
export function encodeJob(w: SwitchDo): string {
  if (w.do === "block") return `block|${w.block}`;
  if (w.do === "hold") return `hold|${w.block}|${w.param}`;
  return w.do === "snapshot" ? `snapshot|${w.n}` : w.do;
}
// TRLC-LINKS: REQ-SND-745
export function decodeJob(text: string): SwitchDo {
  const [job, a, ...rest] = text.split("|");
  if (job === "block") return { do: job, block: a };
  if (job === "hold") return { do: job, block: a, param: rest.join("|") };
  return job === "snapshot" ? { do: job, n: Number(a) } : { do: job as PlainJob };
}
export interface Shown {
  text: string;
  cls?: SoundClass;
  lit: boolean;
}
/** The label and the light of a footswitch. */
// TRLC-LINKS: REQ-SND-745, REQ-SND-936
export function shownJob(p: Preset, w: SwitchDo): Shown {
  if (w.do === "snapshot") return { text: p.snapshots[w.n].name, lit: p.snapshot === w.n };
  if (w.do === "kept") return { text: ON_UNIT, lit: false };
  return "block" in w ? shownBlock(p, w) : { text: w.do === "none" ? "Free" : PLAIN[w.do], lit: false };
}
// TRLC-LINKS: REQ-SND-745
function shownBlock(p: Preset, w: Extract<SwitchDo, { block: string }>): Shown {
  const b = p.blocks.find((x) => x.key === w.block)!; // withoutBlock takes the job away with the block
  const info = soundOf(b)?.info;
  if (w.do === "hold") return { text: `${w.param} (hold)`, cls: info?.cls, lit: false };
  return { text: info?.title ?? "Missing", cls: info?.cls, lit: isOn(p, b) };
}
