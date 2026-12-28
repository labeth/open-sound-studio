// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The controls of a module's panel. Every one is a real form control or an ARIA slider, works from
// the keyboard, by drag, by wheel, and by typing a value.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { UiItem, Widget } from "../lib/faustui.ts";
import { choiceAt, formatValue, parseNumber, quantise, toPos } from "../lib/values.ts";
import { useEntry } from "./parts.tsx";
import { type ControlProps, useTurn } from "./turn.ts";

// TRLC-LINKS: REQ-SND-705
function Ctl({ kind, item, children }: { kind: string; item: UiItem; children: ComponentChildren }) {
  return (
    <div class={`ctl ${kind}`} data-name={item.label} data-tip={item.tip}>
      <span class="legend cut">{item.label}</span>
      {children}
    </div>
  );
}
/** What a screen reader says of a turning control. */
// TRLC-LINKS: REQ-SND-753
function spoken({ item, param, value }: ControlProps) {
  return {
    "aria-label": item.label,
    "aria-valuemin": param.min,
    "aria-valuemax": param.max,
    "aria-valuenow": value,
    "aria-valuetext": formatValue(param, item, value),
    "aria-description": item.tip,
  };
}

/** The value under a control; click it to type a number. */
// TRLC-LINKS: REQ-SND-705, REQ-SND-706
function Readout(p: ControlProps) {
  const [typing, setTyping] = useState(false);
  if (typing) return <Typed {...p} onDone={() => setTyping(false)} />;
  return (
    <button class="readout" tabIndex={-1} title="Click to type a value" onClick={() => setTyping(true)}>
      {formatValue(p.param, p.item, p.value)}
    </button>
  );
}
// TRLC-LINKS: REQ-SND-753
function focusAll(e: HTMLInputElement | null): void {
  if (e && document.activeElement !== e) e.select();
}
// TRLC-LINKS: REQ-SND-705
function Typed({ item, param, value, onInput, onDone }: ControlProps & { onDone: () => void }) {
  const entry = useEntry((text) => {
    const v = parseNumber(text ?? "");
    if (v !== null) onInput(quantise(param, v));
    onDone();
  });
  return (
    <input
      class="readout"
      aria-label={`${item.label} value`}
      defaultValue={String(Number(value.toPrecision(5)))}
      size={6}
      ref={focusAll}
      {...entry}
    />
  );
}

