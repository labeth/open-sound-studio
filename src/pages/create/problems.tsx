// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Under the code: what the compiler says, in words, and the way out of a sound that is too big.
import type { Diagnostic } from "../../lib/diagnostics.ts";
import { broken, compiled, compiling, diagnostics, doc, info } from "../../state/doc.ts";
import { makeLarge, said, tooBig } from "../../state/docbuild.ts";
import { toLine } from "../../ui/editor.tsx";
import { Icon } from "../../ui/icons.tsx";
import { Note } from "../../ui/parts.tsx";
import { Mender } from "../../workshop/ui/mender.tsx";

// TRLC-LINKS: REQ-SND-702
export function Problems({ show }: { show: (file: string) => void }) {
  return (
    <div class={`problems ${broken.value ? "bad" : ""}`} role="status">
      {tooBig.value ? (
        <TooBig what={tooBig.value} />
      ) : (
        <ul>
          {said.value.map((d) => (
            <Problem key={`${d.file}:${d.line}:${d.message}`} d={d} show={show} />
          ))}
        </ul>
      )}
      <Mender />
      {!diagnostics.value.length && <p class="hint">{fine()}</p>}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-701
function fine(): string {
  if (doc.value!.lang === "c") return "C is checked when it is built for the unit";
  if (!compiled.value) return compiling.value ? "Compiling…" : "";
  return `Works. Compiled in ${Math.max(1, Math.round(compiled.value.ms))} ms`;
}
/** The builder refused it for its size. */
// TRLC-LINKS: REQ-SND-729, REQ-SND-733
function TooBig({ what }: { what: string }) {
  const size = info.value?.size;
  if (size !== "normal")
    return (
      <Note
        tone="bad"
        title={size === "unit" ? "Too big, even with the whole unit" : "Too big, even with a DSP for itself"}
      >
        {what}. Use fewer voices, shorter tables or simpler filters.{" "}
        {size === "unit"
          ? "The two halves can differ: helix_part is 0 in the first and 1 in the second."
          : 'With declare helix_size "unit" it gets both DSPs, and no other sound can run beside it.'}
      </Note>
    );
  return (
    <Note
      tone="warn"
      title="Too big for a normal sound"
      action={
        <button class="btn" onClick={makeLarge}>
          Make it a large sound
        </button>
      }
    >
      {what}. A large sound may use all the time and memory that one DSP has for sounds. It costs one of the two DSPs:
      everything else in the preset has to fit on the other. That suits an instrument such as a piano, and is too much
      for an effect.
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-702
function Problem({ d, show }: { d: Diagnostic; show: (file: string) => void }) {
  const go = () => {
    show(d.file ?? "");
    requestAnimationFrame(() => toLine(d.line));
  };
  return (
    <li>
      <button disabled={!d.line} onClick={go}>
        <Icon name="warn" />
        <span class="grow pre">{d.message}</span>
        {d.line > 0 && (
          <span class="hint">
            {d.file ? `${d.file}, line` : "Line"} {d.line}
          </span>
        )}
      </button>
    </li>
  );
}
