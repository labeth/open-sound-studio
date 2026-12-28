// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// On-screen keyboard; also played from the computer keyboard while it is open.
import { signal } from "@preact/signals";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { CLASS_COLOR } from "../lib/faustui.ts";
import { clamp } from "../lib/values.ts";
import { handsPlay, playNote } from "../state/here.ts";
import { subject } from "../state/listen.ts";
import { enableMidi, midiInputs } from "../state/midi.ts";
import { keyboardOpen } from "../state/source.ts";
import { Icon } from "./icons.tsx";
import { IconButton } from "./parts.tsx";

const octave = signal(3);
const velocity = signal(0.8);
const pressed = signal<ReadonlySet<number>>(new Set());
const BLACK = new Set([1, 3, 6, 8, 10]);
const LETTERS = "awsedftgyhujkolp;";
const DRUMS_FROM = 35;
// TRLC-LINKS: REQ-SND-713
function isBlack(n: number): boolean {
  return BLACK.has(n % 12);
}
// TRLC-LINKS: REQ-SND-713
function turnOctave(by: number): void {
  octave.value = clamp(octave.value + by, 0, 7);
}

// TRLC-LINKS: REQ-SND-713
function press(n: number): void {
  void playNote({ t: "on", note: n, vel: velocity.value });
  pressed.value = new Set(pressed.value).add(n);
}
// TRLC-LINKS: REQ-SND-713
function release(n: number): void {
  void playNote({ t: "off", note: n });
  pressed.value = new Set([...pressed.value].filter((x) => x !== n));
}

/** Is this key meant for a text field or a shortcut? */
// TRLC-LINKS: REQ-SND-713, REQ-SND-753
function elsewhere(e: KeyboardEvent): boolean {
  return [
    e.ctrlKey,
    e.metaKey,
    e.altKey,
    e.repeat,
    (e.target as HTMLElement).closest("input,textarea,select,dialog,.cm-editor"),
  ].some(Boolean);
}
/** The letters A to ; play from the first key on; Z and X change the octave. */
// TRLC-LINKS: REQ-SND-713
function useLetters(first: number): void {
  useLayoutEffect(() => {
    // (from the moment that the keys are seen)
    const held = new Map<string, number>();
    const down = (e: KeyboardEvent) => {
      if (elsewhere(e)) return;
      const k = e.key.toLowerCase();
      const i = LETTERS.indexOf(k);
      if (k === "z" || k === "x") return turnOctave(k === "z" ? -1 : 1);
      if (i < 0) return;
      held.set(k, first + i);
      press(first + i);
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const n = held.get(k);
      if (held.delete(k)) release(n!);
    };
    // The window hears nothing more of a key that is let go while another window has the focus.
    const letAllGo = () => {
      held.forEach((n) => release(n));
      held.clear();
    };
    const off = new AbortController();
    addEventListener("keydown", down, off);
    addEventListener("keyup", up, off);
    addEventListener("blur", letAllGo, off);
    return () => {
      off.abort();
      letAllGo();
    };
  }, [first]);
}
/** Playing with a pointer, also by sliding over the keys. */
// TRLC-LINKS: REQ-SND-713
function usePointer() {
  const now = useRef<number | null>(null);
  const go = (n: number | null) => {
    if (n === now.current) return;
    if (now.current !== null) release(now.current);
    now.current = n;
    if (n !== null) press(n);
  };
  const under = (e: PointerEvent): number | null => {
    const k = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-note]");
    return k ? Number(k.dataset.note) : null;
  };
  const end = () => go(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      go(under(e));
    },
    onPointerMove: (e: PointerEvent) => {
      if (now.current !== null) go(under(e));
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
  };
}

const WHITE = 30; // pixels
/** How many keys fit: whole octaves and the C above. */
// TRLC-LINKS: REQ-SND-713
function useKeyCount(ref: { current: HTMLElement | null }): number {
  const [n, setN] = useState(25);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setN(clamp(Math.floor(e.contentRect.width / WHITE / 7) * 12 + 1, 13, 49)));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  return n;
}
/** Percent of the width. */
// TRLC-LINKS: REQ-SND-713
function placeOf(n: number, whites: number[]): { left: string; width: string } {
  const w = 100 / whites.length;
  const left = whites.filter((x) => x < n).length * w;
  return isBlack(n) ? { left: `${left - w * 0.31}%`, width: `${w * 0.62}%` } : { left: `${left}%`, width: `${w}%` };
}
/** The drum it plays, the octave at a C, or the letter that plays it. */
// TRLC-LINKS: REQ-SND-710, REQ-SND-713
function legend(n: number, first: number): string {
  const drums = subject.value?.drums ?? [];
  const drum = drums.find((d) => d.note === n)?.label;
  if (drum) return drum;
  return n % 12 === 0 && !drums.length ? `C${n / 12 - 1}` : (LETTERS[n - first] ?? "").toUpperCase();
}
// TRLC-LINKS: REQ-SND-713
function Keys({ first }: { first: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = useKeyCount(ref);
  const pointer = usePointer();
  const notes = Array.from({ length: count }, (_, i) => first + i).filter((n, i) => i < count - 1 || !isBlack(n));
  const whites = notes.filter((n) => !isBlack(n));
  return (
    <div
      class="keys"
      ref={ref}
      role="group"
      aria-label="Piano keys. A to ; on the computer keyboard play them."
      {...pointer}
    >
      {notes.map((n) => (
        <div
          key={n}
          data-note={n}
          class={`${isBlack(n) ? "bk" : "wk"} ${pressed.value.has(n) ? "down" : ""}`}
          style={placeOf(n, whites)}
        >
          <span>{legend(n, first)}</span>
        </div>
      ))}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-713
function MidiState() {
  const names = midiInputs.value;
  if (!names)
    return (
      <button class="btn" onClick={() => void enableMidi()}>
        <Icon name="midi" />
        Use a MIDI keyboard
      </button>
    );
  const text = names.length ? `MIDI: ${names.join(", ")}` : "MIDI is on. Plug in a keyboard.";
  return (
    <p class="hint cut" title={text}>
      {text}
    </p>
  );
}
// TRLC-LINKS: REQ-SND-713
export function Keyboard() {
  const s = subject.value;
  const first = s?.drums.length ? DRUMS_FROM : 12 * (octave.value + 1);
  useLetters(first);
  return (
    <section class="kbd" aria-label="Keyboard" style={s?.cls ? { "--c": CLASS_COLOR[s.cls] } : undefined}>
      <div class="kbd-side">
        <div class="row">
          <span class="legend grow">Octave</span>
          <IconButton icon="left" label="Octave down" onClick={() => turnOctave(-1)} />
          <b>{octave.value}</b>
          <IconButton icon="right" label="Octave up" onClick={() => turnOctave(1)} />
        </div>
        <label class="row">
          <span class="legend">Velocity</span>
          <input
            class="grow"
            type="range"
            min="0.05"
            max="1"
            step="0.01"
            value={velocity.value}
            onInput={(e) => (velocity.value = e.currentTarget.valueAsNumber)}
          />
        </label>
        {handsPlay.value ? <MidiState /> : <p class="hint">Choose a keyboard, synth or drum sound to play it here.</p>}
      </div>
      <Keys first={first} />
      <IconButton icon="close" label="Close the keyboard" quiet onClick={() => (keyboardOpen.value = false)} />
    </section>
  );
}
