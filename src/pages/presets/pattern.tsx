// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The drum pattern: eight lanes of up to 32 steps. A step is off, on, or accented.
import { signal } from "@preact/signals";
import type { DrumSetup, Preset, Pattern as Steps } from "../../lib/preset.ts";
import { ACCENT, emptyPattern, HIT, LANES, MOST_SWING } from "../../lib/preset.ts";
import { change } from "../../state/presets.ts";
import { IconButton, Labelled, NumberField, Seg } from "../../ui/parts.tsx";

const MOST = 8; // patterns
const BEAT = 4; // steps
const shown = signal(0);
/** Off, on, accent, off. */
// TRLC-LINKS: REQ-SND-747
export function nextStep(vel: number): number {
  if (vel === 0) return HIT;
  return vel < ACCENT ? ACCENT : 0;
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-747
function setDrums(label: string, d: Partial<DrumSetup>): void {
  change(label, (q) => ({ ...q, drums: { ...q.drums, ...d } }));
}
/** The shorter or longer pattern; steps that stay keep their hits. */
// TRLC-LINKS: REQ-SND-747
export function resized(x: Steps, steps: number): Steps {
  return { steps, lanes: x.lanes.map((l) => Array.from({ length: steps }, (_, i) => l[i] ?? 0)) };
}
// TRLC-LINKS: REQ-SND-747
export function Pattern({ p }: { p: Preset }) {
  const { patterns, swing } = p.drums;
  const n = Math.min(shown.value, patterns.length - 1);
  const now = patterns[n];
  const put = (x: Steps) => setDrums("Change pattern", { patterns: patterns.map((y, i) => (i === n ? x : y)) });
  const add = () => {
    setDrums("New pattern", { patterns: [...patterns, emptyPattern(now.steps)] });
    shown.value = patterns.length;
  };
  return (
    <div class="pattern">
      <div class="row wrap">
        <Seg
          label="Pattern"
          options={patterns.map((_, i) => [i, String(i + 1)])}
          value={n}
          onPick={(i) => (shown.value = i)}
        />
        <IconButton icon="plus" label="New pattern" disabled={patterns.length >= MOST} onClick={add} />
        <span class="grow" />
        <Labelled label="Steps">
          <NumberField label="Steps" min={1} max={32} value={now.steps} onSet={(v) => put(resized(now, v))} />
        </Labelled>
        <Labelled label="Swing, %">
          <NumberField
            label="Swing"
            min={0}
            max={MOST_SWING}
            value={swing}
            onSet={(v) => setDrums("Swing", { swing: v })}
          />
        </Labelled>
      </div>
      <Grid x={now} onChange={put} />
      <Order drums={p.drums} />
    </div>
  );
}
const MOVES: Record<string, [lane: number, step: number]> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};
const cursor = signal({ lane: 0, step: 0 });
/** One tab stop; the arrow keys move inside. */
// TRLC-LINKS: REQ-SND-747, REQ-SND-753
function Grid({ x, onChange }: { x: Steps; onChange: (x: Steps) => void }) {
  const at = { lane: cursor.value.lane, step: Math.min(cursor.value.step, x.steps - 1) };
  const press = (lane: number, step: number) => {
    cursor.value = { lane, step };
    onChange({
      ...x,
      lanes: x.lanes.map((l, i) => (i === lane ? l.map((v, k) => (k === step ? nextStep(v) : v)) : l)),
    });
  };
  const key = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const m = MOVES[e.key];
    if (!m) return;
    e.preventDefault();
    const [lane, step] = [(at.lane + m[0] + LANES.length) % LANES.length, (at.step + m[1] + x.steps) % x.steps];
    cursor.value = { lane, step };
    e.currentTarget.querySelector<HTMLElement>(`[data-at="${lane}:${step}"]`)?.focus();
  };
  return (
    <div class="grid" role="group" aria-label="Steps" onKeyDown={key} style={{ "--steps": x.steps }}>
      {LANES.map(([note, name], lane) => (
        <div class="lane" key={note}>
          <span class="legend cut">{name}</span>
          {x.lanes[lane].map((v, step) => (
            <Step
              key={step}
              v={v}
              name={`${name}, step ${step + 1}`}
              at={`${lane}:${step}`}
              here={at.lane === lane && at.step === step}
              beat={step % BEAT === 0}
              onPress={() => press(lane, step)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
interface StepProps {
  v: number;
  name: string;
  at: string;
  here: boolean;
  beat: boolean;
  onPress: () => void;
}
// TRLC-LINKS: REQ-SND-747
function Step({ v, name, at, here, beat, onPress }: StepProps) {
  const state = { 0: "off", [ACCENT]: "accent" }[v] ?? "on";
  return (
    <button
      class={`step ${state} ${beat ? "beat" : ""}`}
      data-at={at}
      aria-label={`${name}: ${state}`}
      tabIndex={here ? 0 : -1}
      onClick={onPress}
    />
  );
}
/** Which patterns follow each other. */
// TRLC-LINKS: REQ-SND-747
function Order({ drums: { chain, patterns } }: { drums: DrumSetup }) {
  const set = (c: number[]) => setDrums("Order of patterns", { chain: c });
  return (
    <div class="row wrap order">
      <span class="legend">Plays</span>
      {chain.map((n, i) => (
        <button
          key={i}
          class="chip"
          title="Take out"
          disabled={chain.length === 1}
          onClick={() => set(chain.filter((_, k) => k !== i))}
        >
          {n + 1}
        </button>
      ))}
      <button
        class="btn quiet"
        disabled={chain.length >= 16}
        onClick={() => set([...chain, Math.min(shown.value, patterns.length - 1)])}
      >
        Add the shown pattern
      </button>
    </div>
  );
}
