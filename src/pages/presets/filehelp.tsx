// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What a sound needs that plays a file of the player's: what it is, where it comes from, and the button to load it.
import type { PresetBlock } from "../../lib/preset.ts";
import type { Sound } from "../../state/library.ts";
import { chooseData } from "../../state/presets.ts";
import { type FileKind, importFor } from "../../ui/datacontrol.tsx";
import { Icon } from "../../ui/icons.tsx";
import { Note } from "../../ui/parts.tsx";

const HELP: Record<FileKind, { title: string; button: string; text: string }> = {
  model: {
    title: "Load the amplifier that you want to play",
    button: "Load a model",
    text:
      "A model is a file that ends in .nam. It holds how one real amplifier or pedal sounds at one setting of its " +
      "knobs. Players make them with free capture software and share them on the web, or you make one of your own amplifier. " +
      "The unit plays the small sizes, which are often called nano and feather. Check that whoever made it lets you use it.",
  },
  ir: {
    title: "Load the cabinet or the room that you want to hear",
    button: "Load a response",
    text:
      "An impulse response is a short .wav file. It holds how one loudspeaker cabinet or one room sounds through one " +
      "microphone. Many are shared on the web for free, and recording programs can make one. Check that whoever made it " +
      "lets you use it.",
  },
};
/** Shown until a file is chosen. */
// TRLC-LINKS: REQ-SND-728
export function FileHelp({ b, s }: { b: PresetBlock; s: Sound }) {
  const needs = s.info.params.find((x) => x.resource && !b.data[x.label]);
  if (!needs) return null;
  const kind = needs.resource!;
  const help = HELP[kind];
  return (
    <Note
      title={help.title}
      icon="import"
      action={
        <button class="btn main" onClick={() => void importFor(kind, (d) => chooseData(b, needs.label, d))}>
          <Icon name="import" />
          {help.button}
        </button>
      }
    >
      {help.text}
    </Note>
  );
}
