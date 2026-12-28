// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Before playing with a guitar: the input that is listened to, the tuning, and the two short measurements.
import type { Struck } from "../../lib/practice/rises.ts";
import { STRINGS, TUNING } from "../../lib/practice/song.ts";
import { IN_TUNE } from "../../lib/practice/tuner.ts";
import {
  closeInput,
  doing,
  input,
  inputs,
  learnGuitar,
  level,
  measureDelay,
  openInput,
  opening,
  rest,
  STRUMS,
  setup,
  strumsHeard,
  tune,
  tuning,
} from "../../state/hearing.ts";

// TRLC-LINKS: REQ-SND-909
function tuningText(cents: number | null): string {
  if (cents === null) return "Play it";
  if (Math.abs(cents) <= IN_TUNE) return "In tune";
  return cents < 0 ? "Too low" : "Too high";
}
// TRLC-LINKS: REQ-SND-918
export function Tuning() {
  if (!input.value) return null;
  return (
    <section>
      <h2 class="name">Tuning</h2>
      <p class="hint">Play the open strings one after the other, in any order.</p>
      <ul class="tuning">
        {tuning.value.map((cents, s) => (
          <li key={s} class={cents === null ? "waiting" : Math.abs(cents) <= IN_TUNE ? "ok" : "off"}>
            <b title={`${STRINGS[s]} string`}>{s === 5 ? "e" : "EADGB"[s]}</b>
            <span class="needle" aria-hidden="true">
              {cents !== null && <i style={{ left: `${Math.max(2, Math.min(98, 50 + cents))}%` }} />}
            </span>
            <span>{tuningText(cents)}</span>
          </li>
        ))}
      </ul>
      <button class="btn" onClick={tune}>
        Tune again
      </button>
    </section>
  );
}
const CHANNELS = [0, 1, 2, 3];
/** What it listens to is said before the browser asks for it. */
// TRLC-LINKS: REQ-SND-909, REQ-SND-919
export function Listening() {
  return (
    <section>
      <h2 class="name">Listening</h2>
      <p>
        You hear your guitar from the unit or your amplifier, with the sound you like. This page only listens to an
        audio input and marks what you play. It never plays your guitar back, and nothing of it is sent. It is recorded
        only when you press the button for that.
      </p>
      {input.value && <Open />}
      <button key="listen" class="btn" onClick={toggle}>
        {input.value ? "Stop listening" : "Listen to my guitar"}
      </button>
      {!input.value && (
        <p class="hint">
          The browser asks whether this page may use the microphone; that is its word for every audio input. Until then
          the next page shows an example with marks that are made up.
        </p>
      )}
    </section>
  );
}
// TRLC-LINKS: REQ-SND-919
function toggle(): void {
  if (input.value) closeInput();
  else if (!opening.value) void openInput({ device: undefined, channel: 0 });
}
const LOW = 0.02; // of full scale: nothing is played, or the input is turned down
const HIGH = 0.98;
// TRLC-LINKS: REQ-SND-919
function Meter() {
  const v = level.value;
  const word = v > HIGH ? "Too loud: turn the input down" : v < LOW ? "Play something" : "Good";
  return (
    <span class="meterline">
      <meter min={0} max={1} high={HIGH} value={v} aria-label="Level of the input" />
      <span>{word}</span>
    </span>
  );
}
// TRLC-LINKS: REQ-SND-919
function Open() {
  const now = input.value!;
  return (
    <dl class="facts2 inputfacts">
      <dt>Input</dt>
      <dd>
        <select
          class="field"
          aria-label="Audio input"
          value={now.device ?? ""}
          onChange={(e) => void openInput({ device: e.currentTarget.value || undefined, channel: 0 })}
        >
          <option value="">The one the browser takes</option>
          {inputs.value.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <select
          class="field"
          aria-label="Channel"
          value={now.channel}
          onChange={(e) => void openInput({ ...now, channel: Number(e.currentTarget.value) })}
        >
          {CHANNELS.map((c) => (
            <option key={c} value={c}>
              Channel {c + 1}
            </option>
          ))}
        </select>
      </dd>
      <dt>Level</dt>
      <dd>
        <Meter />
      </dd>
      <Delay />
      <Hand />
    </dl>
  );
}
// TRLC-LINKS: REQ-SND-920
function Delay() {
  const { offset } = setup.value;
  const on = doing.value === "clicks";
  return (
    <>
      <dt>Timing</dt>
      <dd>
        <span>{offset === null ? "Not measured yet" : `${Math.round(1000 * offset)} ms from click to string`}</span>
        <button class="btn" disabled={opening.value} onClick={on ? rest : measureDelay}>
          {on ? "Stop" : "Play along with eight clicks"}
        </button>
        {on && <span class="hint">Four clicks count in. Then play one string on each click.</span>}
      </dd>
    </>
  );
}
const EM: Struck[] = [0, 2, 2, 0, 0, 0].map((fret, string) => [TUNING[string] + fret, string]);
/** Which way the next strum goes, and how many of that way came. */
// TRLC-LINKS: REQ-SND-921
function nextStrum(heard: number): string {
  const half = STRUMS / 2;
  return heard < half ? `Now down: ${heard} of ${half} heard.` : `Now up: ${heard - half} of ${half} heard.`;
}
// TRLC-LINKS: REQ-SND-921
function learnedText({ lean, alike }: typeof setup.value): string {
  if (alike) return "Down and up are left out, all else is marked";
  return lean === null ? "Not learned yet" : "This guitar is known";
}
/** Down or up is told better once a few strums of this guitar are known. */
// TRLC-LINKS: REQ-SND-921
function Hand() {
  const on = doing.value === "strums";
  return (
    <>
      <dt>Strumming</dt>
      <dd>
        <span>{learnedText(setup.value)}</span>
        <button class="btn" disabled={opening.value} onClick={on ? rest : () => learnGuitar(EM)}>
          {on ? "Stop" : `Strum E minor ${STRUMS} times`}
        </button>
        {on && (
          <span class="hint">
            Slowly over all strings: four times down, then four times up. {nextStrum(strumsHeard.value)}
          </span>
        )}
      </dd>
    </>
  );
}
