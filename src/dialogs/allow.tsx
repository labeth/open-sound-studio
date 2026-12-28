// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import type { RemoteItem } from "../lib/records.ts";
import { answerAllow, stoppedOnce } from "../state/allow.ts";
import { Note } from "../ui/parts.tsx";
import { Ask } from "./dialog.tsx";

/** Asks before the unit may use a file that is on it already. The studio knows only what the unit tells of it. */
// TRLC-LINKS: REQ-SND-651
export function AllowDialog({ item }: { item: RemoteItem }) {
  const stopped = stoppedOnce(item);
  const yes = stopped ? "Allow it all the same" : "Allow";
  return (
    <Ask title={`Allow ${item.name}?`} yes={yes} onAnswer={(agreed) => void answerAllow(agreed)}>
      {stopped && (
        <Note tone="warn" title="The unit stopped once">
          {item.sound?.held
            ? "This sound was playing when it happened, and the unit has held it back since."
            : "Another sound with this name was playing when it happened. This one can have the same fault, or be mended."}
        </Note>
      )}
      <p>
        A sound is a program. On the unit it can do anything: stop the unit, or make it very loud. Allow only sounds
        from people you trust, and turn the volume down before you play one for the first time.
      </p>
      <p class="hint">This counts for this one file. The unit asks again for other sounds of the same maker.</p>
    </Ask>
  );
}
