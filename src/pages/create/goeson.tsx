// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A page that was opened anew shows the sound of the last visit: it says so, and has the way to another one.
import { closeDoc, doc, goesOn, info, titleOf } from "../../state/doc.ts";
import { Note } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-794
export function GoesOn() {
  if (!goesOn.value) return null;
  return (
    <Note
      icon="undo"
      title={`You go on with “${info.value?.title ?? titleOf(doc.value!.source)}”`}
      action={
        <button class="btn" onClick={() => void closeDoc()}>
          New sound
        </button>
      }
    >
      It was open when you left. Press play to hear it.
    </Note>
  );
}
