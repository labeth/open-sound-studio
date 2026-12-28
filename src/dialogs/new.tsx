// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { CLASSES, type SoundClass } from "../lib/ohx.ts";
import { closeDialog, fail, go } from "../state/app.ts";
import { closeDoc } from "../state/doc.ts";
import { CLASS_NAME, Icon } from "../ui/icons.tsx";
import { writeOne } from "../workshop/begin.ts";
import { Dialog } from "./dialog.tsx";

const ABOUT: Record<SoundClass, string> = {
  drive: "Clipping, from a push to fuzz",
  amp: "Gain stages and a tone stack",
  cab: "Speaker and microphone",
  dynamics: "Compressor with a meter",
  eq: "Three bands and cuts",
  modulation: "Tremolo that can follow the tempo",
  delay: "Echo that gets darker",
  reverb: "A hall of eight delay lines",
  pitch: "A second, shifted voice",
  synth: "Two oscillators, eight voices",
  keys: "Electric piano, twelve voices",
  drums: "Kick, snare and hats on MIDI keys",
  utility: "Level, balance and phase",
  midi: "Turns a string into notes (in C)",
};
// TRLC-LINKS: REQ-SND-703, REQ-SND-721
async function make(c: SoundClass): Promise<void> {
  closeDialog();
  await closeDoc();
  go("create");
  await writeOne(c);
}
/** Choose the kind of a new sound. */
// TRLC-LINKS: REQ-SND-703
export function NewDialog() {
  return (
    <Dialog title="New sound" onClose={closeDialog} kind="wide">
      <p class="hint">Start from a small program that already works, and change it while you listen.</p>
      <ul class="tplgrid">
        {CLASSES.map((c) => (
          <li key={c}>
            <button data-cls={c} onClick={() => void make(c).catch(fail)}>
              <Icon name={c} />
              <b>{CLASS_NAME[c]}</b>
              <span class="hint">{ABOUT[c]}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
