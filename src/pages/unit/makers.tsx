// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The makers whose sounds go to the unit without a question, and the way to end that.
import { keyName } from "../../lib/ohx.ts";
import { distrust, distrustAll, makers } from "../../state/makers.ts";
import { Empty, IconButton } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-659
export function Makers() {
  const all = Object.entries(makers.value);
  if (!all.length)
    return (
      <Empty title="You trust nobody yet">
        The studio asks before it adds a sound of somebody else to the unit. There you can choose not to be asked again
        for sounds that are signed with the same key.
      </Empty>
    );
  return (
    <div class="tablewrap" tabIndex={0} role="region" aria-label="Makers you trust">
      <div class="row tablehead">
        <p class="hint grow">
          Sounds signed with these keys go to the unit without a question. The unit keeps a list of its own.
        </p>
        <button class="btn" onClick={distrustAll}>
          Trust nobody
        </button>
      </div>
      <table class="onunits">
        <thead>
          <tr>
            <th>Name on the sound</th>
            <th>Key</th>
            <th>
              <span class="sr">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {all.map(([key, name]) => (
            <Row key={key} pub={key} name={name} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-659
function Row({ pub, name }: { pub: string; name: string }) {
  return (
    <tr>
      <td>
        <b>{name || "No name given"}</b>
      </td>
      <td>
        <code class="keytext">{keyName(pub)}</code>
      </td>
      <td class="n">
        <IconButton
          icon="trash"
          label={`Do not trust ${name || keyName(pub)} any more`}
          quiet
          onClick={() => distrust(pub)}
        />
      </td>
    </tr>
  );
}
