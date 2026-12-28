// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Beside a mistake: what is wrong, and the button that mends it.
import { broken, doc } from "../../state/doc.ts";
import { said } from "../../state/docbuild.ts";
import { changed } from "../edit.ts";
import type { Mend } from "../mend.ts";
import { goBack, mendIt, mends, worked } from "../mending.ts";
import { isFaust, text } from "../state.ts";

/** The lines that a change makes, as they will stand. */
// TRLC-LINKS: REQ-SND-956
function linesOf(m: Mend): string {
  const now = changed(text.value!, m.changes).split("\n");
  const was = new Set(text.value!.split("\n"));
  return now.filter((l) => l.trim() && !was.has(l)).join("\n");
}
// TRLC-LINKS: REQ-SND-956
function Remedy({ m }: { m: Mend }) {
  return (
    <div>
      <p>{m.wrong}</p>
      <pre class="writes">
        <code>{linesOf(m)}</code>
      </pre>
      <button class="btn main" onClick={() => mendIt(m)}>
        {m.does}
      </button>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-956
function WayBack() {
  const { id, source } = doc.value!;
  if (worked.value?.id !== id || worked.value.source === source) return null;
  return (
    <p class="row">
      <button class="btn" onClick={goBack}>
        Go back to what worked
      </button>
      <span class="hint">You hear the sound as it was before the mistake.</span>
    </p>
  );
}
/** `alone`: there is no list of the mistakes beside it. */
// TRLC-LINKS: REQ-SND-956
export function Mender({ alone = false }) {
  if (!broken.value || !isFaust.value) return null;
  return (
    <section class="mender" aria-label="Something is wrong in the code" role={alone ? "status" : undefined}>
      {alone && !mends.value.length && <p>{said.value[0]?.message}</p>}
      {mends.value.map((m) => (
        <Remedy key={m.does} m={m} />
      ))}
      <WayBack />
    </section>
  );
}
