// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Which control is over which knob of the unit (open-helixlt-firmware docs/host-ui.md §1).
import type { ModuleInfo, UiItem } from "./faustui.ts";

/** Knobs under the screen. */
export const KNOBS = 6;
/** The controls of each page of the screen. Meters stand in the header and take no place. */
// TRLC-LINKS: REQ-SND-707
export function screenPages(ui: ModuleInfo["ui"]): UiItem[][] {
  return ui.pages.flatMap(({ items }) => {
    const controls = items.filter((i) => i.widget !== "meter");
    const starts = Array.from({ length: Math.ceil(controls.length / KNOBS) }, (_, n) => n * KNOBS);
    return starts.map((at) => controls.slice(at, at + KNOBS));
  });
}
