// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A module's control panel: one strip of six columns per page of the unit.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ModuleInfo, UiItem } from "../lib/faustui.ts";
import type { DataChoice } from "../lib/preset.ts";
import { clamp, formatNumber } from "../lib/values.ts";
import { live } from "../state/listen.ts";
import { Control } from "./controls.tsx";
import { DataControl } from "./datacontrol.tsx";
import { onFrame } from "./frame.ts";

export interface PanelProps {
  info: Pick<ModuleInfo, "ui" | "params" | "irSamples">;
  values: number[];
  onInput: (p: number, v: number) => void;
  /** Place in the chain of the engine, for the meters; undefined while it is not heard. */
  node?: number;
  /** Impulse responses and models: what is chosen, and how to choose. Only presets can. */
  data?: { chosen: Record<string, DataChoice>; onChoose: (label: string, d: DataChoice | null) => void };
}

// TRLC-LINKS: REQ-SND-714
function MeterBar({ item, node }: { item: UiItem; node?: number }) {
  const bar = useRef<HTMLElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const { min = 0, max = 1, unit } = item;
  // Meters that count down from zero (gain reduction) fill from the top.
  const down = max === 0;
  const idle = down ? 0 : min;
  useEffect(
    () =>
      onFrame(() => {
        const v = node === undefined ? idle : (live.levels.meters[node]?.[item.p] ?? idle);
        const t = clamp((v - min) / (max - min), 0, 1);
        bar.current!.style.transform = `scaleY(${down ? 1 - t : t})`;
        text.current!.textContent = formatNumber(v, 0.1, unit);
      }),
    [item, node],
  );
  return (
    <div class="ctl pmeter" data-name={item.label} data-tip={item.tip}>
      <span class="legend cut">{item.label}</span>
      <div class={`well ${down ? "down" : ""}`}>
        <i ref={bar} />
      </div>
      <span class="readout" ref={text} />
    </div>
  );
}
// TRLC-LINKS: REQ-SND-704, REQ-SND-728
function Item({ item, panel }: { item: UiItem; panel: PanelProps }) {
  if (item.widget === "meter") return <MeterBar item={item} node={panel.node} />;
  const param = panel.info.params[item.p];
  if (param.resource)
    return <DataControl item={item} resource={param.resource} data={panel.data} most={panel.info.irSamples} />;
  return <Control item={item} param={param} value={panel.values[item.p]} onInput={(v) => panel.onInput(item.p, v)} />;
}
interface Told {
  name?: string;
  tip?: string;
}
/** What the control does that the pointer or the focus came to last; a finger reads it as well as a mouse. */
// TRLC-LINKS: REQ-SND-995
function TipLine({ name, tip }: Told) {
  if (!name) return <p class="tipline none">Point at a control or turn it, and here stands what it does.</p>;
  return (
    <p class="tipline">
      <b>{name}</b> {tip ?? "The maker of this sound has not said what it does."}
    </p>
  );
}
// TRLC-LINKS: REQ-SND-704, REQ-SND-995
export function Panel(p: PanelProps) {
  const { pages } = p.info.ui;
  const [told, setTold] = useState<Told>({});
  if (!pages.length) return <p class="hint nopanel">This sound has no controls.</p>;
  const tell = (e: Event) => {
    const on = (e.target as Element).closest<HTMLElement>("[data-name]");
    if (on && on.dataset.name !== told.name) setTold({ name: on.dataset.name, tip: on.dataset.tip });
  };
  return (
    <div class="strips" onPointerOver={tell} onFocusIn={tell}>
      <TipLine {...told} />
      {pages.map((g, n) => (
        <section class="strip" key={n} aria-label={g.title || "Controls"}>
          {g.title && g.title !== pages[n - 1]?.title && <h3 class="legend">{g.title}</h3>}
          <div class="six">
            {g.items.map((i) => (
              <Item key={i.label} item={i} panel={p} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
