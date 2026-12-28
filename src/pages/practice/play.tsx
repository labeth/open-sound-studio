// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// While playing: what is due now, what comes next, and at once what became of it.
import { chordOf } from "../../lib/practice/coach.ts";
import type { Mark } from "../../lib/practice/mark.ts";
import { saying } from "../../lib/practice/saying.ts";
import type { Due, Part, Song } from "../../lib/practice/song.ts";
import { level } from "../../state/hearing.ts";
import {
  bars,
  change,
  chosen,
  current,
  finish,
  leave,
  pause,
  played,
  player,
  result,
  resumeRun,
  running,
  tempo,
  tempoBy,
  told,
} from "../../state/practice.ts";
import { recording } from "../../state/recording.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton } from "../../ui/parts.tsx";
import { Diagram, shapeOf } from "./diagram.tsx";
import { Fall } from "./fall.tsx";
import { BarMap, SignMark, signOf } from "./marks.tsx";
import { Tab } from "./tab.tsx";

// TRLC-LINKS: REQ-SND-904
function silentStrings(d: Due, mark: Mark | undefined): number[] {
  return d.notes.filter((n) => mark?.wrong.includes(n.pitch)).map((n) => n.string!);
}
/** What just happened, in words. */
// TRLC-LINKS: REQ-SND-904
function Feedback({ part }: { part: Part }) {
  const mark = told.value.at(-1);
  if (!mark) return <p class="feedback">Get ready</p>;
  const sign = signOf(mark);
  return (
    <p class="feedback" data-sign={sign}>
      <SignMark sign={sign} />
      {saying(part.dues[mark.index], mark)}
    </p>
  );
}
interface ShapeProps {
  song: Song;
  due: Due | undefined;
  caption: string;
  silent?: number[];
}
// TRLC-LINKS: REQ-SND-902
function Shape({ song, due, caption, silent }: ShapeProps) {
  if (!due) return <div class="shape next" />;
  const name = chordOf(due) ?? "";
  const shape = shapeOf(due);
  return (
    <div class={`shape ${silent ? "now" : "next"}`}>
      <div>
        <span class="legend">{caption}</span>
        <b class="name">{name}</b>
      </div>
      <Diagram shape={shape} fingers={song.fingers[shape]} name={name} silent={silent} />
    </div>
  );
}
/** The shape to hold now, and the one to think of. */
// TRLC-LINKS: REQ-SND-902
function Shapes({ song, part }: { song: Song; part: Part }) {
  const now = part.dues[current.value];
  const name = chordOf(now);
  const next = part.dues.find((d, i) => i > current.value && chordOf(d) !== name);
  const last = told.value.at(-1);
  // The strings that did not ring stay marked while the same chord is held.
  const silent = last && chordOf(part.dues[last.index]) === name ? silentStrings(part.dues[last.index], last) : [];
  const beats = next ? Math.round(next.at - now.at) : 0;
  return (
    <div class="shapes">
      <Shape song={song} due={now} caption="Now" silent={silent} />
      <Shape song={song} due={next} caption={`In ${beats} ${beats === 1 ? "beat" : "beats"}`} />
      <Feedback part={part} />
    </div>
  );
}
// TRLC-LINKS: REQ-SND-902
function lookOf(part: Part): "keys" | "chords" | "notes" {
  if (part.instrument === "keys") return "keys";
  return part.dues.some((d) => chordOf(d)) ? "chords" : "notes";
}
// TRLC-LINKS: REQ-SND-902
export function Play() {
  const { song } = chosen.value!.entry;
  const part = played.value!;
  const signs = told.value.map((m) => ({ at: part.dues[m.index].at, sign: signOf(m) }));
  const look = lookOf(part);
  const at = part.dues[current.value]?.at ?? 0;
  return (
    <div class={`playing-page with-${look}`}>
      <div class="well-stage">
        {look === "chords" ? (
          <Shapes song={song} part={part} />
        ) : (
          <div class="shapes slim">
            <Now song={song} at={at} />
            <Feedback part={part} />
          </div>
        )}
        {look === "keys" ? <Fall song={song} part={part} /> : <Tab song={song} part={part} />}
      </div>
      <BarMap song={song} marks={signs} chosen={bars.value} now={Math.floor(at / song.beats)} />
    </div>
  );
}
/** The chord that the song is on, and the next one. */
// TRLC-LINKS: REQ-SND-902
function Now({ song, at }: { song: Song; at: number }) {
  const i = song.chords.findLastIndex((c) => c.at <= at);
  const [now, next] = [song.chords[Math.max(0, i)], song.chords[i + 1]];
  if (!now) return null;
  return (
    <p class="nowname">
      <b class="name">{now.name}</b>
      {next && <span>then {next.name}</span>}
    </p>
  );
}
/** The bar at the bottom while practising, in the place of the listen bar. */
// TRLC-LINKS: REQ-SND-902
export function Transport() {
  const { song } = chosen.value!.entry;
  const { points } = result.value;
  return (
    <footer class="listen transport">
      <button
        class={`playbtn ${running.value ? "on" : ""}`}
        aria-label={running.value ? "Pause" : "Go on"}
        onClick={running.value ? pause : resumeRun}
      >
        <Icon name={running.value ? "pause" : "play"} />
      </button>
      <div class="what">
        <b class="cut">{song.title}</b>
        <span class="hint cut">
          {played.value!.name}, {tempo.value}% tempo
        </span>
      </div>
      <TempoSteps />
      <span class="grow" />
      <Who />
      {points !== null && (
        <span class="points">
          <b>{points}</b> <span>of 100 so far</span>
        </span>
      )}
      <button class="btn" aria-label="Change" onClick={change}>
        <Icon name="utility" />
        <span class="wide">Change</span>
      </button>
      <button class="btn" aria-label="Finish" onClick={finish}>
        <Icon name="stop" />
        <span class="wide">Finish</span>
      </button>
      <IconButton icon="close" label="Back to the songs" quiet onClick={leave} />
    </footer>
  );
}
const STEP = 10; // percent
/** Slower and faster without leaving the song. */
// TRLC-LINKS: REQ-SND-996
function TempoSteps() {
  return (
    <div class="temposteps row" role="group" aria-label="Tempo">
      <button class="btn" disabled={tempo.value <= 40} onClick={() => tempoBy(-STEP)}>
        Slower
      </button>
      <output class="figure">{tempo.value}%</output>
      <button class="btn" disabled={tempo.value >= 100} onClick={() => tempoBy(STEP)}>
        Faster
      </button>
    </div>
  );
}
/** Whose playing is marked is seen all the time. */
// TRLC-LINKS: REQ-SND-908, REQ-SND-909
function Who() {
  if (player.value === "guitar") return <Hearing />;
  if (player.value === "keys") return <span class="chip hearing">Reading your keyboard</span>;
  return (
    <span class="chip simulated" title="Nobody is playing. The marks are made up, to show how this page works.">
      <span>
        Example<span class="wide">: nobody is playing, the marks are made up</span>
      </span>
    </span>
  );
}
// TRLC-LINKS: REQ-SND-909, REQ-SND-974
function Hearing() {
  return (
    <span class="chip hearing">
      {recording.value ? "Recording" : "Listening"}
      <meter min={0} max={1} value={level.value} aria-label="Level of the input" />
    </span>
  );
}
