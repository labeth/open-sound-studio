// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The list of songs and exercises, and what to do today.
import { computed } from "@preact/signals";
import { planOf } from "../../lib/practice/plan.ts";
import type { Due, Part, Song } from "../../lib/practice/song.ts";
import { pickFiles } from "../../state/files.ts";
import { openSongs, removeSong } from "../../state/ownsongs.ts";
import {
  type Entry,
  type Instrument,
  instrument,
  offered,
  open,
  pickInstrument,
  pieceOf,
} from "../../state/practice.ts";
import { progress, today } from "../../state/progress.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton } from "../../ui/parts.tsx";
import { PatternRow } from "./strokes.tsx";

const LEVELS = ["", "Easy", "Fairly easy", "Medium", "Harder", "Hard"];
const GROUPS: [Entry["group"], string][] = [
  ["own", "Your songs"],
  ["songs", "Songs"],
  ["exercises", "Exercises"],
  ["patterns", "Strumming patterns"],
];
const INSTRUMENTS: [Instrument, string, "amp" | "keys"][] = [
  ["guitar", "Guitar", "amp"],
  ["keys", "Keyboard", "keys"],
];
// TRLC-LINKS: REQ-SND-654
function drop(e: DragEvent): void {
  e.preventDefault();
  void openSongs(e.dataTransfer?.files ?? []);
}
// TRLC-LINKS: REQ-SND-901
export function Songs() {
  const color = instrument.value === "keys" ? "keys" : "amp";
  return (
    <div class="lib practice-list" data-cls={color} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <aside class="rail" aria-label="Filter">
        <ul>
          {INSTRUMENTS.map(([id, name, icon]) => (
            <li key={id} data-cls={icon}>
              <button aria-pressed={instrument.value === id} onClick={() => pickInstrument(id)}>
                <Icon name={icon} />
                {name}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <aside class="inspect" aria-label="Today">
        <Today />
      </aside>
      <section class="browse" aria-label="Songs">
        <div class="tools">
          <h1 class="name songs-title">What do you want to play?</h1>
          <span class="grow" />
          <button
            class="btn"
            aria-label="Open a song file"
            onClick={() => void pickFiles(".json", true).then(openSongs)}
          >
            <Icon name="import" />
            <span class="wide">Open a song file</span>
          </button>
        </div>
        <div class="rows">
          {GROUPS.map(([group, name]) => (
            <Group key={group} name={name} group={group} />
          ))}
        </div>
      </section>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-901
function Group({ name, group }: { name: string; group: Entry["group"] }) {
  const rows = offered.value
    .filter((o) => o.entry.group === group)
    .flatMap((o) => o.parts.map((part) => ({ ...o, part })));
  if (!rows.length) return null;
  return (
    <section aria-label={name}>
      <h2 class="ghead">{name}</h2>
      <ul>
        {rows.map(({ entry, part }) => (
          <SongRow key={`${entry.id} ${part.id}`} entry={entry} part={part} />
        ))}
      </ul>
    </section>
  );
}
// TRLC-LINKS: REQ-SND-901
function SongRow({ entry, part }: { entry: Entry; part: Part }) {
  const { song } = entry;
  const name = entry.pattern ? "" : part.name;
  const kept = progress.value[pieceOf(entry, part)];
  const seconds = Math.round((song.bars * song.beats * 60) / song.tempo);
  return (
    <li class={entry.group === "own" ? "ownsong" : ""}>
      <button class="song" onClick={() => open(entry, part)}>
        <span class="who">
          <b class="cut">
            {song.title} <span>{name}</span>
          </b>
          <small class="cut">{kept ? `${kept.points} points last time, ${kept.best} at best` : song.origin}</small>
        </span>
        {entry.pattern ? <PatternRow p={entry.pattern} /> : <Contour song={song} dues={part.dues} />}
        <Level level={part.level} />
        <span class="quietfact">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
        <Icon name="right" />
      </button>
      {entry.group === "own" && (
        <IconButton icon="trash" label={`Remove ${song.title}`} quiet onClick={() => removeSong(entry.id)} />
      )}
    </li>
  );
}
// TRLC-LINKS: REQ-SND-901
function Level({ level }: { level: number }) {
  return (
    <span class="level">
      <span aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} class={n <= level ? "on" : ""} />
        ))}
      </span>
      {LEVELS[level]}
    </span>
  );
}
/** The face of a song: its notes in small, high ones on top. */
// TRLC-LINKS: REQ-SND-901
export function Contour({ song, dues }: { song: Song; dues: Due[] }) {
  const pitches = dues.flatMap((d) => d.notes.map((n) => n.pitch));
  const low = Math.min(...pitches);
  const span = Math.max(12, Math.max(...pitches) - low);
  const wide = 120 / (song.bars * song.beats);
  const d = dues.flatMap((due) =>
    due.notes.map(
      (n) =>
        `M${(due.at * wide).toFixed(1)} ${(26 - (24 * (n.pitch - low)) / span).toFixed(1)}h${Math.max(0.6 * due.length * wide, due.length * wide - 0.8).toFixed(2)}`,
    ),
  );
  return (
    <svg class="print contour" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
      <path class="hi" d={d.join("")} />
    </svg>
  );
}
const pieces = computed(() =>
  offered.value.flatMap(({ entry, parts }) => parts.map((part) => ({ key: pieceOf(entry, part), entry, part }))),
);
// TRLC-LINKS: REQ-SND-653
function plan() {
  const all = pieces.value.map(({ key, entry, part }) => {
    const warms = entry.group === "exercises" || entry.group === "patterns";
    return { key, warms, level: part.level, kept: progress.value[key] };
  });
  return planOf(all, today()).map((t) => ({ ...t, ...pieces.value.find((p) => p.key === t.key)! }));
}
/** What is due, from what was played on the days before. */
// TRLC-LINKS: REQ-SND-653
function Today() {
  const tasks = plan();
  const minutes = tasks.reduce((sum, t) => sum + t.minutes, 0);
  return (
    <div class="today">
      <header>
        <h2 class="name">{tasks.length ? `Today, ${minutes} minutes` : "Done for today"}</h2>
        <p class="hint">
          {tasks.length
            ? "Short and often helps more than long and seldom. Skip what you like."
            : "Play what you like."}
        </p>
      </header>
      <ol>
        {tasks.map(({ key, entry, part, why, minutes: m }) => (
          <li key={key}>
            <button onClick={() => open(entry, part)}>
              <span class="rowplay">
                <Icon name="play" />
              </span>
              <span class="who">
                <b class="cut">{entry.song.title}</b>
                <small>{why}</small>
              </span>
              <span class="quietfact">{m} min</span>
            </button>
          </li>
        ))}
      </ol>
      <p class="hint private">
        <Icon name="key" />
        Your songs and points stay in this browser. What you play is sent nowhere, and stored only when you record it.
      </p>
    </div>
  );
}