const START = 0.75 * Math.PI;
const SWEEP = 1.5 * Math.PI;
// TRLC-LINKS: REQ-SND-705
function at(t: number, r: number): string {
  return [Math.cos, Math.sin].map((f) => (32 + r * f(START + SWEEP * t)).toFixed(2)).join(" ");
}
// TRLC-LINKS: REQ-SND-705
function arc(a: number, b: number): string {
  const far = Math.abs(b - a);
  return far < 0.002 ? "" : `M${at(a, 27)}A27 27 0 ${far * 1.5 > 1 ? 1 : 0} ${b > a ? 1 : 0} ${at(b, 27)}`;
}
/** Where the coloured part of the scale begins: at zero when the range crosses it. */
// TRLC-LINKS: REQ-SND-705
function origin({ param, item }: ControlProps): number {
  return param.min < 0 && param.max > 0 ? toPos(param, item.scale, 0) : 0;
}
// TRLC-LINKS: REQ-SND-705
function Knob(p: ControlProps) {
  const { bind, held } = useTurn(p, "knob");
  const pos = toPos(p.param, p.item.scale, p.value);
  const def = toPos(p.param, p.item.scale, p.param.def);
  return (
    <Ctl kind={`knob ${held ? "held" : ""}`} item={p.item}>
      <div {...bind} {...spoken(p)} class="dial">
        <svg viewBox="0 0 64 60" aria-hidden="true">
          <path class="track" d={arc(0, 1)} />
          <path class="val" d={arc(origin(p), pos)} />
          <circle class="cap" cx="32" cy="32" r="19.5" />
          <path class="ptr" d={`M${at(pos, 9)}L${at(pos, 17)}`} />
          <path class="tick" d={`M${at(def, 30)}L${at(def, 33)}`} />
        </svg>
      </div>
      <Readout {...p} />
    </Ctl>
  );
}
// TRLC-LINKS: REQ-SND-705
function Slider(p: ControlProps) {
  const { bind } = useTurn(p, "track");
  const pos = `${100 * toPos(p.param, p.item.scale, p.value)}%`;
  return (
    <Ctl kind="slide" item={p.item}>
      <div {...bind} {...spoken(p)} class="track-x">
        <i style={{ width: pos }} />
        <b style={{ left: pos }} />
      </div>
      <Readout {...p} />
    </Ctl>
  );
}
// TRLC-LINKS: REQ-SND-705
function NumberBox({ item, param, value, onInput }: ControlProps) {
  const by = (n: number) => onInput(quantise(param, value + n * (param.step || 1)));
  const take = (e: { currentTarget: HTMLInputElement }) => {
    onInput(quantise(param, parseNumber(e.currentTarget.value) ?? value));
    e.currentTarget.value = String(value);
  };
  return (
    <Ctl kind="num" item={item}>
      <div class="stepper">
        <button aria-label={`Less ${item.label}`} onClick={() => by(-1)}>
          −
        </button>
        <input
          class="field"
          inputMode="decimal"
          aria-label={item.label}
          value={Number(value.toPrecision(6))}
          onChange={take}
        />
        <button aria-label={`More ${item.label}`} onClick={() => by(1)}>
          +
        </button>
      </div>
      <span class="readout">{item.unit}</span>
    </Ctl>
  );
}
// TRLC-LINKS: REQ-SND-705
function Menu({ item, value, onInput }: ControlProps) {
  const choices = item.choices!;
  return (
    <Ctl kind="menu" item={item}>
      <select
        class="field"
        aria-label={item.label}
        value={choiceAt(choices, value)}
        onChange={(e) => onInput(choices[Number(e.currentTarget.value)][1])}
      >
        {choices.map(([text], i) => (
          <option key={text} value={i}>
            {text}
          </option>
        ))}
      </select>
    </Ctl>
  );
}
const STEPS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
// TRLC-LINKS: REQ-SND-705, REQ-SND-753
function Radio({ item, value, onInput }: ControlProps) {
  const choices = item.choices!;
  const now = choiceAt(choices, value);
  const move = (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const d = STEPS[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (now + d + choices.length) % choices.length;
    onInput(choices[n][1]);
    e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[n].focus();
  };
  return (
    <Ctl kind="radio" item={item}>
      <div role="radiogroup" aria-label={item.label} class="options" onKeyDown={move}>
        {choices.map(([text, v], i) => (
          <button
            key={v}
            role="radio"
            aria-checked={i === now}
            tabIndex={i === now ? 0 : -1}
            class="cut"
            onClick={() => onInput(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </Ctl>
  );
}
// TRLC-LINKS: REQ-SND-705
function Switch({ item, param, value, onInput }: ControlProps) {
  const on = value >= 0.5;
  return (
    <Ctl kind="switch" item={item}>
      <button
        role="switch"
        aria-checked={on}
        aria-label={item.label}
        class="toggle"
        onClick={() => onInput(on ? 0 : 1)}
      >
        <i />
      </button>
      <span class="readout">{formatValue(param, item, value)}</span>
    </Ctl>
  );
}
/** On while it is held. */
// TRLC-LINKS: REQ-SND-705
function Momentary({ item, onInput }: ControlProps) {
  const up = () => onInput(0);
  const down = (e: KeyboardEvent) => {
    if ([" ", "Enter"].includes(e.key) && !e.repeat) onInput(1);
  };
  return (
    <Ctl kind="moment" item={item}>
      <button
        class="push"
        aria-label={item.label}
        onPointerDown={() => onInput(1)}
        onPointerUp={up}
        onPointerLeave={up}
        onBlur={up}
        onKeyDown={down}
        onKeyUp={up}
      />
      <span class="readout">Hold</span>
    </Ctl>
  );
}
const WIDGETS: Record<Exclude<Widget, "meter">, (p: ControlProps) => ComponentChildren> = {
  knob: Knob,
  slider: Slider,
  menu: Menu,
  radio: Radio,
  switch: Switch,
  button: Momentary,
  number: NumberBox,
};
// TRLC-LINKS: REQ-SND-705
export function Control(p: ControlProps) {
  const { widget } = p.item;
  const W = widget === "meter" ? Knob : WIDGETS[widget];
  return <W {...p} />;
}
