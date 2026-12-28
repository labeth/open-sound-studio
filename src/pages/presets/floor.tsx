// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What each footswitch and pedal does, laid out as on the floor.
import { useState } from "preact/hooks";
import {
  FIXED_SWITCH,
  type PedalMap,
  type PedalNumber,
  type Preset,
  type SwitchDo,
  withoutKeptPedal,
} from "../../lib/preset.ts";
import { formatValue, fromPos, toPos } from "../../lib/values.ts";
import { change, soundOf, toggleBlock, toSnapshot } from "../../state/presets.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton, Labelled, Seg } from "../../ui/parts.tsx";
import { buttons, type Controlled, decodeJob, encodeJob, knobs, ON_UNIT, PLAIN, shownJob } from "./jobs.ts";

// TRLC-LINKS: REQ-SND-745, REQ-SND-746
export function Floor({ p }: { p: Preset }) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <section class="floor" aria-label="Footswitches and pedals">
      <div class="deck">
        {p.switches.map((w, i) => (
          <Footswitch key={i} p={p} w={w} n={i} open={chosen === i} onOpen={() => setChosen(chosen === i ? null : i)} />
        ))}
      </div>
      {chosen === null ? <Pedals p={p} /> : <JobPick key={chosen} p={p} n={chosen} onClose={() => setChosen(null)} />}
    </section>
  );
}
/** Pressing does here what it does on the unit, where the preview can follow. */
// TRLC-LINKS: REQ-SND-745
function press(p: Preset, w: SwitchDo): void {
  if (w.do === "snapshot") toSnapshot(w.n);
  if (w.do !== "block") return;
  const b = p.blocks.find((x) => x.key === w.block);
  if (b) toggleBlock(b);
}
interface SwitchProps {
  p: Preset;
  w: SwitchDo;
  n: number;
  open: boolean;
  onOpen: () => void;
}
// TRLC-LINKS: REQ-SND-745
function Footswitch({ p, w, n, open, onOpen }: SwitchProps) {
  const fixed = FIXED_SWITCH[n];
  const { text, cls, lit } = shownJob(p, w);
  const works = !fixed && ["block", "snapshot"].includes(w.do);
  return (
    <div class={`fs ${lit ? "lit" : ""} ${open ? "sel" : ""}`} data-cls={cls}>
      <button
        class="cap"
        disabled={!works}
        aria-label={`Press footswitch ${n + 1}, ${fixed ?? text}`}
        onClick={() => press(p, w)}
      />
      {fixed ? (
        <span class="strip-l fixed">{fixed}</span>
      ) : (
        <button
          class="strip-l"
          aria-expanded={open}
          aria-label={`Footswitch ${n + 1}: ${text}. Change`}
          onClick={onOpen}
        >
          {text}
        </button>
      )}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-745
function JobPick({ p, n, onClose }: { p: Preset; n: number; onClose: () => void }) {
  const set = (w: SwitchDo) =>
    change(`Footswitch ${n + 1}`, (q) => ({ ...q, switches: q.switches.map((y, i) => (i === n ? w : y)) }));
  const holds = buttons(p);
  return (
    <div class="pedalbox">
      <div class="row">
        <span class="legend grow">Footswitch {n + 1}</span>
        <IconButton icon="close" label="Back to the pedals" quiet onClick={onClose} />
      </div>
      <select
        class="field"
        aria-label={`Job of footswitch ${n + 1}`}
        value={encodeJob(p.switches[n])}
        onChange={(e) => set(decodeJob(e.currentTarget.value))}
      >
        {p.switches[n].do === "kept" && <option value="kept">{ON_UNIT}</option>}
        {Object.entries(PLAIN).map(([job, text]) => (
          <option key={job} value={job}>
            {text}
          </option>
        ))}
        <optgroup label="Switch a sound">
          {p.blocks.map((b) => (
            <option key={b.key} value={`block|${b.key}`}>
              {soundOf(b)?.info.title ?? b.module}
            </option>
          ))}
        </optgroup>
        <optgroup label="Go to a snapshot">
          {p.snapshots.map((s, i) => (
            <option key={i} value={`snapshot|${i}`}>
              {s.name}
            </option>
          ))}
        </optgroup>
        {holds.length > 0 && (
          <optgroup label="While it is held">
            {holds.map((x) => (
              <option key={x.id} value={`hold|${x.id}`}>
                {x.text}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-746
function setPedal(pedal: PedalNumber, m: Omit<PedalMap, "pedal"> | null): void {
  change(
    `Pedal ${pedal}`,
    (q) => ({
      ...withoutKeptPedal(q, (_, n) => n === pedal),
      pedals: [...q.pedals.filter((y) => y.pedal !== pedal), ...(m ? [{ pedal, ...m }] : [])],
    }),
    `pedal:${pedal}`,
  );
}
/** The pedal moves the control from one end to the other; without a control it does nothing. */
// TRLC-LINKS: REQ-SND-746
function wholeWay(x?: Controlled): Omit<PedalMap, "pedal"> | null {
  return x ? { block: x.block, param: x.item.label, heel: x.param.min, toe: x.param.max } : null;
}
/** What a pedal does that cannot be shown as one of the controls here; empty when there is no such thing. */
// TRLC-LINKS: REQ-SND-746, REQ-SND-936
function hiddenJob(p: Preset, pedal: PedalNumber, m?: PedalMap): string {
  if (m) return "A control of a missing sound";
  return p.kept?.pedals?.[pedal] ? ON_UNIT : "";
}
// TRLC-LINKS: REQ-SND-746
function Pedals({ p }: { p: Preset }) {
  const [pedal, setN] = useState<PedalNumber>(1);
  const list = knobs(p);
  const m = p.pedals.find((x) => x.pedal === pedal);
  const now = list.find((x) => m && x.id === `${m.block}|${m.param}`);
  const stays = now ? "" : hiddenJob(p, pedal, m);
  const move = (id: string) => {
    setPedal(pedal, wholeWay(list.find((y) => y.id === id)));
  };
  return (
    <div class="pedalbox">
      <div class="row">
        <Icon name="pedal" />
        <Seg<PedalNumber>
          label="Pedal"
          options={[
            [1, "Pedal 1"],
            [2, "Pedal 2"],
          ]}
          value={pedal}
          onPick={setN}
        />
      </div>
      <Labelled label="Moves">
        <select class="field" value={now?.id ?? stays} onChange={(e) => move(e.currentTarget.value)}>
          {stays && <option value={stays}>{stays}</option>}
          <option value="">Nothing</option>
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.text}
            </option>
          ))}
        </select>
      </Labelled>
      {m && now && <Reach m={m} x={now} />}
    </div>
  );
}
const ENDS = { heel: "Heel down", toe: "Toe down" } as const;
/** The value of the control at both ends of the pedal. */
// TRLC-LINKS: REQ-SND-746
function Reach({ m, x: { item, param } }: { m: PedalMap; x: Controlled }) {
  const { pedal, ...rest } = m;
  return (
    <div class="reach">
      {(["heel", "toe"] as const).map((end) => {
        const v = m[end];
        return (
          <label key={end} class="mixer">
            <span class="legend">{ENDS[end]}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={toPos(param, item.scale, v)}
              aria-valuetext={formatValue(param, item, v)}
              onInput={(e) =>
                setPedal(pedal, { ...rest, [end]: fromPos(param, item.scale, e.currentTarget.valueAsNumber) })
              }
            />
            <output>{formatValue(param, item, v)}</output>
          </label>
        );
      })}
    </div>
  );
}
