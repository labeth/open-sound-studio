// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// One sound: hear it, turn its controls, take it to the unit, share it, open its source.
import type { ComponentChildren } from "preact";
import { besideText } from "../../lib/beside.ts";
import type { ModuleInfo } from "../../lib/faustui.ts";
import { keyName } from "../../lib/ohx.ts";
import { needsSource } from "../../lib/source.ts";
import { fail, go } from "../../state/app.ts";
import { tag } from "../../state/browse.ts";
import { BUILD_TIME, builtHere, isBuiltFirst } from "../../state/build.ts";
import { closeDoc, openSound } from "../../state/doc.ts";
import { exportingHxtra } from "../../state/hxtra.ts";
import { addToUnit, removeFromUnit } from "../../state/install.ts";
import { jobs } from "../../state/jobs.ts";
import { removeSound, type Sound, valuesOf, whyNot } from "../../state/library.ts";
import { heard, subject } from "../../state/listen.ts";
import { originOf, originText } from "../../state/makers.ts";
import { thereOf } from "../../state/placed.ts";
import { besideOf, bring, needOf, presets } from "../../state/presets.ts";
import { hearOrStop, put, settingsHere, setValue, valuesHere } from "../../state/selection.ts";
import { sharing } from "../../state/share.ts";
import { tryingStomp } from "../../state/stomp.ts";
import { ClassMark, Icon } from "../../ui/icons.tsx";
import { Marks } from "../../ui/marks.tsx";
import { type Action, TextMenu } from "../../ui/menu.tsx";
import { Panel } from "../../ui/panel.tsx";
import { IconButton, JobLine } from "../../ui/parts.tsx";
import { Print } from "../../ui/print.tsx";
import { SizeText } from "../../ui/size.tsx";

// TRLC-LINKS: REQ-SND-719, REQ-SND-733
export function Detail({ s, onClose }: { s: Sound; onClose: () => void }) {
  const { title, description, cls } = s.info;
  const job = jobs.value[s.id];
  return (
    <div class="detail" data-cls={cls}>
      <header>
        <div class="row">
          <ClassMark cls={cls} text />
          <Marks unfinished={s.info.unfinished} experimental={s.experimental} />
          <span class="grow" />
          <span class="closer">
            <IconButton icon="close" label="Close details" quiet onClick={onClose} />
          </span>
        </div>
        <h2 class="name">{title}</h2>
        {description && <p>{description}</p>}
        <BigPrint s={s} />
        <Actions s={s} busy={!!job} />
        {job ? <JobLine job={job} /> : <BuildWait s={s} />}
      </header>
      {s.presets.length > 0 && <PresetPick s={s} />}
      <Panel
        info={s.info}
        values={valuesHere(s)}
        onInput={(p, v) => setValue(s, p, v)}
        node={subject.value?.id === s.id ? 0 : undefined}
      />
      <Facts s={s} />
    </div>
  );
}
// TRLC-LINKS: REQ-SND-717, REQ-SND-719
function BigPrint({ s }: { s: Sound }) {
  const on = heard(s.id);
  const why = whyNot(s);
  const name = `${on ? "Stop" : "Play"} ${s.info.title}`;
  return (
    <button class="bigprint" aria-label={why ? `${name}: ${why}` : name} disabled={!!why} onClick={() => hearOrStop(s)}>
      <Icon name={on ? "stop" : "play"} />
      {s.print ? <Print print={s.print} id={s.id} /> : <span class="hint">{why ?? name}</span>}
    </button>
  );
}
// TRLC-LINKS: REQ-SND-680, REQ-SND-727
async function openHere(s: Sound): Promise<void> {
  try {
    await closeDoc();
    await openSound(s, settingsHere(s));
    go("create");
  } catch (e) {
    fail(e);
  }
}
// TRLC-LINKS: REQ-SND-731, REQ-SND-732
function UnitActions({ s, busy }: { s: Sound; busy: boolean }) {
  const there = thereOf(s.id);
  const add = (
    <button class="btn" disabled={busy} onClick={() => void addToUnit(s)}>
      <Icon name="plus" />
      {there ? "Update on unit" : "Add to unit"}
    </button>
  );
  if (!there) return add;
  return (
    <>
      <button class="btn" disabled={busy} onClick={() => void removeFromUnit(there)}>
        <Icon name="trash" />
        Remove from unit
      </button>
      {there.sound?.version !== s.info.version && add}
    </>
  );
}
/** Before the player adds a sound: that it has to be built, and how long that takes. */
// TRLC-LINKS: REQ-SND-799
function BuildWait({ s }: { s: Sound }) {
  if (thereOf(s.id) || !isBuiltFirst(s) || builtHere.value.has(s.id)) return null;
  return (
    <p class="hint">
      The first time you add it to the unit, it is built here. That takes about {BUILD_TIME}, longer on a slow computer.
    </p>
  );
}
const RECENT = 6;
/** Into one of the presets that were changed last, or into a new one; at once when there is none yet. */
// TRLC-LINKS: REQ-SND-778
function PresetActions({ s }: { s: Sound }) {
  const params = Object.fromEntries(s.info.params.map((p, i) => [p.label, valuesHere(s)[i]]));
  const recent = presets.value.toSorted((a, b) => b.modified - a.modified).slice(0, RECENT);
  const actions = [
    ...recent.map((p): Action => ["panel", p.name, () => bring(s, params, p)]),
    ["plus", "A new preset", () => bring(s, params, null)] as Action,
  ];
  if (recent.length) return <TextMenu text="Add to preset" icon="panel" actions={actions} />;
  return (
    <button class="btn main" onClick={() => bring(s, params, null)}>
      <Icon name="panel" />
      Add to preset
    </button>
  );
}
function StompActions({ s, busy, closed }: { s: Sound; busy: boolean; closed: boolean }) {
  const stompTitle = closed
    ? "It was shared without its source"
    : "Build and run this sound from RAM on an HX Stomp (writes nothing)";
  const hxtraTitle = closed ? "It was shared without its source" : "Build 16-sample .ohx and check hxtra compatibility";
  return (
    <>
      <button class="btn" title={stompTitle} disabled={busy || closed} onClick={() => (tryingStomp.value = s)}>
        Try on HX Stomp
      </button>
      <button class="btn" title={hxtraTitle} disabled={closed} onClick={() => (exportingHxtra.value = s)}>
        Export for hxtra
      </button>
    </>
  );
}
// TRLC-LINKS: REQ-SND-726, REQ-SND-727
function Actions({ s, busy }: { s: Sound; busy: boolean }) {
  const mine = s.origin === "mine";
  const closed = s.origin === "shared" && s.source === undefined;
  return (
    <div class="row acts">
      <PresetActions s={s} />
      <UnitActions s={s} busy={busy} />
      <button
        class="btn"
        title={closed ? "It was shared without its source" : "The original in the library stays as it is"}
        disabled={closed}
        onClick={() => void openHere(s)}
      >
        <Icon name="edit" />
        {mine ? "Edit" : "Edit a copy"}
      </button>
      <IconButton icon="export" label="Share as a file" onClick={() => (sharing.value = s)} />
      <StompActions s={s} busy={busy} closed={closed} />
      {s.origin !== "library" && (
        <IconButton icon="trash" label={`Delete ${s.info.title}`} onClick={() => removeSound(s)} />
      )}
    </div>
  );
}
/** No name of settings: the player turned a control. */
const CHANGED = "\n";
/** The name of the settings that the controls have now. */
// TRLC-LINKS: REQ-SND-681
function settingsName(s: Sound): string {
  const now = valuesHere(s);
  const are = (params?: Record<string, number>) => valuesOf(s.info, params).every((v, i) => v === now[i]);
  return are() ? "" : (s.presets.find((p) => are(p.params))?.name ?? CHANGED);
}
// TRLC-LINKS: REQ-SND-681, REQ-SND-719
function PresetPick({ s }: { s: Sound }) {
  const name = settingsName(s);
  const pick = (name: string) => put(s, valuesOf(s.info, s.presets.find((p) => p.name === name)?.params));
  return (
    <label class="presetpick">
      <span class="legend">Ready-made settings</span>
      <select class="field" value={name} onChange={(e) => pick(e.currentTarget.value)}>
        {name === CHANGED && <option value={CHANGED}>Changed</option>}
        <option value="">Default</option>
        {s.presets.map((p) => (
          <option key={p.name}>{p.name}</option>
        ))}
      </select>
    </label>
  );
}

