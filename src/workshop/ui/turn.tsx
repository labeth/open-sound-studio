// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The numbers of a part, as sliders that say what is heard at their ends.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import type { Param, UiItem } from "../../lib/faustui.ts";
import { info, setValue, values } from "../../state/doc.ts";
import { amount } from "../amount.ts";
import { step } from "../course.ts";
import { makeKnob, rangeOf, setNumber } from "../edit.ts";
import { isMover, ofNumber, type Target } from "../movers.ts";
import { offeredIn, type Turned } from "../numbers.ts";
import { fromSlider, type Range, STEPS, toSlider } from "../slider.ts";
import { definitions, program, write } from "../state.ts";
import { announce } from "../taken.ts";
import { type Definition, definitionsOf, type Tree } from "../tree.ts";
import type { Take } from "../words.ts";
import { Movers } from "./movers.tsx";
import { useShown } from "./shown.ts";

interface RowProps {
  name: string;
  unit?: string;
  v: number;
  range: Range;
  ends?: Pick<Take, "low" | "high">;
  /** What it is for, and the word for where it stands. */
  about?: string;
  word?: string;
  onSet: (v: number) => void;
  /** To make a knob of a number; a knob is one already. */
  onKnob?: () => void;
  /** What could move it. */
  movers?: ComponentChildren;
}
const PAUSE = 110;
/** While it is dragged the text is not written with every pixel. */
// TRLC-LINKS: REQ-SND-955
function useCalm(f: (v: number) => void): (v: number) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return (v) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => f(v), PAUSE);
  };
}
// TRLC-LINKS: REQ-SND-955
function Slide({ name, said, v, range, onSet }: Pick<RowProps, "name" | "v" | "range" | "onSet"> & { said: string }) {
  const calm = useCalm(onSet);
  const now = step.value?.turn === name;
  return (
    <label>
      <span>{name}</span>
      <output>{said}</output>
      <input
        ref={useShown<HTMLInputElement>(now)}
        data-next={now || undefined}
        type="range"
        min={0}
        max={STEPS}
        value={toSlider(v, range)}
        aria-label={name}
        aria-valuetext={said}
        onInput={(e) => calm(fromSlider(e.currentTarget.valueAsNumber, range))}
      />
    </label>
  );
}
// TRLC-LINKS: REQ-SND-955
function ToKnob({ name, onKnob }: { name: string; onKnob: () => void }) {
  const now = step.value?.knob === name;
  return (
    <button
      ref={useShown<HTMLButtonElement>(now)}
      data-next={now || undefined}
      class="btn"
      aria-label={`Make a knob on the unit: ${name}`}
      onClick={onKnob}
    >
      Make a knob on the unit
    </button>
  );
}
// TRLC-LINKS: REQ-SND-955
function Row({ name, unit, v, range, ends, about, word, onSet, onKnob, movers }: RowProps) {
  const [moving, setMoving] = useState(false);
  return (
    <div class="turnrow">
      <Slide name={name} said={word ?? amount(v, { name, unit, range, about })} v={v} range={range} onSet={onSet} />
      {ends && (
        <span class="ends" aria-hidden="true">
          <span>{ends.low}</span>
          <span>{ends.high}</span>
        </span>
      )}
      {about && <p class="hint">{about}.</p>}
      <div class="row">
        {movers && (
          <button
            class="btn"
            aria-label={`Moved by…: ${name}`}
            aria-expanded={moving}
            onClick={() => setMoving(!moving)}
          >
            Moved by…
          </button>
        )}
        {onKnob ? <ToKnob name={name} onKnob={onKnob} /> : <span class="hint">A knob on the unit</span>}
      </div>
      {moving && movers}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-955
function isNow(v: number, { word, ...of }: Parameters<typeof amount>[1] & { word?: string }): string {
  return `“${of.name}” is now ${word ?? amount(v, of)}.`;
}
/** The word on a knob that has words for its steps. */
const wordAt = (item: UiItem | undefined, v: number) => item?.choices?.find(([, c]) => c === Math.round(v))?.[0];
/** What is heard at the ends of a knob, when that is said of the same kind of number, or else what it is for. */
// TRLC-LINKS: REQ-SND-955, REQ-SND-963
function meantBy(item: UiItem | undefined, take: Take | null): Pick<RowProps, "ends" | "about"> {
  if (take && take.unit === item?.unit) return { ends: take };
  return { about: item?.tip?.replace(/\.$/, "") };
}
// TRLC-LINKS: REQ-SND-955
function KnobRow({ p, i, n: { take, use }, ...of }: { p: Param; i: number; n: Extract<Turned, { t: "knob" }> } & Of) {
  const item = info.value!.ui.pages.flatMap((g) => g.items).find((x) => x.p === i);
  const range = { lo: p.min, hi: p.max, log: item?.scale === "log" || undefined };
  const v = values.value[p.label] ?? p.def;
  const set = (x: number) => {
    setValue(i, x);
    announce(isNow(x, { name: p.label, unit: item?.unit, range, word: wordAt(item, x) }), null);
  };
  const target = use && { name: p.label, v: p.def, range: { ...range, unit: item?.unit }, at: use.at, knob: use };
  const movers = target && <CanMove target={target} {...of} />;
  const said = { ...meantBy(item, take), word: wordAt(item, v) };
  return <Row name={p.label} unit={item?.unit} v={v} range={range} {...said} onSet={set} movers={movers} />;
}
/** What could move a number of a part. */
// TRLC-LINKS: REQ-SND-984
function CanMove({ target, part, hears }: { target: Target } & Of) {
  const m = { program: program.value!, all: definitions.value, target, part, hears };
  return <Movers m={m} outer={topOf(part)} />;
}
/** A name that no other knob of the sound has. */
// TRLC-LINKS: REQ-SND-955
function freeLabel(wish: string): string {
  const taken = new Set(info.value?.params.map((p) => p.label));
  let label = wish;
  for (let n = 2; taken.has(label); n++) label = `${wish} ${n}`;
  return label;
}
interface Of {
  /** The definition of the part that the numbers are shown for. */
  part: Definition;
  /** One signal goes into it. */
  hears: boolean;
}
/** The definition of the program itself that holds another one. */
// TRLC-LINKS: REQ-SND-984
function topOf(d: Definition): Definition {
  return definitionsOf(program.value!.body).find((t) => t.from <= d.from && d.to <= t.to)!;
}
/** A number that no range is known for goes from a tenth of it to ten times as much, as it was when shown. */
// TRLC-LINKS: REQ-SND-955
function NumberRow({ n, nth, part, hears }: { n: Extract<Turned, { t: "number" }>; nth: string } & Of) {
  const v = Number((Number.parseFloat(n.x.text) / (n.take?.per ?? 1)).toPrecision(3));
  const { current: about } = useRef(rangeOf(v));
  const range: Partial<Take> & Range = n.take ?? about;
  const name = (n.take?.name ?? "Value") + nth;
  const target = isMover(part) ? null : ofNumber(n);
  const knob = () => {
    const label = freeLabel(n.take?.knob ?? "Value");
    const { x, outer } = n;
    write(
      `Make a knob of ${name}`,
      makeKnob(program.value!.text, { x, label, take: range, outer, all: definitions.value }),
    );
    announce(`“${name}” is now the knob “${label}”. “Add to unit” brings it to the unit.`, outer.name);
  };
  const wordAt = (x: number) => n.take?.steps?.[Math.round(x - range.lo)];
  const set = (x: number) => {
    write(`Set ${name}`, setNumber(n.x, x, range), { key: `number ${n.x.from}` });
    announce(isNow(x, { name, unit: n.take?.unit, about: n.take?.about, range, word: wordAt(x) }), null);
  };
  return (
    <Row
      name={name}
      unit={n.take?.unit}
      v={v}
      range={range}
      ends={n.take?.low ? n.take : undefined}
      about={n.take?.about}
      word={wordAt(v)}
      onSet={set}
      onKnob={knob}
      movers={target && <CanMove target={target} part={part} hears={hears} />}
    />
  );
}
/** Two numbers with one name are told apart by their order in the part. */
// TRLC-LINKS: REQ-SND-955
function nthOf(n: Turned, all: Turned[]): string {
  const alike = all.filter((o) => o.t === "number" && o.take?.name === n.take?.name);
  const i = alike.indexOf(n);
  return alike.length > 1 ? ` (${i + 1} of ${alike.length})` : "";
}
/** What can be turned in a part. */
// TRLC-LINKS: REQ-SND-955
export function Numbers({ x, outer, hears }: { x: Tree; outer: Definition; hears: boolean }) {
  const all = offeredIn(x, { text: program.value!.text, all: definitions.value, outer });
  const params = info.value?.params ?? [];
  if (!all.length) return null;
  return (
    <section class="turns" aria-label="Turn it">
      {all.map((n, i) => {
        if (n.t === "number") return <NumberRow key={i} n={n} nth={nthOf(n, all)} part={outer} hears={hears} />;
        const at = params.findIndex((p) => p.label === n.label);
        return at < 0 ? null : <KnobRow key={i} p={params[at]} i={at} n={n} part={outer} hears={hears} />;
      })}
    </section>
  );
}
