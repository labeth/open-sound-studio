// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The bar that stays on every page: source, play, compare, level.
import { type Signal, signal } from "@preact/signals";
import { SOURCES, type SourceId } from "../audio/phrases.ts";
import { CLASS_COLOR } from "../lib/faustui.ts";
import { clamp } from "../lib/values.ts";
import { dropB, keepB, kept } from "../state/compare.ts";
import { pickFiles } from "../state/files.ts";
import { here, playOrStop, tookOver } from "../state/here.ts";
import {
  bypass,
  hasB,
  match,
  playing,
  type Subject,
  side,
  starting,
  subject,
  tempo,
  trouble,
  volume,
} from "../state/listen.ts";
import { silent, tryAgain } from "../state/silence.ts";
import { audioFile, chooseSource, fits, keyboardOpen, source, useAudio } from "../state/source.ts";
import { hearing } from "../workshop/ear.ts";
import { Icon } from "./icons.tsx";
import { OutMeter } from "./outmeter.tsx";
import { IconButton, NumberField } from "./parts.tsx";

// TRLC-LINKS: REQ-SND-719
function PlayButton() {
  const on = playing.value;
  const can = subject.value !== null || here.value !== null;
  return (
    <button
      class={`playbtn ${on ? "on" : ""}`}
      disabled={!can}
      aria-label={on ? "Stop" : "Play"}
      aria-busy={starting.value}
      title={can ? "Space" : "Choose a sound first"}
      onClick={() => void playOrStop()}
    >
      <Icon name={on ? "stop" : "play"} />
    </button>
  );
}
// TRLC-LINKS: REQ-SND-716, REQ-SND-755
function NowPlaying({ s }: { s: Subject | null }) {
  if (!s && here.value)
    return (
      <div class="what">
        <b class="cut">{here.value.title}</b>
        <span class="hint cut">Press play to hear it</span>
      </div>
    );
  if (!s)
    return (
      <div class="what">
        <b class="cut">Nothing to play yet</b>
        <span class="hint cut">Choose a sound in the library</span>
      </div>
    );
  return (
    <div class="what">
      <b class="cut">{s.title}</b>
      <PlayState />
    </div>
  );
}
/** Why nothing plays, or what makes it play. */
// TRLC-LINKS: REQ-SND-713, REQ-SND-716
function quiet(): string {
  if (starting.value) return "Starting the sound…";
  if (tookOver.value) return "You play. The tune has stopped";
  return subject.value?.kind === "doc" ? "Press play to hear it" : "Stopped";
}
// TRLC-LINKS: REQ-SND-716, REQ-SND-786
function PlayState() {
  if (trouble.value)
    return (
      <span class="hint cut badtext" title={trouble.value}>
        {trouble.value}
      </span>
    );
  if (silent.value)
    return (
      <button class="again badtext" title="Starts the sound output anew" onClick={() => void tryAgain()}>
        No sound. Try again
      </button>
    );
  const instead = hearing.value && `You hear ${hearing.value.says}`;
  return (
    <span class="hint cut" title={instead ?? ""}>
      {playing.value ? (instead ?? "Playing") : quiet()}
    </span>
  );
}
// TRLC-LINKS: REQ-SND-712
function chooseFile(): Promise<void> {
  return pickFiles("audio/*").then(([f]) => useAudio(f));
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-712
function SourcePick({ instrument }: { instrument: boolean }) {
  const list = SOURCES.filter((x) => fits(x.id, instrument));
  const pick = (e: { currentTarget: HTMLSelectElement }) => {
    const id = e.currentTarget.value as SourceId;
    e.currentTarget.value = source.value;
    void (id === "file" && !audioFile.value ? chooseFile() : chooseSource(id));
  };
  const fileText = audioFile.value ?? "Audio file…";
  return (
    <>
      <label class="src">
        <span class="legend">Source</span>
        <select
          class="field"
          value={source.value}
          title={list.find((x) => x.id === source.value)?.hint}
          onChange={pick}
        >
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id === "file" ? fileText : x.name}
            </option>
          ))}
        </select>
      </label>
      {source.value === "file" && (
        <IconButton icon="import" label="Choose another audio file" onClick={() => void chooseFile()} />
      )}
    </>
  );
}
// TRLC-LINKS: REQ-SND-715
function hearSide(n: 0 | 1): void {
  bypass.value = false;
  side.value = n;
}
// TRLC-LINKS: REQ-SND-715
function Versions() {
  const on = (n: 0 | 1) => !bypass.value && side.value === n;
  return (
    <>
      <button aria-pressed={on(0)} onClick={() => hearSide(0)}>
        Now
      </button>
      {hasB.value ? (
        <button aria-pressed={on(1)} title={`${kept.value?.info.title}, as you kept it`} onClick={() => hearSide(1)}>
          Kept
        </button>
      ) : (
        <button title="Keeps the sound as it is now, so that you can change it and hear both" onClick={keepB}>
          Keep to compare
        </button>
      )}
    </>
  );
}
// TRLC-LINKS: REQ-SND-715
function Compare({ s }: { s: Subject | null }) {
  const dry = s?.instrument
    ? "An instrument makes its own sound: there is nothing without it"
    : "Hear what goes in, as if this sound was not there";
  return (
    <div class="ab" role="group" aria-label="Compare">
      <div class="seg">
        {s?.kind === "doc" && <Versions />}
        <button
          disabled={!s || s.instrument}
          aria-pressed={bypass.value}
          title={dry}
          onClick={() => (bypass.value = !bypass.value)}
        >
          Without the effect
        </button>
      </div>
      {hasB.value && <IconButton icon="close" label="Forget the kept one" quiet onClick={dropB} />}
      <label class="tick" title="Plays all that you compare equally loud, because louder always seems better">
        <input type="checkbox" checked={match.value} onChange={(e) => (match.value = e.currentTarget.checked)} />
        <span class="legend">Same loudness</span>
      </label>
    </div>
  );
}
/** In a narrow window the bar has a second row, for what does not fit beside the source. */
const second = signal(false);
/** Opens or closes the second row or the keyboard. A low window has room for one of them. */
// TRLC-LINKS: REQ-SND-711, REQ-SND-779
function toggle(one: Signal<boolean>, other: Signal<boolean>): void {
  one.value = !one.value;
  if (one.value && matchMedia("(max-height: 640px)").matches) other.value = false;
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-779
function MoreButton() {
  return (
    <button
      class="btn second"
      aria-label="Tempo, compare, volume"
      aria-expanded={second.value}
      onClick={() => toggle(second, keyboardOpen)}
    >
      <Icon name="utility" />
    </button>
  );
}
// TRLC-LINKS: REQ-SND-711, REQ-SND-714, REQ-SND-779
export function ListenBar() {
  const s = subject.value;
  return (
    <footer class={`listen ${second.value ? "full" : ""}`} style={s?.cls ? { "--c": CLASS_COLOR[s.cls] } : undefined}>
      <PlayButton />
      <NowPlaying s={s} />
      <SourcePick instrument={s?.instrument ?? false} />
      <div class="bpm">
        <span class="legend">Tempo</span>
        <NumberField
          label="Tempo"
          min={20}
          max={300}
          value={tempo.value}
          onSet={(v) => (tempo.value = clamp(v, 20, 300))}
        />
      </div>
      <span class="grow" />
      <Compare s={s} />
      <MoreButton />
      <button class="btn" aria-expanded={keyboardOpen.value} onClick={() => toggle(keyboardOpen, second)}>
        <Icon name="keys" />
        <span class="wide">Keyboard</span>
      </button>
      <label class="vol">
        <Icon name="volume" label="Volume" />
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={volume.value}
          aria-label="Volume"
          onInput={(e) => (volume.value = e.currentTarget.valueAsNumber)}
        />
      </label>
      <OutMeter />
    </footer>
  );
}
