// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// "Let something move this": what can move a number while the sound plays, each to be heard before it is taken.
import { info } from "../../state/doc.ts";
import { MOVERS, type Movable, moversFor, moves } from "../movers.ts";
import type { Definition } from "../tree.ts";
import { hear, take } from "../trial.ts";
import { HearOrTake } from "./tryout.tsx";

// TRLC-LINKS: REQ-SND-984
export function Movers({ m, outer }: { m: Omit<Movable, "labels">; outer: Definition }) {
  const all = { ...m, labels: info.value?.params.map((p) => p.label) ?? [] };
  const name = m.target.name;
  return (
    <ul class="movers" aria-label={`What moves “${name}”`}>
      {moversFor(all).map((k, i) => {
        const w = moves(k, all, outer);
        return (
          <li key={k}>
            <b>{MOVERS[k].name}</b>
            <p class="hint">{w.says}</p>
            <HearOrTake
              id={w.id!}
              name={`${w.name} for ${name}`}
              hear={() => hear(w)}
              take={() => take(w)}
              first={!i}
            />
          </li>
        );
      })}
    </ul>
  );
}
