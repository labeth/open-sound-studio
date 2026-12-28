// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit's own 800x480 screen for a sound, with the six knobs under it.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ModuleInfo, UiItem } from "../lib/faustui.ts";
import { KNOBS, screenPages } from "../lib/screenpages.ts";
import { formatValue, toPos } from "../lib/values.ts";
import { onFrame } from "./frame.ts";
import { IconButton } from "./parts.tsx";
import { HEIGHT, Painter, renderer, type View, WIDTH } from "./screenpainter.ts";
import { type ControlProps, useTurn } from "./turn.ts";

interface Props {
  info: ModuleInfo;
  values: number[];
  onInput: (p: number, v: number) => void;
}
/** Draws while it is shown; tells when this build has no renderer. */
// TRLC-LINKS: REQ-SND-707
function usePainter(info: ModuleInfo, view: View) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef(view);
  const [missing, setMissing] = useState(false);
  now.current = view;
  useEffect(() => {
    let stop: (() => void) | null = () => {};
    void renderer().then((r) => {
      if (!stop) return; // closed while it loaded
      const p = r && new Painter(r, info);
      setMissing(!p);
      const g = canvas.current!.getContext("2d")!;
      if (p) stop = onFrame(() => p.paint(g, now.current));
    });
    return () => {
      stop?.();
      stop = null;
    };
  }, [info]);
  return { canvas, missing };
}
// TRLC-LINKS: REQ-SND-707
export function UnitScreen({ info, values, onInput }: Props) {
  const [{ page, touched }, setAt] = useState({ page: 0, touched: -1 });
  const pages = screenPages(info.ui);
  const { canvas, missing } = usePainter(info, { values, page, touched });
  const items = pages[page] ?? [];
  const turn = (by: number) => setAt({ page: page + by, touched: -1 });
  return (
    <div class="uscreen">
      {missing && <p class="hint">The unit's screen is not part of this build of the studio.</p>}
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} role="img" aria-label={`Unit screen, page ${page + 1}`} />
      <div class="uknobs">
        {Array.from({ length: KNOBS }, (_, k) => (
          <UnitKnob
            key={k}
            n={k + 1}
            item={items[k]}
            info={info}
            values={values}
            onInput={(p, v) => {
              setAt({ page, touched: k });
              onInput(p, v);
            }}
          />
        ))}
      </div>
      <div class="row upages">
        <IconButton icon="left" label="Page back" disabled={page === 0} onClick={() => turn(-1)} />
        <span class="hint">
          Page {page + 1} of {Math.max(1, pages.length)}
        </span>
        <IconButton icon="right" label="Page on" disabled={page >= pages.length - 1} onClick={() => turn(1)} />
      </div>
    </div>
  );
}
interface KnobProps extends Props {
  n: number;
  item: UiItem | undefined;
}
/** The endless knob under the screen; one without a control is not in use. */
// TRLC-LINKS: REQ-SND-707
function UnitKnob({ n, item, info, values, onInput }: KnobProps) {
  if (!item)
    return (
      <div class="uknob idle" aria-hidden="true">
        <i />
      </div>
    );
  return (
    <LiveKnob
      n={n}
      item={item}
      param={info.params[item.p]}
      value={values[item.p]}
      onInput={(v) => onInput(item.p, v)}
    />
  );
}
// TRLC-LINKS: REQ-SND-705, REQ-SND-707
function LiveKnob(p: ControlProps & { n: number }) {
  const { bind } = useTurn(p, "knob");
  const { item, param, value } = p;
  return (
    <div
      {...bind}
      class="uknob"
      aria-label={`Knob ${p.n}: ${item.label}`}
      aria-valuemin={param.min}
      aria-valuemax={param.max}
      aria-valuenow={value}
      aria-valuetext={formatValue(param, item, value)}
    >
      <i style={{ transform: `rotate(${-135 + 270 * toPos(param, item.scale, value)}deg)` }} />
    </div>
  );
}
