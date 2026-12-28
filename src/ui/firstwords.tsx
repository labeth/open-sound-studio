// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What everybody should know before the first sound and the first unit: said once, until it is read.
import { signal } from "@preact/signals";
import { dialog, recall, remember } from "../state/app.ts";
import { PaperLink } from "./away.tsx";
import { Note } from "./parts.tsx";

/** Its value counts the versions of the words: other words are said once more. */
export const READ = { key: "first words", value: "2" } as const;
const unread = signal(recall(READ.key) !== READ.value);
// TRLC-LINKS: REQ-SND-994
function done(): void {
  remember(READ.key, READ.value);
  unread.value = false;
}
/** What the project is, and what it is not. */
// TRLC-LINKS: REQ-SND-994
function Independent() {
  return (
    <>
      This is an independent, unofficial project for the Line 6 Helix LT. It is not affiliated with, endorsed by or
      approved by Line 6 or Yamaha Guitar Group. Line 6 and Helix are trademarks of their owners and are used here only
      to say which unit this is for. Everything here is delivered as is, without any warranty; see{" "}
      <PaperLink to="LICENSE.txt">the LICENSE file</PaperLink>. None of this firmware has ever run on a real unit. It
      may damage a unit, and sound can suddenly be very loud.
    </>
  );
}
/** The dangers, in the words of the README. */
// TRLC-LINKS: REQ-SND-994
export function Dangers() {
  return (
    <>
      <p>
        <Independent /> You use it at your own risk.
      </p>
      <p>
        <b>Not tested on real hardware.</b> The studio, its sounds and the open firmware have only run in a simulator.
        Loading them onto a real unit can make it unusable for good, and may damage it or what is connected to it. There
        may be no way back to the original firmware.
      </p>
      <p>
        <b>Mind your ears.</b> A sound that you make or change can suddenly be very loud and harm speakers and hearing.
        Begin quietly, and most of all with headphones.
      </p>
    </>
  );
}
// TRLC-LINKS: REQ-SND-994
export function FirstWords() {
  if (!unread.value) return null;
  return (
    <div class="keeping firstwords">
      <Note
        tone="warn"
        title="Begin quietly, and do not load anything onto a real unit yet"
        action={
          <span class="row">
            <button class="btn" onClick={() => (dialog.value = "about")}>
              Read why
            </button>
            <button class="btn main" onClick={done}>
              I have read this
            </button>
          </span>
        }
      >
        <Independent />
      </Note>
    </div>
  );
}
