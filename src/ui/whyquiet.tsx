// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The line over the meter that says why it shows little or nothing.
import { whyQuiet } from "../state/whyquiet.ts";
import { Icon } from "./icons.tsx";

/** The place is always there, so that a screen reader is told what appears in it. */
// TRLC-LINKS: REQ-SND-791
export function WhyQuiet() {
  const why = whyQuiet.value;
  return (
    <div class="whyquiet" role="status" aria-label="Why it is quiet">
      {why && (
        <div>
          <Icon name="warn" />
          <span>{why.text}</span>
          {why.action && (
            <button class="btn" onClick={why.action.run}>
              {why.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
