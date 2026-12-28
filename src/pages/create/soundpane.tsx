// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The sound of the open document: what is chosen in its picture, its controls, or the unit's screen.
import { computed } from "@preact/signals";
import type { Compiled } from "../../lib/faust.ts";
import { CLASS_COLOR } from "../../lib/faustui.ts";
import { backToB, kept } from "../../state/compare.ts";
import { broken, compiled, compiling, doc, info, resetValues, setValue, values } from "../../state/doc.ts";
import { valuesOf } from "../../state/library.ts";
import { side, subject, trouble } from "../../state/listen.ts";
import { Icon } from "../../ui/icons.tsx";
import { Panel } from "../../ui/panel.tsx";
import { Empty, Note, type Option, Seg } from "../../ui/parts.tsx";
import { Scope } from "../../ui/scope.tsx";
import { UnitScreen } from "../../ui/unitscreen.tsx";
import { picturing, type Told, told } from "../../workshop/state.ts";
import { Explain } from "../../workshop/ui/explain.tsx";

/** Without its picture there is nothing to explain. */
const view = computed(() => (told.value === "explain" && !picturing.value ? "panel" : told.value));
// TRLC-LINKS: REQ-SND-701
function Trouble() {
  if (!trouble.value) return null;
  return (
    <Note tone="bad" title="The sound was stopped">
      {trouble.value}
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-704, REQ-SND-707
export function SoundPane() {
  if (doc.value!.lang === "c") return <CSound />;
  const c = compiled.value;
  const explains = view.value === "explain";
  return (
    <>
      <PaneHead />
      <Trouble />
      <div class={`stage ${broken.value ? "stale" : ""} ${explains ? "tall" : ""}`}>
        {explains ? <Explain /> : <Played c={c} />}
      </div>
      {!explains && <Scope color={c ? CLASS_COLOR[c.info.cls] : CLASS_COLOR.utility} />}
    </>
  );
}
// TRLC-LINKS: REQ-SND-704
function Played({ c }: { c: Compiled | null }) {
  if (c) return <Stage c={c} />;
  return <Empty>{compiling.value ? "Compiling…" : "The controls appear when the program compiles."}</Empty>;
}
// TRLC-LINKS: REQ-SND-702, REQ-SND-707, REQ-SND-715
function PaneHead() {
  return (
    <div class="panehead">
      <Seg
        label="View"
        options={[
          ...(picturing.value ? [["explain", "Explain"] as Option<Told>] : []),
          [
            "panel",
            <>
              <Icon name="panel" />
              Controls
            </>,
          ],
          [
            "screen",
            <>
              <Icon name="unit" />
              Unit screen
            </>,
          ],
        ]}
        value={view.value}
        onPick={(v) => (told.value = v)}
      />
      {broken.value && compiled.value && <span class="hint">Last version that worked</span>}
      <span class="grow" />
      {kept.value && (
        <button class="btn quiet" title="Puts the code and the controls back to what you kept" onClick={backToB}>
          Go back to the kept one
        </button>
      )}
      {(view.value !== "explain" || Object.keys(values.value).length > 0) && (
        <button
          class="btn quiet"
          title="Every control goes to where this sound had it at first. Undo brings yours back"
          onClick={resetValues}
          disabled={!Object.keys(values.value).length}
        >
          Knobs back to start
        </button>
      )}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-704, REQ-SND-707, REQ-SND-715
function Stage({ c }: { c: Compiled }) {
  const b = side.value === 1 ? kept.value : null;
  const now = b
    ? { info: b.info, values: valuesOf(b.info, b.values), onInput: () => {} }
    : { info: c.info, values: valuesOf(c.info, values.value), onInput: setValue };
  if (view.value === "screen") return <UnitScreen {...now} />;
  return <Panel {...now} node={subject.value?.id === doc.value!.id ? 0 : undefined} />;
}
/** C cannot run in the page; its panel can still be looked at. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-704
function CSound() {
  const i = info.value;
  return (
    <>
      <PaneHead />
      <Note title="C sounds are heard on the unit">
        The page can play Faust programs only. Write the C program here, then build it and add it to the unit or the
        simulator.
      </Note>
      <div class="stage">{i && <Panel info={i} values={valuesOf(i, values.value)} onInput={setValue} />}</div>
    </>
  );
}
