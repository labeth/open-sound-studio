// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The keyboard part as notes that fall on their keys. The hands differ by the pattern of the note, and
// each note carries its finger.
import type { Mark } from "../../lib/practice/mark.ts";
import type { Due, Note, Part, Song } from "../../lib/practice/song.ts";
import { current, marks } from "../../state/practice.ts";
import { SignMark, signOf } from "./marks.tsx";
import { useRun } from "./tab.tsx";

const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (n: number): boolean => BLACK.has(n % 12);
export interface Range {
  first: number;
  whites: number[];
  keys: number[];
}
/** Where a group of black keys begins and ends: C to E, F to B. */
const BEGINS = [0, 5];
const ENDS = [4, 11];
// TRLC-LINKS: REQ-SND-902
function edge(from: number, by: number, at: number[]): number {
  return at.includes(from % 12) ? from : edge(from + by, by, at);
}
/** The keys around the notes of the part, whole groups at both ends. */
// TRLC-LINKS: REQ-SND-902
export function rangeOf(part: Part): Range {
  const pitches = part.dues.flatMap((d) => d.notes.map((n) => n.pitch));
  const first = edge(Math.min(...pitches), -1, BEGINS);
  const last = edge(Math.max(...pitches), 1, ENDS);
  const keys = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return { first, keys, whites: keys.filter((n) => !isBlack(n)) };
}
/** Left edge and width in percent of the keyboard. */
// TRLC-LINKS: REQ-SND-902
export function placeOf(n: number, { whites }: Range): { left: string; width: string } {
  const w = 100 / whites.length;
  const left = whites.filter((x) => x < n).length * w;
  return isBlack(n) ? { left: `${left - w * 0.3}%`, width: `${w * 0.6}%` } : { left: `${left}%`, width: `${w}%` };
}
interface FallingProps {
  due: Due;
  note: Note;
  range: Range;
  mark: Mark | undefined;
}
// TRLC-LINKS: REQ-SND-902, REQ-SND-904
function Falling({ due, note, range, mark }: FallingProps) {
  const sign = mark && signOf(mark);
  return (
    <div
      class={`fallnote ${isBlack(note.pitch) ? "black" : ""}`}
      data-hand={note.hand}
      data-sign={sign}
      style={{ ...placeOf(note.pitch, range), "--at": due.at, "--len": due.length }}
    >
      <b>{sign ? <SignMark sign={sign} /> : note.finger}</b>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-902
function Keys({ range, due }: { range: Range; due: Due | undefined }) {
  return (
    <div class="keys" aria-hidden="true">
      {range.keys.map((n) => {
        const now = due?.notes.find((x) => x.pitch === n);
        return (
          <div
            key={n}
            class={`${isBlack(n) ? "bk" : "wk"} ${now ? "due-now" : ""}`}
            data-hand={now?.hand}
            style={placeOf(n, range)}
          >
            <span>{now?.finger ?? (n % 12 === 0 ? `C${n / 12 - 1}` : "")}</span>
          </div>
        );
      })}
    </div>
  );
}
const downwards = (layer: HTMLElement, beat: number): void => {
  layer.style.transform = `translateY(calc(var(--beat) * ${beat.toFixed(4)}))`;
};
// TRLC-LINKS: REQ-SND-902
export function Fall({ song, part }: { song: Song; part: Part }) {
  const layer = useRun(downwards);
  const range = rangeOf(part);
  const barlines = Array.from({ length: song.bars + 1 }, (_, i) => i);
  return (
    <div class="fall" data-cls="keys" role="img" aria-label={`Falling notes of ${song.title}, ${part.name}`}>
      <div class="clip" aria-hidden="true">
        {range.whites
          .filter((n) => n % 12 === 0 || n % 12 === 5)
          .map((n) => (
            <i key={n} class="guide" style={{ left: placeOf(n, range).left }} />
          ))}
        <div class="layer" ref={layer}>
          {barlines.map((b) => (
            <i key={b} class="barline" style={{ "--at": b * song.beats }}>
              <span>{b < song.bars ? b + 1 : ""}</span>
            </i>
          ))}
          {part.dues.flatMap((d, i) =>
            d.notes.map((n) => (
              <Falling key={`${d.at} ${n.pitch}`} due={d} note={n} range={range} mark={marks.value[i]} />
            )),
          )}
        </div>
      </div>
      <Keys range={range} due={part.dues[current.value]} />
    </div>
  );
}
