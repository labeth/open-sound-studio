// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Ready presets: one press plays one where it stands, another makes it the player's own.
import { READY, type Ready } from "../lib/ready.ts";
import { byModule } from "../state/library.ts";
import { heardReady, hearReady, useReady } from "../state/ready.ts";
import { Icon } from "./icons.tsx";

/** The kinds of its sounds, in their colours. */
// TRLC-LINKS: REQ-SND-777
function Colours({ chain }: { chain: Ready["chain"] }) {
  return (
    <span class="minichain">
      {chain.map(([m]) => (
        <i key={m} data-cls={byModule.value.get(`org.openhelix.${m}`)?.info.cls ?? "utility"} />
      ))}
    </span>
  );
}
// TRLC-LINKS: REQ-SND-777
function Card({ r }: { r: Ready }) {
  const on = heardReady(r);
  return (
    <li class={on ? "playing" : ""}>
      <button class="hear" aria-pressed={on} onClick={() => void hearReady(r)}>
        <span class="rowplay">
          <Icon name={on ? "stop" : "play"} />
        </span>
        <span class="grow">
          <b>{r.name}</b>
          <small>{r.about}</small>
          <Colours chain={r.chain} />
        </span>
      </button>
      <button class="btn" aria-label={`Open ${r.name}`} onClick={() => useReady(r)}>
        Open
      </button>
    </li>
  );
}
// TRLC-LINKS: REQ-SND-777
export function ReadyList({ list = READY }: { list?: Ready[] }) {
  return (
    <ul class="ready">
      {list.map((r) => (
        <Card key={r.name} r={r} />
      ))}
    </ul>
  );
}
