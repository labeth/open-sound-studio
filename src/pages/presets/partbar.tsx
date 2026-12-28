// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The three parts that play at once, and the level, place and mute of the shown one.
import { blocksOf, type Mix, PART_NAME, PARTS, type Part, type Preset } from "../../lib/preset.ts";
import { blockKey, change, part } from "../../state/presets.ts";
import { Seg } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-742
function show(x: Part): void {
  part.value = x;
  blockKey.value = null;
}
// TRLC-LINKS: REQ-SND-742
export function setMix(x: Part, m: Partial<Mix>): void {
  change(
    `${PART_NAME[x]} mix`,
    (q) => ({ ...q, mix: { ...q.mix, [x]: { ...q.mix[x], ...m } } }),
    `mix:${x}:${Object.keys(m)}`,
  );
}
// TRLC-LINKS: REQ-SND-742
function place(pan: number): string {
  return pan === 0 ? "Centre" : `${Math.round(100 * Math.abs(pan))}% ${pan < 0 ? "left" : "right"}`;
}
// TRLC-LINKS: REQ-SND-742
export function PartBar({ p }: { p: Preset }) {
  const x = part.value;
  const { level, pan, mute } = p.mix[x];
  const count = (y: Part) => blocksOf(p, y).length || "";
  return (
    <div class="partbar">
      <Seg
        label="Part"
        options={PARTS.map((y) => [
          y,
          <>
            {PART_NAME[y]}
            <small>{count(y)}</small>
          </>,
        ])}
        value={x}
        onPick={show}
      />
      <span class="grow" />
      <label class="mixer">
        <span class="legend">Level</span>
        <input
          type="range"
          min={-60}
          max={12}
          step={0.5}
          value={level}
          onInput={(e) => setMix(x, { level: e.currentTarget.valueAsNumber })}
        />
        <output>{level.toFixed(1)} dB</output>
      </label>
      <label class="mixer">
        <span class="legend">Pan</span>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.05}
          value={pan}
          onInput={(e) => setMix(x, { pan: e.currentTarget.valueAsNumber })}
          onDblClick={() => setMix(x, { pan: 0 })}
        />
        <output>{place(pan)}</output>
      </label>
      <button class="btn" aria-pressed={mute} onClick={() => setMix(x, { mute: !mute })}>
        Mute
      </button>
    </div>
  );
}
