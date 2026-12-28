// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What is on the connected unit.

import { besideText } from "../../lib/beside.ts";
import { sizeText } from "../../lib/filesize.ts";
import { CLASSES } from "../../lib/ohx.ts";
import { type RemoteItem, type RemoteSound, remoteSize } from "../../lib/records.ts";
import { allowing } from "../../state/allow.ts";
import { go } from "../../state/app.ts";
import { kindName } from "../../state/data.ts";
import { removeFromUnit } from "../../state/install.ts";
import { selectedId, sounds } from "../../state/library.ts";
import { isOf } from "../../state/placed.ts";
import { besideOf, needThere, readFromUnit } from "../../state/presets.ts";
import { items, online, refused, unitPresets } from "../../state/unit.ts";
import { ClassMark } from "../../ui/icons.tsx";
import { Marks } from "../../ui/marks.tsx";
import { Empty, IconButton, Note } from "../../ui/parts.tsx";
import { SizeTag } from "../../ui/size.tsx";

/** Sounds in the order of their kinds, then impulse responses and models. */
// TRLC-LINKS: REQ-SND-733
function rank(i: RemoteItem): number {
  return i.sound ? CLASSES.indexOf(i.sound.cls) : CLASSES.length + i.kind;
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-755
function NoItems() {
  const library = (
    <button class="btn main" onClick={() => go("library")}>
      Open the library
    </button>
  );
  return (
    <Empty title="The unit has no added sounds" action={library}>
      Find one in the library and press Add to unit.
    </Empty>
  );
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-755
export function Contents() {
  if (!online.value)
    return (
      <Empty title="Nothing to show yet">
        Connect a unit to see its sounds. The trial unit is a good place to try things.
      </Empty>
    );
  const l = [...items.value].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  if (!l.length)
    return (
      <>
        <NoItems />
        <Stored />
        <Refused />
      </>
    );
  return (
    <div class="tablewrap" tabIndex={0} role="region" aria-label="Items on the unit">
      <table class="onunits">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kind</th>
            <th class="n less">Version</th>
            <th>Size on a DSP</th>
            <th class="n less">File</th>
            <th class="n less">Presets</th>
            <th>State</th>
            <th>
              <span class="sr">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {l.map((i) => (
            <Row key={i.id} i={i} />
          ))}
        </tbody>
      </table>
      <Stored />
      <Refused />
    </div>
  );
}
// TRLC-LINKS: REQ-SND-686
async function openCopy(slot: number): Promise<void> {
  await readFromUnit(slot);
  go("presets");
}
/** The presets that it plays without the studio. */
// TRLC-LINKS: REQ-SND-686, REQ-SND-733
function Stored() {
  const { list, current } = unitPresets.value;
  if (!list.length) return null;
  return (
    <table class="onunits" aria-label="Presets on the unit">
      <thead>
        <tr>
          <th>Preset</th>
          <th>Slot</th>
          <th>
            <span class="sr">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map(({ slot, name }) => (
          <tr key={slot}>
            <td>
              <b>{name}</b>
            </td>
            <td>
              {slot + 1}
              {slot === current && <span class="hint"> (plays now)</span>}
            </td>
            <td class="n">
              <button class="btn" aria-label={`Open a copy of ${name}`} onClick={() => void openCopy(slot)}>
                Open a copy
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
/** Files that somebody copied to its drive and that it cannot use. */
// TRLC-LINKS: REQ-SND-733
function Refused() {
  const l = refused.value;
  if (!l.length) return null;
  return (
    <Note
      tone="warn"
      title={l.length === 1 ? "The unit does not use a file" : `The unit does not use ${l.length} files`}
    >
      <ul>
        {l.map((f) => (
          <li key={f.file}>
            <b>{f.file}</b>: {f.reason}
          </li>
        ))}
      </ul>
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
function Row({ i }: { i: RemoteItem }) {
  const s = i.sound;
  return (
    <tr data-cls={s?.cls}>
      <td>
        <Name i={i} />
        {s && <WhatFits s={s} />}
      </td>
      <td>{s ? <ClassMark cls={s.cls} text /> : kindName(i.kind)}</td>
      <td class="n less">{s?.version}</td>
      <td>
        <SizeTag cycles={s?.cycles ?? i.cycles ?? 0} size={remoteSize(s)} />
      </td>
      <td class="n less">{sizeText(i.size)}</td>
      <td class="n less">{i.uses}</td>
      <td>{s && <State i={i} s={s} />}</td>
      <td class="n">
        <IconButton icon="trash" label={`Remove ${i.name}`} quiet onClick={() => void removeFromUnit(i)} />
      </td>
    </tr>
  );
}
/** With a sound that takes a DSP or the whole unit: what still fits beside it. */
// TRLC-LINKS: REQ-SND-998
function WhatFits({ s }: { s: RemoteSound }) {
  if (remoteSize(s) === "normal" || !s.cycles) return null;
  return <p class="hint">{besideText(besideOf(needThere(s)))}</p>;
}
/** Opens the sound in the library when it is there too. */
// TRLC-LINKS: REQ-SND-733
function Name({ i }: { i: RemoteItem }) {
  const here = sounds.value.find((s) => isOf(i, s.id));
  if (!here) return <b>{i.name}</b>;
  const open = () => {
    selectedId.value = here.id;
    go("library");
  };
  return (
    <button class="linkish" onClick={open}>
      {i.name}
    </button>
  );
}
// TRLC-LINKS: REQ-SND-651, REQ-SND-725, REQ-SND-733, REQ-SND-775
function State({ i, s }: { i: RemoteItem; s: RemoteSound }) {
  if (s.waiting || s.held) {
    const why = s.held ? "The unit stopped while it was playing" : "The unit does not use it until you have said yes";
    return (
      <span class="row">
        <span class="flag" title={why}>
          {s.held ? "Held back" : "Waiting"}
        </span>
        <button class="btn" title={why} onClick={() => (allowing.value = i)}>
          Allow
        </button>
      </span>
    );
  }
  return (
    <>
      <span class="hint">{s.signed ? "Signed" : "Not signed"}</span>
      <Marks {...s} />
    </>
  );
}
