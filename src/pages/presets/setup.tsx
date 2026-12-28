// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What feeds the shown part: the guitar's way to MIDI, the keyboard, or the drum pattern.
import type { KeysSetup, Part, Preset } from "../../lib/preset.ts";
import { blocksOf, PART_NAME } from "../../lib/preset.ts";
import { change, part } from "../../state/presets.ts";
import { Labelled, NumberField, type Option, Pick, Seg } from "../../ui/parts.tsx";
import { Pattern } from "./pattern.tsx";

const FIRST: Record<Part, string> = {
  guitar: "Add the first sound with the plus. The signal runs from left to right.",
  keys: "Add a synth or a keyboard sound with the plus, then its effects.",
  drums: "Add a drum sound with the plus. The pattern plays it.",
};
const PARTS_SETUP = { guitar: GuitarSetup, keys: KeysPart, drums: Pattern };
// TRLC-LINKS: REQ-SND-742
export function Setup({ p }: { p: Preset }) {
  const Form = PARTS_SETUP[part.value];
  const empty = !blocksOf(p, part.value).length;
  return (
    <div class="setup">
      <h3 class="name">{PART_NAME[part.value]}</h3>
      <p class="hint">
        {empty ? FIRST[part.value] : "Choose a sound in the chain to set its controls for this snapshot."}
      </p>
      <Form p={p} />
    </div>
  );
}
type Plays = "" | "keys" | "drums";
const PLAYS: Option<Plays>[] = [
  ["", "Nothing"],
  ["keys", "Keys"],
  ["drums", "Drums"],
];
const OFF = 0;
const CHANNELS: Option<string>[] = [
  [String(OFF), "Not sent"],
  ...Array.from({ length: 16 }, (_, i): Option<string> => [String(i + 1), `Channel ${i + 1}`]),
];
/** What is heard of the notes, and what is still missing. */
// TRLC-LINKS: REQ-SND-788
function notesHint(p: Preset): string {
  const { plays } = p.midi;
  if (plays && !blocksOf(p, plays).length)
    return `The ${PART_NAME[plays].toLowerCase()} part has no sound yet. Add one there to hear the notes.`;
  return "Guitar to MIDI is not finished: it follows one string at a time, so chords do not work yet.";
}
// TRLC-LINKS: REQ-SND-742
function set(m: Partial<Preset["midi"]>): void {
  change("Guitar to MIDI", (q) => ({ ...q, midi: { ...q.midi, ...m } }));
}
/** The part that the notes of a guitar-to-MIDI sound play. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-788
export function NotesPlay({ p }: { p: Preset }) {
  return (
    <div class="stack2">
      <span class="legend">Notes from a guitar-to-MIDI sound play</span>
      <Seg label="Notes play" options={PLAYS} value={p.midi.plays ?? ""} onPick={(v) => set({ plays: v || null })} />
      <p class="hint">{notesHint(p)}</p>
    </div>
  );
}
/** Where the notes go that a guitar-to-MIDI sound in the chain finds. */
// TRLC-LINKS: REQ-SND-742
function GuitarSetup({ p }: { p: Preset }) {
  return (
    <div class="setupform">
      <NotesPlay p={p} />
      <Labelled label="And go to MIDI out on">
        <Pick
          label="MIDI out"
          options={CHANNELS}
          value={String(p.midi.channel)}
          onPick={(v) => set({ channel: Number(v) })}
        />
      </Labelled>
    </div>
  );
}
type Touch = "linear" | "soft" | "hard" | "fixed";
const TOUCH: Option<Touch>[] = [
  ["linear", "Even"],
  ["soft", "Soft"],
  ["hard", "Hard"],
  ["fixed", "Fixed"],
];
const FIXED = 100;
// TRLC-LINKS: REQ-SND-742
function KeysPart({ p }: { p: Preset }) {
  const { octave, bend, velocity } = p.keys;
  const set = (k: Partial<KeysSetup>) =>
    change("Keyboard", (q) => ({ ...q, keys: { ...q.keys, ...k } }), `keys:${Object.keys(k)}`);
  const fixed = typeof velocity === "number";
  return (
    <div class="setupform">
      <Labelled label="Octave">
        <NumberField label="Octave" min={-3} max={3} value={octave} onSet={(v) => set({ octave: v })} />
      </Labelled>
      <Labelled label="Pitch bend, semitones">
        <NumberField label="Pitch bend" min={0} max={24} value={bend} onSet={(v) => set({ bend: v })} />
      </Labelled>
      <div class="stack2 wide2">
        <span class="legend">Touch</span>
        <Seg
          label="Touch"
          options={TOUCH}
          value={fixed ? "fixed" : velocity}
          onPick={(v) => set({ velocity: v === "fixed" ? FIXED : v })}
        />
      </div>
      {fixed && (
        <Labelled label="Velocity of every note">
          <NumberField label="Velocity" min={1} max={127} value={velocity} onSet={(v) => set({ velocity: v })} />
        </Labelled>
      )}
    </div>
  );
}
