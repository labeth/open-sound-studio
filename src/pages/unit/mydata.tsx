// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The player's impulse responses and amp models: import, send, delete.
import { DATA_FILES, type DataItem, lengthOf } from "../../lib/dataitem.ts";
import { sizeText } from "../../lib/filesize.ts";
import { dataItems, kindName, removeData, sendData } from "../../state/data.ts";
import { pickFiles } from "../../state/files.ts";
import { jobs } from "../../state/jobs.ts";
import { importFiles } from "../../state/share.ts";
import { items, online } from "../../state/unit.ts";
import { Icon } from "../../ui/icons.tsx";
import { Empty, IconButton, JobLine } from "../../ui/parts.tsx";
import { SizeTag } from "../../ui/size.tsx";

const choose = (): void => void pickFiles(DATA_FILES, true).then(importFiles);
const Import = () => (
  <button class="btn main" onClick={choose}>
    <Icon name="import" />
    Import files
  </button>
);
// TRLC-LINKS: REQ-SND-728, REQ-SND-755
export function MyData() {
  const l = dataItems.value;
  if (!l.length)
    return (
      <Empty title="No impulse responses or models yet" action={<Import />}>
        A cabinet sound takes an impulse response (.wav), and an amp sound a neural model (.nam). They stay on this
        computer until you add them to a unit.
      </Empty>
    );
  return (
    <div class="tablewrap" tabIndex={0} role="region" aria-label="Impulse responses and models">
      <div class="row tablehead">
        <p class="hint grow">
          Choose them in a preset, in a sound that takes one. What one uses of a DSP comes on top of the sound that
          plays it.
        </p>
        <Import />
      </div>
      <table class="onunits">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kind</th>
            <th class="n less">Length</th>
            <th class="n">Uses of a DSP</th>
            <th class="n less">File</th>
            <th>On the unit</th>
            <th>
              <span class="sr">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {l.map((d) => (
            <Row key={d.id} d={d} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-768, REQ-SND-770
function Row({ d }: { d: DataItem }) {
  return (
    <tr>
      <td>
        <b>{d.name}</b>
      </td>
      <td>{kindName(d.kind)}</td>
      <td class="n less">{d.samples && lengthOf(d.samples)}</td>
      <td class="n">
        <SizeTag cycles={d.cycles} size="normal" />
      </td>
      <td class="n less">{sizeText(d.bytes.length)}</td>
      <td>
        <Send d={d} />
      </td>
      <td class="n">
        <IconButton icon="trash" label={`Delete ${d.name}`} quiet onClick={() => removeData(d)} />
      </td>
    </tr>
  );
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-730
function Send({ d }: { d: DataItem }) {
  const job = jobs.value[d.id];
  if (job) return <JobLine job={job} />;
  if (items.value.some((i) => i.id === d.id))
    return (
      <span class="hint onunit">
        <Icon name="check" />
        On unit
      </span>
    );
  return (
    <button
      class="btn"
      disabled={!online.value}
      title={online.value ? undefined : "Connect a unit first"}
      onClick={() => void sendData(d)}
    >
      Add to unit
    </button>
  );
}
