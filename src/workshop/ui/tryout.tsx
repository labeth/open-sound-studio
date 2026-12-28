// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The two buttons of everything that is offered: hear it on the open sound, and take it.
import { Icon } from "../../ui/icons.tsx";
import { hearAll, hearing } from "../ear.ts";
import { trying } from "../trial.ts";
import { useShown } from "./shown.ts";

interface Offered {
  /** By which it is told what is heard now. */
  id: string;
  name: string;
  hear: () => void;
  take: () => void;
}
/** Whether an offer is what is heard now. */
export const isHeard = (id: string) => hearing.value?.t === "way" && hearing.value.id === id;
/** To hear it without a change of the sound. */
// TRLC-LINKS: REQ-SND-954
function Hear({ id, name, hear }: Offered) {
  const on = isHeard(id);
  return (
    <button
      class="btn"
      aria-label={`${on ? "Hear it as it was" : "Hear it"}: ${name}`}
      aria-pressed={on}
      aria-busy={trying.value === id}
      onClick={() => (on ? hearAll() : hear())}
    >
      <Icon name={on ? "stop" : "play"} />
      {on ? "As it was" : "Hear it"}
    </button>
  );
}
/** `next`: the lesson asks for it; `first`: it is brought into sight. */
// TRLC-LINKS: REQ-SND-953, REQ-SND-954
export function HearOrTake({ next, first, ...o }: Offered & { next?: boolean; first?: boolean }) {
  const both = useShown<HTMLDivElement>(!!next || !!first, "li");
  return (
    <div class="row try" ref={both}>
      <Hear {...o} />
      <button class="btn main" data-next={next || undefined} aria-label={`Take it: ${o.name}`} onClick={o.take}>
        Take it
      </button>
    </div>
  );
}
