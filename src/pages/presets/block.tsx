// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The controls of the chosen sound, for the current snapshot.
import { percent, secondRun } from "../../lib/fit.ts";
import { blocksOf, type Preset, type PresetBlock, paramsOf } from "../../lib/preset.ts";
import { type Sound, valuesOf } from "../../state/library.ts";
import {
  chooseData,
  hasInputChoice,
  moveBlock,
  removeBlock,
  setParams,
  setStereo,
  sizeOf,
  soundOf,
  useInAll,
} from "../../state/presets.ts";
import { nodeOf, silent } from "../../state/rig.ts";
import { ClassMark } from "../../ui/icons.tsx";
import { type Action, MoreMenu } from "../../ui/menu.tsx";
import { Panel } from "../../ui/panel.tsx";
import { Empty, type Option, Seg } from "../../ui/parts.tsx";
import { FileHelp } from "./filehelp.tsx";
import { picking } from "./rig.tsx";
import { NotesPlay } from "./setup.tsx";

// TRLC-LINKS: REQ-SND-742, REQ-SND-755
export function BlockPanel({ p, b }: { p: Preset; b: PresetBlock }) {
  const s = soundOf(b);
  if (s) return <Known p={p} b={b} s={s} />;
  return (
    <Empty
      title="This sound is not in your library"
      action={
        <button class="btn" onClick={() => removeBlock(b.key)}>
          Remove from preset
        </button>
      }
    >
      The preset asks for {b.module}, version {b.version}. Import its file to hear it. Its settings are kept.
    </Empty>
  );
}
/** What can be done with a block: also what else needs a mouse to drag it, or the Alt key. */
// TRLC-LINKS: REQ-SND-682, REQ-SND-742, REQ-SND-744
function actionsOf(p: Preset, b: PresetBlock): Action[] {
  const all = blocksOf(p, b.part);
  const at = all.indexOf(b);
  const left: Action = ["left", "Move to the left", () => moveBlock(b.key, at - 1)];
  const right: Action = ["right", "Move to the right", () => moveBlock(b.key, at + 2)];
  return [
    ...(at > 0 ? [left] : []),
    ...(at < all.length - 1 ? [right] : []),
    ["redo", "Replace with another sound", () => (picking.value = { at, instead: b.key })],
    ["copy", "Use these settings in all snapshots", () => useInAll(b)],
    ["trash", "Remove from preset", () => removeBlock(b.key)],
  ];
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-744
function Known({ p, b, s }: { p: Preset; b: PresetBlock; s: Sound }) {
  const { info } = s;
  const why = silent.value[b.key];
  const node = nodeOf(b);
  return (
    <div class="plate" data-cls={info.cls}>
      <header class="platehead">
        <ClassMark cls={info.cls} />
        <h3 class="name cut">{info.title}</h3>
        <span class="grow" />
        {s.presets.length > 0 && <PresetOfSound b={b} s={s} />}
        <MoreMenu label="More for this sound" actions={actionsOf(p, b)} />
      </header>
      {why && <p class="hint platehint">{why}</p>}
      <FileHelp b={b} s={s} />
      {hasInputChoice(b) && <InputChoice b={b} />}
      {info.cls === "midi" && (
        <div class="platehint">
          <NotesPlay p={p} />
        </div>
      )}
      <Panel
        info={info}
        values={valuesOf(info, paramsOf(p, b))}
        node={node < 0 ? undefined : node}
        onInput={(i, v) => setParams(b, { [info.params[i].label]: v })}
        data={{ chosen: b.data, onChoose: (label, d) => chooseData(b, label, d) }}
      />
    </div>
  );
}
const INPUTS: Option<"mono" | "stereo">[] = [
  ["mono", "Mono"],
  ["stereo", "Stereo (runs twice)"],
];
/** What a drive or an amplifier does with a stereo signal, and what a second run costs. */
// TRLC-LINKS: REQ-SND-773
function InputChoice({ b }: { b: PresetBlock }) {
  const size = sizeOf(b);
  const more = percent(secondRun(size));
  return (
    <div class="row inputchoice">
      <span class="legend">Input</span>
      <Seg
        label="Input"
        options={INPUTS}
        value={b.stereo ? "stereo" : "mono"}
        onPick={(v) => setStereo(b, v === "stereo")}
      />
      {size.cycles > 0 && (
        <span class="hint">{b.stereo ? `Mono takes ${more} less` : `Stereo (runs twice) takes ${more} more`}</span>
      )}
    </div>
  );
}
/** Settings that came with the sound. */
// TRLC-LINKS: REQ-SND-742
function PresetOfSound({ b, s }: { b: PresetBlock; s: Sound }) {
  const load = (e: { currentTarget: HTMLSelectElement }) => {
    const x = s.presets.find((y) => y.name === e.currentTarget.value);
    if (x) setParams(b, x.params, `Load ${x.name}`);
    e.currentTarget.value = "";
  };
  return (
    <label class="row">
      <span class="legend">Settings</span>
      <select class="field" value="" onChange={load}>
        <option value="" disabled>
          Load…
        </option>
        {s.presets.map((x) => (
          <option key={x.name}>{x.name}</option>
        ))}
      </select>
    </label>
  );
}
