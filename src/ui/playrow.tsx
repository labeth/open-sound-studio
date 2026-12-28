// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The round play button of a sound in a list.
import { type Sound, selectedId, whyNot } from "../state/library.ts";
import { heard } from "../state/listen.ts";
import { hearOrStop } from "../state/selection.ts";
import { Icon } from "./icons.tsx";

/** A button in a row does its own thing and does not choose the row. */
// TRLC-LINKS: REQ-SND-719
export function only(f: () => void) {
  return (e: Event): void => {
    e.stopPropagation();
    f();
  };
}
// TRLC-LINKS: REQ-SND-719
export function PlayRow({ s, tab }: { s: Sound; tab?: boolean }) {
  const on = heard(s.id);
  const why = whyNot(s);
  const press = () => {
    selectedId.value = s.id;
    hearOrStop(s);
  };
  return (
    <button
      class="rowplay"
      tabIndex={tab ? 0 : -1}
      disabled={!!why}
      title={why}
      aria-label={`${on ? "Stop" : "Play"} ${s.info.title}`}
      onClick={only(press)}
    >
      <Icon name={on ? "stop" : "play"} />
    </button>
  );
}
