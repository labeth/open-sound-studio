// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// After playing: what went well, how the score is made up, and one thing to do next.
import type { Advice, Exercise } from "../../lib/practice/coach.ts";
import { type Mark, TOLERANCE } from "../../lib/practice/mark.ts";
import type { Part, Song } from "../../lib/practice/song.ts";
import {
  advice,
  bars,
  begin,
  change,
  chosen,
  extraKeys,
  leave,
  lostMarks,
  played,
  player,
  practise,
  result,
  tempo,
  told,
} from "../../state/practice.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton } from "../../ui/parts.tsx";
import { Diagram, shapeOf } from "./diagram.tsx";
import { BarMap, type Sign, SignMark, signOf, WORDS } from "./marks.tsx";
import { Recorded } from "./recording.tsx";
import { Doubts, PatternSheet } from "./strokes.tsx";

const COUNTED: Sign[] = ["right", "early", "late", "wrong", "missed", "unsure"];
// TRLC-LINKS: REQ-SND-904
function praise(points: number | null): string {
  if (points === null) return "The signal is poor: too little could be told for points";
  if (points >= 90) return "Very good";
  return points >= 70 ? "Good, and one thing to work on" : "A start. Take it slower";
}
// TRLC-LINKS: REQ-SND-904, REQ-SND-906
export function Result() {
  const { song } = chosen.value!.entry;
  const part = played.value!;
  return (
    <div class="result-page" data-cls={part.instrument === "keys" ? "keys" : "amp"}>
      <header class="playhead">
        <IconButton icon="left" label="Back to the songs" quiet onClick={leave} />
        <h1 class="name cut">{song.title}</h1>
        <span class="hint cut grow">
          {part.name}, {tempo.value}% tempo
        </span>
        <button class="btn" aria-label="Change" onClick={change}>
          <Icon name="utility" />
          <span class="wide">Change</span>
        </button>
        <button class="btn" aria-label="Play again" onClick={begin}>
          <Icon name="undo" />
          <span class="wide">Play again</span>
        </button>
      </header>
      <div class="result-grid">
        <Marksheet song={song} part={part} />
        <Coach a={advice.value!} />
      </div>
    </div>
  );
}
/** The points, what they are made of, and on how many marks they rest. */
// TRLC-LINKS: REQ-SND-904, REQ-SND-924, REQ-SND-932
function Points({ each }: { each: string }) {
  const { points, unsure } = result.value;
  const all = told.value.length;
  return (
    <div class="total">
      <b class="name">{points ?? "–"}</b>
      <div>
        <h2 class="name">{praise(points)}</h2>
        <p class="hint">
          One point for each {each}, half a point off the beat. What the studio is not sure about does not count: it was
          sure of {all - unsure} of {all}.
        </p>
        {points !== null && 2 * unsure > all && (
          <p class="note-line">These points rest on less than half of the marks.</p>
        )}
        <Gaps />
      </div>
    </div>
  );
}
/** The player did nothing wrong there, and can do something about it. */
// TRLC-LINKS: REQ-SND-999
function Gaps() {
  const n = lostMarks.value;
  if (!n) return null;
  return (
    <p class="note-line">
      Your sound had gaps at {n} of the marks, most likely because this computer was busy. Close other programs and play
      again.
    </p>
  );
}
// TRLC-LINKS: REQ-SND-904
function Marksheet({ song, part }: { song: Song; part: Part }) {
  const r = result.value;
  const signs = told.value.map((m) => ({ at: part.dues[m.index].at, sign: signOf(m) }));
  return (
    <section class="marksheet" aria-label="Marks">
      {player.value === "nobody" && (
        <p class="note-line">This is an example. Nobody played, and the marks are made up; they are not kept.</p>
      )}
      <Points each={part.dues.some((d) => d.notes.length > 2) ? "chord" : "note"} />
      <ul class="counts">
        {COUNTED.map((s) => (
          <li key={s} data-sign={s} class={r[s] ? "" : "zero"}>
            <SignMark sign={s} />
            <b>{r[s]}</b>
            <span>{WORDS[s]}</span>
          </li>
        ))}
      </ul>
      {extraKeys.value > 0 && (
        <p class="hint">
          {extraKeys.value} {extraKeys.value === 1 ? "key" : "keys"} more than the song has. They take no points away.
        </p>
      )}
      <PatternSheet />
      <Doubts />
      <Recorded />
      <h3 class="legend">Bar by bar</h3>
      <BarMap song={song} marks={signs} chosen={bars.value} />
      <h3 class="legend">Early and late</h3>
      <TimingLine marks={told.value} />
    </section>
  );
}
const WIDEST = 150; // ms at the edges of the drawing
/** Every note as a line on the axis of time: before the beat to the left, after it to the right. */
// TRLC-LINKS: REQ-SND-904
function TimingLine({ marks: all }: { marks: Mark[] }) {
  const x = (off: number) => 50 + (50 * Math.max(-WIDEST, Math.min(WIDEST, off))) / WIDEST;
  const free = TOLERANCE.normal;
  return (
    <figure class="timing">
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
        <rect class="free" x={x(-free)} width={x(free) - x(-free)} y="0" height="24" />
        <path class="beat" d="M50 0V24" />
        {all.map((m) => m.off !== null && <path key={m.index} class="hit" d={`M${x(m.off)} 5V19`} />)}
      </svg>
      <figcaption class="hint">
        <span>{WIDEST} ms early</span>
        <span>On the beat, {free} ms free on each side</span>
        <span>{WIDEST} ms late</span>
      </figcaption>
    </figure>
  );
}
// TRLC-LINKS: REQ-SND-906
function barsText({ from, to }: Exercise): string {
  return to - from === 1 ? `Bar ${from + 1}` : `Bars ${from + 1} to ${to}`;
}
// TRLC-LINKS: REQ-SND-906
function Coach({ a }: { a: Advice }) {
  return (
    <aside class="coach" aria-label="What to do next">
      <h2 class="legend">Work on this next</h2>
      <h3 class="name">{a.title}</h3>
      <p class="why">{a.why}</p>
      {a.chord && (
        <Diagram
          shape={shapeOf(a.chord.due)}
          fingers={chosen.value!.entry.song.fingers[shapeOf(a.chord.due)]}
          name={a.title}
          silent={[a.chord.string]}
        />
      )}
      <p>{a.what}</p>
      <dl class="facts2">
        <dt>Loop</dt>
        <dd>{barsText(a.exercise)}</dd>
        <dt>Tempo</dt>
        <dd>{a.exercise.tempo}%, faster after two good rounds</dd>
      </dl>
      <button class="btn main big" onClick={() => practise(a)}>
        <Icon name="play" />
        Practise this
      </button>
      <p class="hint">Three to five minutes are enough. Then play the whole song again.</p>
    </aside>
  );
}
