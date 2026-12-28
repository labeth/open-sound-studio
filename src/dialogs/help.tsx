// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { closeDialog, dialog } from "../state/app.ts";
import { Icon } from "../ui/icons.tsx";
import { Dialog } from "./dialog.tsx";

const KEYS: [string, string][] = [
  ["Space", "Play or stop"],
  ["Alt 1 to 5", "Library, Create, Presets, Practice, Unit"],
  ["/ or Ctrl K", "Search the library"],
  ["Ctrl Z, Ctrl Shift Z", "Undo, redo"],
  ["Ctrl S", "Save the sound you are writing"],
  ["Up, Down", "Move through a list; Enter plays, F marks a favourite"],
  ["Alt Left, Alt Right", "Move the focused sound in the chain of a preset"],
  ["Escape, then Tab", "Leave the code; Tab alone moves the text in"],
  ["Arrow keys", "Turn the focused control"],
  ["Mouse wheel", "Turn the control that you clicked last"],
  ["Shift", "Fine steps while turning, by key, wheel or drag"],
  ["Delete or double-click", "Back to the default"],
  ["A to ;", "Play notes while the keyboard is open"],
  ["Z, X", "Octave down, up"],
];
const WORDS: [string, string][] = [
  ["Drive", "Pushes the signal until it breaks up: warm at first, then rough"],
  ["Dynamics", "Makes loud and quiet more alike, or silences what is very quiet"],
  ["EQ and filter", "Lifts or lowers the bass, the middle or the treble"],
  ["Modulation", "Moves the sound slowly: chorus, tremolo, phaser"],
  ["Delay", "Repeats what you play, like an echo"],
  ["Reverb", "Puts the sound into a room"],
  ["Cabinet", "The loudspeaker of an amplifier; without one a drive sounds thin and sharp"],
  ["Preset", "Several sounds one behind the other, with their settings"],
  ["Snapshot", "One of eight settings of the same preset, to switch between while you play"],
  ["Mix", "How much of the effect is added to what you play"],
  ["Sag", "How far the amplifier gives way when you play hard, and comes back"],
  ["DSP 1, DSP 2", "The two processors of the unit; the figure says how much of each a preset uses"],
  ["MIDI out", "Notes that the unit sends on to another instrument"],
];
// TRLC-LINKS: REQ-SND-688
function Words() {
  return (
    <>
      <h3 class="legend">What the words mean</h3>
      <dl class="keyslist">
        {WORDS.map(([word, says]) => (
          <div key={word}>
            <dt>{word}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
// TRLC-LINKS: REQ-SND-917
function PracticeLimits() {
  return (
    <>
      <h3 class="legend">What practice does not notice</h3>
      <p>
        In a strumming pattern: a damped stroke by accident between the others. Down or up is a guess, and so are a
        fault of a single round and two strokes where one belongs, so these are only shown when you open them.
      </p>
      <p>It is less sure with fast real music on an electric guitar than with single notes and scales.</p>
      <p>
        It was tried with recordings of guitarists that we put together into patterns, never yet with somebody who
        practises with it. If it says something that you know is wrong, trust yourself.
      </p>
    </>
  );
}
const WINDOWS = [
  ["keys", "key", "Your name and key"],
  ["work", "export", "Your work"],
  ["about", "help", "About and licences"],
] as const;
// TRLC-LINKS: REQ-SND-671, REQ-SND-725, REQ-SND-757
function Windows() {
  return (
    <div class="row wrap">
      {WINDOWS.map(([window, icon, name]) => (
        <button key={window} class="btn" onClick={() => (dialog.value = window)}>
          <Icon name={icon} />
          {name}
        </button>
      ))}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-688, REQ-SND-753
export function HelpDialog() {
  return (
    <Dialog title="Help" onClose={closeDialog} kind="wide">
      <div class="helpcols">
        <section>
          <h3 class="legend">Shortcuts</h3>
          <dl class="keyslist">
            {KEYS.map(([k, d]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
          <Words />
        </section>
        <section>
          <h3 class="legend">How it works</h3>
          <p>
            Every sound is a small program. The studio plays it here in the browser, and the same program runs on the
            unit.
          </p>
          <p>The first six controls of a sound are the six knobs of the unit. The next six are its second page.</p>
          <p>
            What you hear a sound with is chosen by its kind: a drive gets a guitar riff, a delay a single line. Choose
            it yourself beside Play, and it stays.
          </p>
          <p>
            You can add sounds without the studio too. Switch the unit to drive mode, so that it shows as a USB drive,
            and copy the files to it: sounds (.ohx) to SOUNDS, impulse responses to IRS, amp models to MODELS. The unit
            checks them in the same way, and lists a file that it refuses with the reason. None of this has been tried
            on a real unit yet: it may damage it.
          </p>
          <p>
            Nothing you do here leaves this computer. There is no account and no server. You share a sound by sending
            its file.
          </p>
          <PracticeLimits />
          <Windows />
        </section>
      </div>
    </Dialog>
  );
}
