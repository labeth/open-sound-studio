# Design direction

Sound Studio is the bench where sounds for a floor unit are made and collected. The person has a
guitar or a keyboard in their hands and looks up at the screen from half a metre away. The page is
an instrument, not an admin tool: the sound is always reachable, controls answer at once, and the
only thing that is loud is the sound itself.

## The rule: colour belongs to the sound

The chrome is neutral metal. The fourteen sound classes own the hues, the same ones the unit uses
on its screen and rings. Opening a drive turns the knobs, trace and print orange; opening a reverb turns
them violet. Nothing else may use a hue except signal state: green, amber, red for level, load and
errors. So colour always answers "which kind of sound?" or "is the signal all right?".
Actions are ink: the primary button is solid ink on metal, there is no accent colour.

| token | night | day | use |
|---|---|---|---|
| bench | #111314 | #c9cecb | behind everything |
| panel | #191c1d | #e3e7e4 | working surfaces |
| raised | #232829 | #f4f6f4 | controls, menus |
| line / line-2 | #2e3536 / #4a5455 | #b4bcb8 / #828d89 | hairlines / control edges |
| ink / ink-2 / ink-3 | #eef1f0 / #b0b9b8 / #8b9695 | #131716 / #3b4443 / #535d5b | text, secondary, hints |
| well | #0a0c0d | #0f1213 | screens: scope, meters, unit screen, dark in both themes |

Day is silver hardware, not white paper. Text is AA on its surface (4.5:1), control edges 3:1.

## Type

One family with a width axis, as on engraved panels: **Archivo**. Names of sounds are wide (width
118, weight 650), text is normal, legends beside controls are narrow (width 86, weight 550). Sizes
11, 12, 13, 15, 21, 32. No capitals for labels, no letter spacing. All figures are tabular.
Code is **Commit Mono** 13/20.

## Density and shape

Four-pixel grid. Controls are 30 px high (40 px with a coarse pointer). Surfaces meet at hairlines; they
do not float as cards. Radius 3 for controls, 5 for surfaces that open above others. A shadow only
marks something that is above the page (menu, dialog, drawer).

## Signature

- **The print.** Every sound has a small picture made from its own output: the test phrase of its
  class played through it, height for loudness, brightness for treble. It is the sound's face in
  every list, and the playhead runs through it when it is auditioned.
- **The strip.** A control panel is rows of six, one row per page of the unit, so knob three on the
  screen is knob three under the foot.

## Layout

A top bar holds the five places (Library, Create, Presets, Practice, Unit) and the state of the unit. The
listen bar at the bottom stays on every page: source, play, compare, level. Pages are split panes with a
fixed frame that scroll inside. Below 1080 px the inspector becomes a drawer; below 820 px panes
stack and the listen bar folds to the essentials.

## Motion

Only as an answer: 120 ms ease-out for state, 180 ms for drawers. Meters fall at 20 dB/s. Knobs do not ease,
they follow the hand. With reduced motion, transitions go and meters stay.

## States

Hover raises a surface one step. Focus is a 2 px ink ring with a 2 px gap, always visible from the
keyboard. Selected is a bar of the class colour at the leading edge plus a raised surface, never colour
alone. Disabled keeps its text at 4.5:1 where it carries a reason, and the reason is written next to it.
Empty says what belongs here and offers the first step. Loading keeps the layout. Errors say what
happened and what to do, at the place where it happened.

A sound that sends the notes of a guitar can be silent for good reasons, and a newcomer takes that for a fault. The line
over the meter gives the reason and one button that helps: no part plays the notes, the part is empty, or a chord is
heard. For the last one the page looks at the input ten times a second (`src/audio/chord.ts`) and speaks when 12 of the
last 20 looks were no single string. On GuitarSet that notice comes in all 87 strummed takes of four players, half of the
time within 2.8 s of the first strum. It is rather late than wrong: a look that could also be a bass string does not count.

## Words

Sentence case. A button says what it does and keeps its name: "Add to unit" gives "Added to unit".
"Sound" for a module, "unit" for the device; file names and protocol words stay out of the way.

## The engine, for pages other than the player bar

These parts do not know the player bar. Who changes one of them says so here.

- `audio/engine.ts` `engine`: `start()`, `chain(side, mods)`, `note(e)`, and the live input with `openLive(deviceId)`
  and `closeLive()`. The live input is added to the input of both chains.
- `audio/dsp.ts` `ModuleNode` and `Chain`: they run without a browser, 32 samples at a time at 48 kHz, so a test or a
  worker can use them as well.
- `audio/instance.ts` `Instance`: one program, from Faust or from C. New on 2026-12-23: `tell([kind, a, x])` gives a
  program in C a note event, `events(to)` gives `to.sent(kind, a, b)` each event that it sent in the last block, and
  the constructor takes the player's file as `{ kind, data }` (1 an impulse response, 2 a neural model).
- `audio/dsp.ts` `ModuleNode.notes`: called in the audio thread with each `NoteEvent` that a program in C sends, for
  guitar to MIDI. A `Chain` takes the chain of another part as its second argument and lets the notes play it. Without a
  browser this grades a recording: a `ModuleNode` of `midi/guitar-to-midi`, `process` for each 32 samples, and `notes`.
  They are not sent to the page: practice marks from the input itself.
- `audio/guard.ts` `Guard`: the last stage before the output. It limits every sample to 0.95 and shuts when a sound is
  out of control or far too loud; then `playing` becomes false and `trouble` says why, until `play()` or a new chain.
- `state/app.ts` `notify()` returns the number of the notice, which `dismiss()` takes.

What practice listens with (`audio/hearing.ts`; the messages are `Heard` in `audio/messages.ts`):

- `engine.openInput(deviceId, channel)` and `closeInput()`: the input for listening only. It has an input of its own on
  the engine's node, is never mixed into an output and does not depend on `openLive`. It asks for no echo cancelling,
  noise suppression or automatic level, and rejects when the browser says that one is on.
- `engine.listen(port)`: from then on the engine sends to this port
  - `{ m: "heard", frame, samples }`: 2400 samples of the chosen channel at 48 kHz, as they came. `frame` is the
    audio device's own count at the first of them. A piece with a gap in it is dropped, so `frame` then jumps. What
    the browser loses before the audio thread cannot be seen here.
  - `{ m: "backing", frame, beat, bpm }`: at the start, at each turn of the loop and at each change of the tempo or the
    phrase; `bpm: 0` at the stop. `beat` counts from the start of the phrase. A turn is exact to the sample. A note is
    played at the start of its block, up to 31 samples early; a click in an audio phrase is exact.
  - `{ m: "clock" }`: before the first message of a new audio device, whose frames count from 0 again.
  - `{ m: "ended" }`: the input was unplugged or taken away; `closeInput()` does not send it.

  The messages go through the page, since a port that was given to an audio device is lost with it. The frames are
  counted in the audio thread, so a busy page only delays them.
- `engine.clock`: `currentTime` and `outputLatency` of the audio device, in seconds.
