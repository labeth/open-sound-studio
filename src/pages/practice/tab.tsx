// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The guitar part as tablature that runs from right to left to a fixed line, the high string on top.
import { useEffect, useRef } from "preact/hooks";
import type { Mark } from "../../lib/practice/mark.ts";
import { countOf, type Pattern } from "../../lib/practice/pattern.ts";
import type { Due, Part, Song } from "../../lib/practice/song.ts";
import { advance, pattern, position, told } from "../../state/practice.ts";
import { onFrame } from "../../ui/frame.ts";
import { type Sign, SignMark, signOf } from "./marks.tsx";
import { Arrow, plainOf } from "./strokes.tsx";

const ROWS = [5, 4, 3, 2, 1, 0];
const NAMES = ["E", "A", "D", "G", "B", "e"];

/** Same frets on the same strings. */
const same = (a: Due, b: Due | undefined): boolean =>
  JSON.stringify(a.notes.map((n) => n.pitch)) === JSON.stringify(b?.notes.map((n) => n.pitch));

interface ColumnProps {
  due: Due;
  again: boolean;
  mark: Mark | undefined;
}
// TRLC-LINKS: REQ-SND-902, REQ-SND-904
function Frets({ notes, wrong }: { notes: Due["notes"]; wrong: number[] }) {
  return (
    <>
      {notes.map((n) => (
        <b key={n.string} class={wrong.includes(n.pitch) ? "gone" : ""} style={{ gridRow: 6 - n.string! }}>
          {n.fret}
        </b>
      ))}
    </>
  );
}
// TRLC-LINKS: REQ-SND-904
function Badge({ sign }: { sign: Sign | undefined }) {
  if (!sign) return null;
  return (
    <span class="badge">
      <SignMark sign={sign} />
    </span>
  );
}
// TRLC-LINKS: REQ-SND-902, REQ-SND-904
function Column({ due, again, mark }: ColumnProps) {
  const rows = due.notes.map((n) => 6 - n.string!);
  const plate = `${Math.min(...rows)} / ${Math.max(...rows) + 1}`;
  const sign = mark && signOf(mark);
  const chord = due.notes.length > 1;
  return (
    <div
      class={`due ${chord ? "chord" : "one"} ${chord && again ? "again" : ""}`}
      data-sign={sign}
      style={{ "--at": due.at, "--len": due.length }}
    >
      <i class="plate" style={{ gridRow: plate }} />
      <Frets notes={due.notes} wrong={mark?.wrong ?? []} />
      {due.stroke && <Arrow stroke={due.stroke} mark={plainOf(mark?.stroke)} />}
      <Badge sign={sign} />
    </div>
  );
}
const CALM = matchMedia("(prefers-reduced-motion: reduce)");
/** Moves the layer with the song, once a beat for those who want less motion; the numbers of the layer never change while it runs. */
// TRLC-LINKS: REQ-SND-902
export function useRun(place: (layer: HTMLElement, beat: number) => void) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        const now = performance.now();
        advance(now);
        const beat = CALM.matches ? Math.floor(position(now)) : position(now);
        if (layer.current) place(layer.current, beat);
      }),
    [place],
  );
  return layer;
}
const toTheLeft = (layer: HTMLElement, beat: number): void => {
  layer.style.transform = `translateX(calc(var(--beat) * ${(-beat).toFixed(4)}))`;
};
/** The word for each step of each bar, also where the hand passes the strings. */
// TRLC-LINKS: REQ-SND-915
function Counting({ p, bars }: { p: Pattern; bars: number }) {
  const steps = Array.from({ length: bars * p.strokes.length }, (_, i) => i);
  return (
    <>
      {steps.map((i) => (
        <span key={i} class="count" style={{ "--at": i / p.steps }}>
          {countOf(p, i % p.strokes.length)}
        </span>
      ))}
    </>
  );
}
// TRLC-LINKS: REQ-SND-902
export function Tab({ song, part }: { song: Song; part: Part }) {
  const layer = useRun(toTheLeft);
  const barlines = Array.from({ length: song.bars + 1 }, (_, i) => i);
  return (
    <div
      class={`tab ${pattern.value ? "with-strokes" : ""}`}
      role="img"
      aria-label={`Tablature of ${song.title}, ${part.name}`}
    >
      <div class="strings" aria-hidden="true">
        {ROWS.map((s) => (
          <i key={s} style={{ "--thick": `${2.8 - s * 0.35}px` }} />
        ))}
      </div>
      <div class="hitline" aria-hidden="true" />
      <div class="clip" aria-hidden="true">
        <div class="layer" ref={layer}>
          {barlines.map((b) => (
            <i key={b} class="barline" style={{ "--at": b * song.beats }}>
              <span>{b < song.bars ? b + 1 : ""}</span>
            </i>
          ))}
          {song.chords.map((c) => (
            <span key={c.at} class="chordname name" style={{ "--at": c.at }}>
              {c.name}
            </span>
          ))}
          {pattern.value && <Counting p={pattern.value} bars={song.bars} />}
          {part.dues.map((d, i) => (
            <Column key={d.at} due={d} again={same(d, part.dues[i - 1])} mark={told.value[i]} />
          ))}
        </div>
      </div>
      <div class="names" aria-hidden="true">
        {ROWS.map((s) => (
          <span key={s}>{NAMES[s]}</span>
        ))}
      </div>
    </div>
  );
}
