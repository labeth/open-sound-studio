// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Before playing: what to play and how fast, whether the guitar is in tune, and where the signal comes from.
import type { ComponentChildren } from "preact";
import { noteName } from "../../lib/practice/chords.ts";
import type { Pattern } from "../../lib/practice/pattern.ts";
import type { Fullness, Part, Song } from "../../lib/practice/song.ts";
import { input } from "../../state/hearing.ts";
import { enableMidi, midiInputs } from "../../state/midi.ts";
import {
  bars,
  begin,
  chosen,
  fullness,
  leave,
  leftHanded,
  open,
  pattern,
  patterns,
  pickHand,
  played,
  tempo,
  there,
} from "../../state/practice.ts";
import { keyboardThere, lastKey } from "../../state/pressed.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton, type Option, Seg } from "../../ui/parts.tsx";
import { Listening, Tuning } from "./listening.tsx";
import { RecordOffer } from "./recording.tsx";
import { Contour } from "./songs.tsx";
import { PatternRow } from "./strokes.tsx";

const FULLNESS: Option<Fullness>[] = [
  ["beats", "First beat only"],
  ["strums", "Every beat"],
  ["full", "Everything"],
];
const HANDS: Option<"left" | "right">[] = [
  ["right", "Right-handed"],
  ["left", "Left-handed"],
];
// TRLC-LINKS: REQ-SND-901, REQ-SND-903
export function Ready() {
  const { entry, part } = chosen.value!;
  const { song } = entry;
  const guitar = part.instrument === "guitar";
  const others = song.parts.filter((p) => p.instrument === part.instrument);
  return (
    <div class="ready-page" data-cls={guitar ? "amp" : "keys"}>
      <header class="playhead">
        <IconButton icon="left" label="Back to the songs" quiet onClick={leave} />
        <h1 class="name cut">{song.title}</h1>
        <span class="hint cut grow">{song.origin}</span>
      </header>
      <div class="ready-grid">
        <section class="setup" aria-label="How to play it">
          <div class="bigcontour">
            <Contour song={song} dues={played.value!.dues} />
          </div>
          {others.length > 1 && <PartLine others={others} />}
          <TempoLine song={song} />
          {patterns.value.length > 0 && <PatternLine />}
          <MuchLine />
          {!entry.pattern && <BarsLine song={song} />}
          {guitar && <HandLine />}
          <div class="go">
            <button class="btn main big" onClick={begin}>
              <Icon name="play" />
              Start
            </button>
            <StartHint />
          </div>
        </section>
        <aside class="checks" aria-label="Your instrument">
          {guitar ? <GuitarState /> : <KeyboardState />}
        </aside>
      </div>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-901
function Line({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="line">
      <span class="legend">{label}</span>
      <div class="row">{children}</div>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-908, REQ-SND-920
function StartHint() {
  if (there.value !== "nobody") return <span class="hint">One bar is counted in.</span>;
  const words = {
    guitar: input.value
      ? "Play along with the eight clicks first. Until then this shows an example."
      : "Without your guitar this shows an example. Nobody is marked.",
    keys: "Without your keyboard this shows an example. Nobody is marked.",
  };
  return <span class="hint">{words[chosen.value!.part.instrument]}</span>;
}
/** A pattern is played whole. */
// TRLC-LINKS: REQ-SND-903
function MuchLine() {
  if (pattern.value) return null;
  return (
    <Line label="How much">
      <Seg label="How much" options={FULLNESS} value={fullness.value} onPick={(f) => (fullness.value = f)} />
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-901
function PartLine({ others }: { others: Part[] }) {
  const { entry, part } = chosen.value!;
  return (
    <Line label="Part">
      <Seg
        label="Part"
        options={others.map((p): Option<string> => [p.id, p.name])}
        value={part.id}
        onPick={(id) => open(entry, others.find((p) => p.id === id)!)}
      />
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-909
function GuitarState() {
  return (
    <>
      <Listening />
      <RecordOffer />
      <Tuning />
    </>
  );
}
/** With which strokes the chords are played; an exercise is one pattern. */
// TRLC-LINKS: REQ-SND-916
function PatternLine() {
  const now = pattern.value;
  return (
    <Line label="Strumming">
      {!chosen.value!.entry.pattern && (
        <div class="chips" role="group" aria-label="Strumming">
          <PatternChip name="As written" p={null} />
          {patterns.value.map((p) => (
            <PatternChip key={p.id} name={p.name} p={p} />
          ))}
        </div>
      )}
      {now && <PatternRow p={now} />}
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-916
function PatternChip({ name, p }: { name: string; p: Pattern | null }) {
  return (
    <button class="chip" title={p?.about} aria-pressed={pattern.value === p} onClick={() => (pattern.value = p)}>
      {name}
    </button>
  );
}
// TRLC-LINKS: REQ-SND-901
function TempoLine({ song }: { song: Song }) {
  return (
    <Line label="Tempo">
      <input
        type="range"
        min="40"
        max="100"
        step="5"
        value={tempo.value}
        aria-label="Tempo in percent"
        onInput={(e) => (tempo.value = e.currentTarget.valueAsNumber)}
      />
      <b class="figure">{tempo.value}%</b>
      <span class="hint">{Math.round((song.tempo * tempo.value) / 100)} beats a minute</span>
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-901
function BarsLine({ song }: { song: Song }) {
  return (
    <Line label="Bars">
      <div class="chips" role="group" aria-label="Bars">
        <Range name="Whole song" from={0} to={song.bars} />
        {song.sections.map((s) => (
          <Range key={s.name} {...s} />
        ))}
      </div>
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-902
function HandLine() {
  return (
    <Line label="Hand">
      <Seg
        label="Hand"
        options={HANDS}
        value={leftHanded.value ? "left" : "right"}
        onPick={(h) => pickHand(h === "left")}
      />
    </Line>
  );
}
// TRLC-LINKS: REQ-SND-901
function Range({ name, from, to }: { name: string; from: number; to: number }) {
  const on = bars.value.from === from && bars.value.to === to;
  return (
    <button class="chip" aria-pressed={on} onClick={() => (bars.value = { from, to })}>
      {name}
    </button>
  );
}

// TRLC-LINKS: REQ-SND-905
function keyName(pitch: number): string {
  return `${noteName(pitch)}${Math.floor(pitch / 12) - 1}`;
}
/** The keys that the part needs, from the lowest to the highest. */
// TRLC-LINKS: REQ-SND-905
function rangeOf(part: Part): string {
  const pitches = part.dues.flatMap((d) => d.notes.map((n) => n.pitch));
  return `${keyName(Math.min(...pitches))} to ${keyName(Math.max(...pitches))}`;
}
// TRLC-LINKS: REQ-SND-905
function Connected({ part }: { part: Part }) {
  return (
    <>
      <p class="fine">
        <Icon name="check" />
        {midiInputs.value!.join(", ")}
      </p>
      <dl class="facts2">
        <dt>Last key</dt>
        <dd>{lastKey.value === null ? "Press one to see that it arrives" : keyName(lastKey.value)}</dd>
        <dt>This part</dt>
        <dd>{rangeOf(part)}, with C4 in the middle of the keyboard</dd>
      </dl>
    </>
  );
}
// TRLC-LINKS: REQ-SND-905
function Missing() {
  if (midiInputs.value) return <p>No MIDI keyboard is connected. Plug one in; it appears here by itself.</p>;
  return (
    <button class="btn" onClick={() => void enableMidi()}>
      <Icon name="midi" />
      Read my MIDI keyboard
    </button>
  );
}
// TRLC-LINKS: REQ-SND-905, REQ-SND-909
function KeyboardState() {
  return (
    <section>
      <h2 class="name">Keyboard</h2>
      <p>
        You hear your keyboard from the unit or from its own speakers. This page only reads the keys and marks them. It
        does not play them, and nothing of it is sent.
      </p>
      {keyboardThere.value ? <Connected part={chosen.value!.part} /> : <Missing />}
    </section>
  );
}
