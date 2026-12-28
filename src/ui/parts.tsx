// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Small pieces that every page is made of.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Job } from "../state/jobs.ts";
import { Icon, type IconName } from "./icons.tsx";

export type Option<T> = [value: T, text: ComponentChildren];
interface SegProps<T> {
  label: string;
  options: Option<T>[];
  value: T;
  onPick: (v: T) => void;
}
/** One of a few choices, side by side. */
// TRLC-LINKS: REQ-SND-753
export function Seg<T extends string | number>({ label, options, value, onPick }: SegProps<T>) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={v === value} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}
/** One of many choices, in a list that opens. */
// TRLC-LINKS: REQ-SND-753
export function Pick<T extends string>({ label, options, value, onPick }: SegProps<T>) {
  return (
    <select class="field" aria-label={label} value={value} onChange={(e) => onPick(e.currentTarget.value as T)}>
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}
interface IconButtonProps {
  /** For a button that opens a menu. */
  expanded?: boolean;
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  quiet?: boolean;
}
// TRLC-LINKS: REQ-SND-753
export function IconButton({ icon, label, onClick, disabled, quiet, expanded }: IconButtonProps) {
  return (
    <button
      class={`btn icon ${quiet ? "quiet" : ""}`}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
/** A field with its name above it. */
// TRLC-LINKS: REQ-SND-753
export function Labelled({ label, wide, children }: { label: string; wide?: boolean; children: ComponentChildren }) {
  return (
    <label class={`stack ${wide ? "wide2" : ""}`}>
      <span class="legend">{label}</span>
      {children}
    </label>
  );
}
interface NumberProps {
  label: string;
  min: number;
  max: number;
  step?: number | "any";
  value: number;
  onSet: (v: number) => void;
}
/** A number that is taken when the field is left, held within its range. */
// TRLC-LINKS: REQ-SND-753
export function NumberField({ label, min, max, step = 1, value, onSet }: NumberProps) {
  const take = (e: { currentTarget: HTMLInputElement }) => {
    const v = e.currentTarget.valueAsNumber;
    const good = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : value;
    e.currentTarget.value = String(good);
    if (good !== value) onSet(good);
  };
  return (
    <input
      class="field"
      type="number"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={take}
    />
  );
}
/** The field that was pressed since it has the focus. */
let pressed: HTMLInputElement | null = null;
type OfField = { currentTarget: HTMLInputElement };
/** For a field with a name in it: whoever enters it finds the whole name chosen, and typing replaces it. */
export const WHOLE = {
  // TRLC-LINKS: REQ-SND-1000
  onFocus({ currentTarget: f }: OfField): void {
    pressed = null;
    f.select();
    // (Safari puts the cursor in front of the text after this event)
    queueMicrotask(() => document.activeElement === f && f.select());
  },
  /** The browser would put the cursor into the text. That is left to the second press. */
  // TRLC-LINKS: REQ-SND-1000
  onMouseDown(e: OfField & Event): void {
    const f = e.currentTarget;
    if (pressed === f) return;
    e.preventDefault();
    f.focus();
    pressed = f;
  },
};
/** A field that is there only while the user types: it gives its text once, or null after Escape. */
// TRLC-LINKS: REQ-SND-705, REQ-SND-753
export function useEntry(onDone: (text: string | null) => void) {
  const open = useRef(true);
  // Taking the field away moves the focus, which must not count as an answer.
  const done = (text: string | null) => {
    if (open.current) onDone(text);
    open.current = false;
  };
  return {
    onBlur: (e: { currentTarget: HTMLInputElement }) => done(e.currentTarget.value),
    onKeyDown: (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
      if (e.key === "Enter") {
        e.preventDefault(); // or the button that gets the focus next is pressed by it
        done(e.currentTarget.value);
      }
      if (e.key === "Escape") done(null);
    },
  };
}
// TRLC-LINKS: REQ-SND-714, REQ-SND-733
export function Bar({ done }: { done: number }) {
  return (
    <span class="bar">
      <i style={{ transform: `scaleX(${Math.min(1, done)})` }} />
    </span>
  );
}
/** Something the player should know, at the place where it matters. */
// TRLC-LINKS: REQ-SND-755
export function Note({
  tone = "",
  icon = "warn",
  title,
  children,
  action,
}: {
  tone?: "" | "warn" | "bad";
  icon?: IconName;
  title: string;
  children?: ComponentChildren;
  action?: ComponentChildren;
}) {
  return (
    <div class={`note ${tone}`}>
      <Icon name={icon} />
      <div class="grow">
        <b>{title}</b>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}
/** A place with nothing in it: what belongs here, and the first step. */
// TRLC-LINKS: REQ-SND-755
export function Empty({
  title,
  children,
  action,
}: {
  title?: string;
  children: ComponentChildren;
  action?: ComponentChildren;
}) {
  return (
    <div class="empty">
      {title && <h2 class="name">{title}</h2>}
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Seconds since a moment, counted while it is shown. */
// TRLC-LINKS: REQ-SND-730
function useSeconds(since: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.round((now - since) / 1000));
}
const LONG = 20; // seconds without a figure, after which the player is told that this can be right
/** Long work: what is done now, how far it is or how long the whole has taken, and the way to stop it. */
// TRLC-LINKS: REQ-SND-730
export function JobLine({ job }: { job: Job }) {
  const s = useSeconds(job.since);
  const far = job.done === null ? `${s} s` : `${Math.round(100 * job.done)}%`;
  return (
    <div class="jobline" role="status">
      <span class="hint">
        {job.what}, {far}
        {job.usual && ` (${job.usual})`}
        {job.done === null && s >= LONG && ". A long program may take a few minutes."}
      </span>
      <span class={`bar ${job.done === null ? "busy" : ""}`}>
        <i style={{ transform: `scaleX(${job.done ?? 0.3})` }} />
      </span>
      <button class="btn quiet" onClick={job.cancel}>
        Cancel
      </button>
    </div>
  );
}