// TRLC-LINKS: REQ-SND-718
function Fact({ name, children }: { name: string; children: ComponentChildren }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-718
function signal(i: ModuleInfo): string {
  if (i.voices > 1) return `Instrument, ${i.voices} voices`;
  if (i.nIn === 0) return "Instrument";
  return `${i.nIn === 1 ? "Mono" : "Stereo"} in, ${i.nOut === 1 ? "mono" : "stereo"} out`;
}
// TRLC-LINKS: REQ-SND-756
function Licence({ s }: { s: Sound }) {
  const { license } = s.info;
  const lacking = s.origin === "shared" && s.source === undefined && needsSource(license);
  return (
    <>
      {license || "None given"}
      {lacking && (
        <p class="hint">It came without its source, which this licence entitles you to. Ask the person who sent it.</p>
      )}
    </>
  );
}
/** Its size, and what may come on top. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
function Measured({ s }: { s: Sound }) {
  const takes = s.info.params.some((p) => p.resource);
  const need = needOf(s);
  return (
    <>
      <SizeText {...need} left={need.cycles ? besideText(besideOf(need)) : undefined} />
      {takes && <p class="hint">The amp model or impulse response that you choose for it comes on top.</p>}
    </>
  );
}
/** What is known of a sound that came from somebody else. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-657, REQ-SND-725
function Received({ s }: { s: Sound }) {
  const first = originOf(s);
  if (!first) return null;
  if (s.origin === "mine") return <Fact name="First made by">{originText(first)}</Fact>;
  return (
    <>
      <Fact name="Signature">{s.signer ? <code class="keytext">{keyName(s.signer)}</code> : "Not signed"}</Fact>
      <Fact name="Program">
        {s.source === undefined
          ? "Ready-made, without a source: nobody can read what it does."
          : "Ready-made, with a source. You hear the source here; the two have not been compared."}
      </Fact>
    </>
  );
}
// TRLC-LINKS: REQ-SND-718, REQ-SND-725, REQ-SND-733
function Facts({ s }: { s: Sound }) {
  const i = s.info;
  const there = thereOf(s.id)?.sound?.version ?? i.version;
  return (
    <dl class="facts">
      <Fact name="Size">
        <Measured s={s} />
      </Fact>
      <Fact name="Signal">{signal(i)}</Fact>
      <Fact name="Made by">{i.author || "Unknown"}</Fact>
      <Received s={s} />
      <Fact name="Licence">
        <Licence s={s} />
      </Fact>
      <Fact name="Version">
        {i.version}
        {there !== i.version && ` (unit has ${there})`}
      </Fact>
      {i.tags.length > 0 && (
        <Fact name="Tags">
          <span class="row wrap">
            {i.tags.map((t) => (
              <button key={t} class="chip" onClick={() => (tag.value = t)}>
                {t}
              </button>
            ))}
          </span>
        </Fact>
      )}
    </dl>
  );
}
