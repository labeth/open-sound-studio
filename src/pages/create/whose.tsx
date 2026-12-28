// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Over the code of somebody else: whose it is, and the step that makes it the player's.
import { declares } from "../../lib/faustui.ts";
import { setDeclares } from "../../lib/source.ts";
import { doc, replaceSource } from "../../state/doc.ts";
import { identity } from "../../state/identity.ts";
import { type Origin, origins, originText, takeOver } from "../../state/makers.ts";
import { Note } from "../../ui/parts.tsx";

/** The source with the player as its maker; the first maker is named in the description. */
// TRLC-LINKS: REQ-SND-656
export function asOwn(source: string, o: Origin, author: string): string {
  const { description = "" } = declares(source);
  const credit = `(after ${originText(o)})`;
  const all = description.includes(credit) ? description : `${description} ${credit}`.trim();
  return setDeclares(source, { author: author || "me", description: all });
}
// TRLC-LINKS: REQ-SND-656
function own(o: Origin): void {
  const { id, source } = doc.value!;
  takeOver(id);
  replaceSource(asOwn(source, o, identity.value.author));
}
// TRLC-LINKS: REQ-SND-656
export function Whose() {
  const o = doc.value && origins.value[doc.value.id];
  if (!o || o.takenOver) return null;
  return (
    <Note
      icon="key"
      title={`Somebody else's code: ${originText(o)}`}
      action={
        <button class="btn" onClick={() => own(o)}>
          Take it over
        </button>
      }
    >
      It is not signed with your key, and you are asked before the unit gets it. Take it over when you have read it and
      answer for what it does. The first maker stays named in its description.
    </Note>
  );
}
