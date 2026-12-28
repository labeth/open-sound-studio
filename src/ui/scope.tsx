// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Wave and spectrum of what is heard, on a dark screen in both themes.
import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { engine } from "../audio/engine.ts";
import { playing } from "../state/listen.ts";
import { fit, onFrame } from "./frame.ts";
import { INPUT_COLOR, type Plot, readout, spectrum, spectrumGrid, wave, waveGrid } from "./scopedraw.ts";

type View = "wave" | "spectrum";
const VIEWS: Record<View, { name: string; says: string }> = {
  spectrum: { name: "Spectrum", says: "Spectrum of the output, with the input in grey" },
  wave: { name: "Wave", says: "Waveform of the output" },
};
const view = signal<View>("spectrum");
type Point = { x: number; y: number };

const spectrumData = new Float32Array(4096);
const waveData = new Float32Array(8192);
// TRLC-LINKS: REQ-SND-714
function drawSpectrum(p: Plot, color: string, cursor: Point | null): void {
  spectrumGrid(p);
  for (const [node, look] of [
    [engine.device?.scopeIn, { color: INPUT_COLOR, fill: false }],
    [engine.device?.scope, { color, fill: true }],
  ] as const) {
    if (!node) return;
    node.getFloatFrequencyData(spectrumData);
    spectrum(p, spectrumData, look);
  }
  if (cursor) readout(p, cursor);
}
// TRLC-LINKS: REQ-SND-714
function drawWave(p: Plot, color: string): void {
  waveGrid(p);
  const scope = engine.device?.scope;
  if (!scope) return;
  scope.getFloatTimeDomainData(waveData);
  wave(p, waveData, color);
}
// TRLC-LINKS: REQ-SND-714
export function Scope({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<Point | null>(null);
  const now = view.value;
  useEffect(
    () =>
      onFrame(() => {
        const c = ref.current;
        if (!c?.clientWidth) return;
        const p = fit(c);
        p.g.clearRect(0, 0, p.w, p.h);
        if (now === "wave") drawWave(p, color);
        else drawSpectrum(p, color, cursor.current);
      }),
    [now, color],
  );
  return (
    <div class="scope">
      <canvas
        ref={ref}
        role="img"
        aria-label={VIEWS[now].says}
        onPointerMove={(e) => (cursor.current = { x: e.offsetX, y: e.offsetY })}
        onPointerLeave={() => (cursor.current = null)}
      />
      {!playing.value && <p class="off">Press play to see the signal</p>}
      <div class="views" role="group" aria-label="Scope view">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} aria-pressed={now === v} onClick={() => (view.value = v)}>
            {VIEWS[v].name}
          </button>
        ))}
      </div>
      {now === "spectrum" && (
        <p class="keyline">
          <i style={{ background: color }} />
          Output
          <i style={{ background: INPUT_COLOR }} />
          Input
        </p>
      )}
    </div>
  );
}
