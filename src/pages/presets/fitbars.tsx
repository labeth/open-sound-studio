// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// How much of each DSP the preset needs.
import { lacking } from "../../lib/beside.ts";
import { type Fit, fullness } from "../../lib/fit.ts";
import { LIMITS } from "../../lib/limits.ts";
import { presetFit } from "../../state/presets.ts";
import { Bar } from "../../ui/parts.tsx";

// TRLC-LINKS: REQ-SND-733
function hint({ ok, unknown }: Fit, without: string[]): string {
  if (unknown) return `${unknown} of the sounds are not measured yet`;
  const share =
    "The unit has two processors, called DSPs, and shares the sounds out between them itself. This is how full each is, with the tuner, the looper and the metronome off; the way from one sound to the next counts too";
  return ok && without.length ? `${share}. No room is left for: ${without.join(", ")}` : share;
}
/** The places that amp models and impulse responses take, when there are any. */
// TRLC-LINKS: REQ-SND-768
function Played({ models, responses }: Fit["plays"]) {
  const all = [
    { n: models, each: LIMITS.models, name: "amp models" },
    { n: responses, each: LIMITS.responses, name: "impulse responses" },
  ];
  return (
    <>
      {all
        .filter(({ n }) => n > 0)
        .map(({ n, each, name }) => (
          <span key={name} class="tight" title={`Each DSP plays ${each} at most`}>
            {n} of {2 * each} {name}
          </span>
        ))}
    </>
  );
}
// TRLC-LINKS: REQ-SND-733
function Load({ used }: { used: number | null }) {
  if (used === null) return <span class="pct">not known yet</span>;
  return (
    <>
      <Bar done={used} />
      <span class="pct">{fullness(used)}</span>
    </>
  );
}
/** Both DSPs; with a sound that nobody has measured there is no figure. */
// TRLC-LINKS: REQ-SND-733
export function FitBars() {
  const f: Fit | null = presetFit.value;
  if (!f) return null;
  const { used } = f;
  const without = lacking(f.without);
  return (
    <div class="loads" role="group" aria-label="Use of the two DSPs" title={hint(f, without)}>
      {used.map((u, i) => (
        <div key={i} class={f.sure && u > 1 ? "over" : ""}>
          <span class="legend">DSP {i + 1}</span>
          <Load used={f.unknown ? null : u} />
        </div>
      ))}
      <Played {...f.plays} />
      {f.ok && without.length > 0 && <span class="tight">No {without.join(", ")}</span>}
    </div>
  );
}
