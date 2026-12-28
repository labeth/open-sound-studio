// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The size of a sound: a share of a DSP as text and as a bar, and a mark of two boxes, one or both
// of them full, for a sound that needs one DSP or both for itself.
import type { SoundSize } from "../lib/faustui.ts";
import { percent, share } from "../lib/fit.ts";
import type { Size } from "../state/presets.ts";

type Special = Exclude<SoundSize, "normal">;
/** In a list, on hover, and in the details. */
const WORDS: Record<Special, { short: string; long: string; costs: string }> = {
  large: {
    short: "Own DSP",
    long: "Needs one of the two DSPs for itself",
    costs: "The effects after it run on the other DSP.",
  },
  unit: {
    short: "Whole unit",
    long: "Uses the whole unit",
    costs: "Both DSPs play it, so no other sound can run beside it in a preset.",
  },
};
// TRLC-LINKS: REQ-SND-733
export function Boxes({ size }: { size: Special }) {
  return (
    <svg class="own" viewBox="0 0 17 9" aria-hidden="true">
      <path class="full" d="M.5.5h7v8h-7z" />
      <path class={size === "unit" ? "full" : ""} d="M9.5.5h7v8h-7z" />
    </svg>
  );
}
/** In a list: short. */
// TRLC-LINKS: REQ-SND-733
export function SizeTag({ cycles, size }: Size) {
  if (size !== "normal")
    return (
      <span class="size" title={`${WORDS[size].long}. ${WORDS[size].costs}`}>
        <Boxes size={size} />
        {WORDS[size].short}
      </span>
    );
  if (!cycles)
    return (
      <span class="size none" title="Not measured yet. A sound is measured when it is built for the unit">
        –
      </span>
    );
  return (
    <span class="size" title={`Uses up to ${percent(cycles)} of what a DSP has for sounds`}>
      <span class="bar">
        <i style={{ transform: `scaleX(${Math.min(1, share(cycles))})` }} />
      </span>
      {percent(cycles)}
    </span>
  );
}
/** In the details of a sound: a sentence. */
// TRLC-LINKS: REQ-SND-733
export function SizeText({ cycles, size, left }: Size & { left?: string }) {
  if (size === "normal")
    return <>{cycles ? `Normal: up to ${percent(cycles)} of what a DSP has for sounds` : "Not measured yet"}</>;
  return (
    <>
      <Boxes size={size} /> {WORDS[size].long}
      <p class="hint">
        {WORDS[size].costs} {left}
      </p>
    </>
  );
}
