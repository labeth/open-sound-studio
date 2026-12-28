// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The sound as a picture: its parts, which explain themselves and open, and its wires, which can be listened to.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { SOURCES } from "../../audio/phrases.ts";
import { CLASS_COLOR } from "../../lib/faustui.ts";
import { definitions as inText } from "../../lib/faustwords.ts";
import { fail } from "../../state/app.ts";
import { broken, diagnostics, info } from "../../state/doc.ts";
import { source } from "../../state/source.ts";
import { redo, undo } from "../../state/undo.ts";
import { cursor, markText } from "../../ui/editor.tsx";
import { Icon } from "../../ui/icons.tsx";
import { Empty } from "../../ui/parts.tsx";
import { type Cable, cablesIn, middleOf } from "../cables.ts";
import { titleOf } from "../comment.ts";
import { step } from "../course.ts";
import { hearAll, hearing, hearWire } from "../ear.ts";
import { calming, endless, letItFade } from "../endless.ts";
import type { Calming } from "../fading.ts";
import { type Box, givesAt, LOOKS, type Rect, turned, type Wire } from "../figure.ts";
import { heldOf, isOff } from "../handle.ts";
import { saysHere } from "../here.ts";
import { KEY_WORDS } from "../keys.ts";
import { type Measured, SOUND } from "../measure.ts";
import { carriedText, firstSentence, givesKnobs } from "../says.ts";
import { arrives, type EndCard, type Gift, type Scene } from "../scene.ts";
import {
  backTo,
  type Chosen,
  chosen,
  definitions,
  isWhole,
  look,
  narrow,
  open,
  program,
  room,
  spread,
  text,
  trail,
} from "../state.ts";
import { bringBack, clips, fresh, taken, takenBack, tipped, turnDown } from "../taken.ts";
import { samePlace } from "../tree.ts";
import { borrowing, givesNumber, goesTo, wish } from "../trial.ts";
import { awaited, carried, scene, wireId } from "../wires.ts";
import { Handles } from "./handles.tsx";
import { Lesson } from "./lesson.tsx";
import { SmallPicture } from "./plot.tsx";
import { onSize, useShown } from "./shown.ts";

/** A place in the picture, lying or standing. */
// TRLC-LINKS: REQ-SND-966
function place({ x, y, w, h }: Rect) {
  const [left, top, width, height] = narrow.value ? [y, x, h, w] : [x, y, w, h];
  return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
}
// TRLC-LINKS: REQ-SND-966
function point({ x, y }: { x: number; y: number }) {
  return narrow.value ? { left: `${y}px`, top: `${x}px` } : { left: `${x}px`, top: `${y}px` };
}
const path = (d: string) => (narrow.value ? turned(d) : d);

/** The name of a definition or a group, as the picture has it. */
// TRLC-LINKS: REQ-SND-966
function called(name: string): string {
  return titleOf(name, { text: program.value!.text, definitions: definitions.value });
}

// --- wires ---
/** The part that a wire comes out of, by name. */
// TRLC-LINKS: REQ-SND-967
export function behindWhat(s: Scene, w: Pick<Wire, "source">): string {
  const b = s.f.boxes.find((x) => samePlace(givesAt(x), w.source));
  if (b) return `after “${b.title}”`;
  return w.source ? "what comes out" : "what comes in";
}
const NEAR = 60;
const UNDER = 48; // from a wire to what is written under its wave
/** Whether another wire is so near that there is no room for a word. */
// TRLC-LINKS: REQ-SND-967
function isTight(s: Scene, w: Wire): boolean {
  if (narrow.value) return false;
  return drawnNow(s).wires.some((o) => o.x === w.x && o.y !== w.y && Math.abs(o.y - w.y) < NEAR);
}
/** Whether a wire of an instrument comes from knobs. All keys together add up what they say, so no number is right. */
// TRLC-LINKS: REQ-SND-967
function fromKnobs(s: Scene, w: Wire): boolean {
  const b = info.value?.voices && s.f.boxes.find((x) => samePlace(givesAt(x), w.source));
  return !!b && givesKnobs(b, definitions.value);
}
/** What a wire carries: a number, or a sound to listen to. */
// TRLC-LINKS: REQ-SND-967
function Tap({ s, w }: { s: Scene; w: Wire }) {
  const m = carried.value.get(wireId(w.source, w.signal));
  if (!m || fromKnobs(s, w)) return null;
  const { text, still } = carriedText(m);
  if (!still) return <Listen s={s} w={w} m={m} />;
  const why = "A number, which tells the next part what to do. There is nothing to hear.";
  return (
    <span class="tapnumber" style={point(w)} title={why}>
      {text}
    </span>
  );
}
/** The live signal on a wire, which is also the button to listen to it. */
// TRLC-LINKS: REQ-SND-967
function Listen({ s, w, m }: { s: Scene; w: Wire; m: Measured }) {
  const id = wireId(w.source, w.signal);
  const { text, exact } = carriedText(m);
  const what = behindWhat(s, w);
  const first = what === "what comes in";
  const on = hearing.value?.id === id;
  const next = what === `after “${step.value?.behind}”`;
  const shown = useShown<HTMLButtonElement>(next);
  const press = () => {
    look({ t: "wire", id });
    if (on) hearAll();
    else hearWire(id, first ? "only what comes in" : `only the sound ${what}`);
  };
  return (
    <button
      ref={shown}
      class="wiretap"
      data-next={next || undefined}
      data-tight={isTight(s, w) || undefined}
      style={point(w)}
      aria-pressed={on}
      aria-label={`Listen ${first ? "to what comes in" : what}, ${text}`}
      title={`${on ? "You hear this. Press again for the whole sound" : "Listen here"} (${exact})`}
      onClick={press}
    >
      <SmallPicture m={m} color={CLASS_COLOR[info.value?.cls ?? "utility"]} />
      <span>
        <Icon name={on ? "stop" : "volume"} />
        {text}
      </span>
    </button>
  );
}
/** The signal of each wire is shown once, where it leaves its part. */
// TRLC-LINKS: REQ-SND-967
function once(wires: Wire[]): Wire[] {
  const all = wires.filter((w) => !w.late);
  return [...new Map(all.reverse().map((w) => [wireId(w.source, w.signal), w])).values()].reverse();
}

/** The wires of the picture as they are drawn now: one by one, or many as one. */
// TRLC-LINKS: REQ-SND-966
function drawnNow(s: Scene): { cables: Cable[]; wires: Wire[] } {
  const all = [...s.f.wires, ...s.outs];
  const { cables, single } = cablesIn(all);
  return { cables, wires: spread.value ? all : single };
}
/** What stands on a thick wire: the first of its sounds, and a button that shows them all. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-967
function OnCable({ s, c }: { s: Scene; c: Cable }) {
  const { x } = c.wires[0];
  const top = Math.min(...c.wires.map((w) => w.y));
  const y = spread.value ? top - UNDER : middleOf(c).y;
  const n = c.wires.length;
  if (fromKnobs(s, c.wires[0]))
    return (
      <span class="tapnumber" style={point({ x, y })} title="What the knobs say. There is nothing to hear.">
        {n} knobs
      </span>
    );
  return (
    <>
      {!spread.value && <Tap s={s} w={{ ...c.wires[0], y }} />}
      <button
        class="cable"
        style={point({ x, y: spread.value ? y : y + UNDER })}
        onClick={() => (spread.value = !spread.value)}
      >
        {spread.value ? "As one wire" : `Show all ${n}`}
      </button>
    </>
  );
}
/** The way back, by itself or as one thick wire. */
// TRLC-LINKS: REQ-SND-966
function backs(s: Scene): Wire[] {
  const { cables, wires } = drawnNow(s);
  const thick = spread.value ? [] : cables.map(middleOf);
  return [...wires, ...thick].filter((w) => w.late);
}

// --- parts ---
// TRLC-LINKS: REQ-SND-966
export function isChosen(c: Chosen): boolean {
  const now = chosen.value;
  if (now?.t === "part" && c.t === "part") return samePlace(now.at, c.at);
  return now?.t === c.t && now.t !== "wire";
}
/** Whether the mistake in the text is in the definition that this part stands for. */
// TRLC-LINKS: REQ-SND-956
function isIll(b: Box): boolean {
  const line = broken.value ? diagnostics.value[0]?.line : 0;
  if (!line || b.kind !== "name") return false;
  return inText(text.value!).findLast((d) => d.line <= line)?.name === b.code;
}
/** Whether the last press has made or changed it. */
// TRLC-LINKS: REQ-SND-954
function isFresh(b: Box): boolean {
  const d = fresh.value;
  if (b.kind === "group") return !!d && b.given.some((x) => program.value!.text.slice(x.from, x.to) === d.name);
  return !!d && b.kind === "name" && b.code === d.name;
}
/** Whether the sound is heard without it. */
// TRLC-LINKS: REQ-SND-957
export function isAway(b: Box): boolean {
  const held = heldOf(b);
  return !!held && isOff(held);
}
// TRLC-LINKS: REQ-SND-966, REQ-SND-968
function Part({ s, b }: { s: Scene; b: Box }) {
  const at = { from: b.from, to: b.to };
  const next = !!step.value?.part && step.value.part === b.code;
  const shown = useShown<HTMLButtonElement>(next && !isChosen({ t: "part", at }));
  const press = () => {
    look({ t: "part", at });
    markText(b.from, b.to);
  };
  const says = saysHere(s.f, b);
  return (
    <button
      ref={shown}
      class="partbox"
      style={place(b)}
      data-kind={b.kind}
      aria-pressed={isChosen({ t: "part", at })}
      onClick={press}
      data-off={isAway(b) || undefined}
      data-next={next || undefined}
      data-fresh={isFresh(b) || undefined}
      data-fault={isIll(b) || undefined}
    >
      <b>{b.title}</b>
      <span>{firstSentence(says)}</span>
    </button>
  );
}

// --- the two ends ---
// TRLC-LINKS: REQ-SND-951
function endWords(t: EndCard["t"]): { title: string; says: string } {
  if (t === "keys")
    return { title: "The key you press", says: "Gives pitch, strength, on and off. It makes no sound itself." };
  const at = called(trail.value.at(-1)!);
  if (t === "in" && !isWhole.value) return { title: "What comes in", says: `From the part before “${at}”.` };
  const now = SOURCES.find((x) => x.id === source.value)?.name;
  if (t === "in") return { title: "Your guitar", says: `Its sound comes in here. Now it is played for you: ${now}.` };
  return isWhole.value
    ? { title: "What you hear", says: "The finished sound." }
    : { title: "What goes on", says: `To the part after “${at}”.` };
}
const END_ICON = { in: "amp", keys: "keys", out: "volume" } as const;
// TRLC-LINKS: REQ-SND-951
function EndPart({ e }: { e: EndCard }) {
  const { title, says } = endWords(e.t);
  const c: Chosen | null = e.t === "out" ? null : { t: e.t };
  return (
    <button
      class="endcard"
      style={place(e)}
      aria-pressed={c ? isChosen(c) : chosen.value === null}
      onClick={() => look(c)}
    >
      <b>
        <Icon name={END_ICON[e.t]} />
        {title}
      </b>
      <span>{says}</span>
    </button>
  );
}
// TRLC-LINKS: REQ-SND-951
function GiftText({ g }: { g: Gift }) {
  return (
    <span class="gift" style={point(g)}>
      {g.takes.map((t) => KEY_WORDS[t].name).join(", ")}
    </span>
  );
}
/** The wire on which a change goes that is asked for now; on the way back only when there is no other. */
// TRLC-LINKS: REQ-SND-953
function markedIn(s: Scene): Wire | undefined {
  const spot = goesTo();
  if (!spot || broken.value || givesNumber(spot)) return undefined;
  const all = [...s.outs, ...s.f.wires].filter((x) => (spot.behind ? samePlace(spot.behind, x.source) : !x.source));
  return all.find((x) => !x.late) ?? all[0];
}
const OVER = 78; // from a wire to the room over the parts, or between two rows of them
const ASIDE = 76; // from a wire to the room beside its wave
/** Between the parts there is no room for the words: they stand over them, or on a phone beside the wire. */
// TRLC-LINKS: REQ-SND-953
function hereAt(s: Scene, w: Wire): { x: number; y: number } {
  if (narrow.value) return { x: w.x, y: w.y + (w.late ? ON_THE_LINE : ASIDE) };
  return w.late ? { x: w.x, y: w.y + ON_THE_LINE } : beside(s, { ...w, y: w.y - OVER });
}
/** Where a change goes that is asked for now: some have a place of their own. */
// TRLC-LINKS: REQ-SND-953
function Here({ s }: { s: Scene }) {
  const marked = markedIn(s);
  if (!marked) return null;
  return (
    <span class="here" style={point(hereAt(s, marked))}>
      changes go here
    </span>
  );
}
const BELOW = 58; // under the words on a line from the key
/** Whether a line from the key comes to a part from below. */
// TRLC-LINKS: REQ-SND-951
function isGiven(s: Scene, b: Box): boolean {
  const under = (g: { x: number; y: number }) => g.y > b.y + b.h && g.x > b.x && g.x < b.x + b.w;
  return s.gifts.some(under) || s.movers.some((m) => under(m) && m.y < b.y + b.h + BELOW);
}
/** What can be done with the chosen part, directly under it. */
// TRLC-LINKS: REQ-SND-957
function Beneath({ s }: { s: Scene }) {
  const b = held(s);
  if (!b) return null;
  return (
    <div class="beneath" style={{ left: `${b.x + b.w / 2}px`, top: `${b.y + b.h + (isGiven(s, b) ? BELOW : 8)}px` }}>
      <Handles b={b} />
    </div>
  );
}
/** The chosen part, which has its buttons under it. */
// TRLC-LINKS: REQ-SND-957
function held(s: Scene): Box | undefined {
  const c = chosen.value;
  return c?.t === "part" && !narrow.value ? s.f.boxes.find((x) => samePlace(x, c.at)) : undefined;
}
const WIDE = 208; // half of the buttons, and half of the words beside them
const HIGH = 70;
/** Words on a wire that would lie under the buttons of the chosen part stand beside them. */
// TRLC-LINKS: REQ-SND-966
function beside(s: Scene, w: Wire): Wire {
  const b = held(s);
  if (!b) return w;
  const middle = b.x + b.w / 2;
  const covered = Math.abs(w.x - middle) < WIDE && w.y > b.y + b.h && w.y < b.y + b.h + HIGH;
  return covered ? { ...w, x: middle - WIDE } : w;
}
/** A double press opens the part that its first half has chosen: the picture may have moved in between. */
// TRLC-LINKS: REQ-SND-966
function enter(s: Scene): void {
  const c = chosen.value;
  const name = c?.t === "part" && s.f.boxes.find((x) => samePlace(x, c.at))?.opens;
  if (name) open(name);
}
const EDGE = 22;
const FOOT = 54; // room for the buttons of a part
const ON_THE_LINE = 15; // no wave stands there, so the mark is near
const HALF = 46; // of the words "goes in again", which stay in the picture
const LARGEST = 1; // the same for a few parts, so that it does not jump with each new one
const SMALLEST = 0.9; // so that the words can still be read; what has no room then is scrolled to
// TRLC-LINKS: REQ-SND-966
function Lines({ s }: { s: Scene }) {
  const [w, h] = narrow.value ? [s.h, s.w] : [s.w, s.h];
  const { cables, wires } = drawnNow(s);
  return (
    <svg width={w} height={h} aria-hidden="true">
      <marker id="onward" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" orient="auto">
        <path d="M0,0 L8,4 L0,8 z" />
      </marker>
      {s.gifts.map((g) => (
        <path key={g.d} d={path(g.d)} data-gift marker-end="url(#onward)" />
      ))}
      {s.movers.map((m) => (
        <path key={m.d} d={path(m.d)} data-gift data-mover marker-end="url(#onward)" />
      ))}
      {!spread.value &&
        cables.map((c) => (
          <path key={c.key} d={path(middleOf(c).d)} data-thick data-late={middleOf(c).late || undefined} />
        ))}
      {wires.map((x) => (
        <path
          key={x.d}
          d={path(x.d)}
          data-late={x.late || undefined}
          marker-end={arrives(s, x.d) ? "url(#onward)" : undefined}
        />
      ))}
    </svg>
  );
}
// TRLC-LINKS: REQ-SND-951, REQ-SND-966, REQ-SND-967
function Picture({ s }: { s: Scene }) {
  const [w, h] = narrow.value ? [s.h, s.w] : [s.w, s.h];
  const { cables, wires } = drawnNow(s);
  const zoom = Math.max(SMALLEST, Math.min(LARGEST, room.value / (w + 2 * EDGE)));
  return (
    <div
      class="figure"
      data-close={s.look === LOOKS.close || undefined}
      onDblClick={() => enter(s)}
      data-other={hearing.value?.t === "way" || undefined}
      style={{ width: `${w}px`, height: `${h}px`, margin: `${EDGE}px auto ${FOOT}px`, minWidth: `${w}px`, zoom }}
    >
      <Lines s={s} />
      {s.ends.map((e) => (
        <EndPart key={e.t} e={e} />
      ))}
      {/* by their order and by name, not by place: the focus stays where it is when the picture is drawn again */}
      {s.f.boxes.map((b, i) => (
        <Part key={i} s={s} b={b} />
      ))}
      {s.gifts.map((g) => (
        <GiftText key={g.d} g={g} />
      ))}
      {s.movers.map((m) => (
        <span key={m.d} class="gift" data-mover style={point(m)}>
          {m.title}
        </span>
      ))}
      {once(wires).map((x) => (
        <Tap key={wireId(x.source, x.signal)} s={s} w={x} />
      ))}
      {cables
        .filter((c) => !c.wires[0].late)
        .map((c) => (
          <OnCable key={c.key} s={s} c={c} />
        ))}
      <Here s={s} />
      <Beneath s={s} />
      {backs(s)
        .filter((x) => x !== markedIn(s))
        .map((x) => (
          <span key={x.d} class="gift" style={point({ ...x, x: Math.min(beside(s, x).x, s.w - HALF) })}>
            goes in again
          </span>
        ))}
    </div>
  );
}
/** The step can be taken back, too. */
// TRLC-LINKS: REQ-SND-954
function ToUndo() {
  return (
    <button class="btn" onClick={undo}>
      Undo
    </button>
  );
}
/** What the last press has done, and whether the sound is as loud as it should be. */
// TRLC-LINKS: REQ-SND-954, REQ-SND-958, REQ-SND-962
function Said({ says }: { says?: string }) {
  const [tip, clip] = [tipped.value, clips.value];
  if (!says && !clip) return null;
  return (
    <>
      <span role="status">
        {says} {tip?.says} {clip?.says}
      </span>
      {clip && !tip && (
        <button class="btn" onClick={() => turnDown(clip)}>
          Turn it down
        </button>
      )}
      {tip && (
        <button class="btn" onClick={() => bringBack(tip)}>
          Bring the loudness back
        </button>
      )}
      {says && <ToUndo />}
    </>
  );
}
/** What goes in again stays as loud as it was. */
// TRLC-LINKS: REQ-SND-988
function Endless({ by }: { by: Calming | null }) {
  return (
    <>
      <span role="status">This sound does not die away any more: each round is as loud as the one before.</span>
      {by && (
        <button class="btn main" disabled={calming.value} onClick={() => letItFade(by).catch(fail)}>
          Let it fade
        </button>
      )}
      {taken.value && <ToUndo />}
    </>
  );
}
/** What was done or taken back last, and the ways back from it. */
// TRLC-LINKS: REQ-SND-954, REQ-SND-958
function Done() {
  const [t, back] = [taken.value, takenBack.value];
  if (endless.value) return <Endless by={endless.value.by} />;
  if (!back) return <Said says={t?.says} />;
  return (
    <>
      <span role="status">Taken back: {back}.</span>
      <button class="btn" onClick={redo}>
        Do it again
      </button>
      {t && <ToUndo />}
    </>
  );
}
/** The definitions that were opened, each a way back. */
// TRLC-LINKS: REQ-SND-966
function Path() {
  const l = trail.value;
  const back = l.length > 1 && step.value?.whole;
  return (
    <nav aria-label="Where you are">
      {l.map((name, i) => (
        <button
          key={`${i} ${name}`}
          class="btn quiet"
          aria-current={i === l.length - 1 || undefined}
          data-next={(i === 0 && back) || undefined}
          onClick={() => backTo(i)}
        >
          {i === 0 ? "Whole sound" : called(name)}
        </button>
      ))}
    </nav>
  );
}
/** Where the player is in the sound, and what is heard. */
// TRLC-LINKS: REQ-SND-966, REQ-SND-967
function Head() {
  const h = hearing.value;
  return (
    <div class="picturehead">
      <Path />
      <span class="grow" />
      {!h && <Done />}
      {awaited.value && !broken.value && <span class="hint">The waves appear in a moment…</span>}
      {h && (
        <>
          <span class="hint" role="status">
            You hear {h.says}
          </span>
          <button class="btn" onClick={hearAll}>
            Hear the whole sound
          </button>
        </>
      )}
    </div>
  );
}
/** The smallest box around the cursor of the code. */
// TRLC-LINKS: REQ-SND-966
function follow(at: number): void {
  const boxes = (scene.peek()?.f.boxes ?? []).filter((b) => b.from <= at && at <= b.to);
  const [b] = boxes.sort((x, y) => x.to - x.from - (y.to - y.from));
  if (b) chosen.value = { t: "part", at: { from: b.from, to: b.to } };
}
/** The place that is worked on comes into sight: the mark of a change, and the part that is chosen, above all. */
// TRLC-LINKS: REQ-SND-965
function useFollowed(box: RefObject<HTMLElement | null>, s: Scene | null): void {
  const c = chosen.value;
  const working = !!wish.value || borrowing.value || c?.t === "part";
  useEffect(() => {
    if (!working || !box.current) return;
    // (on a phone the name of the sound makes room for the picture)
    if (narrow.value) box.current.closest(".work")?.scrollIntoView();
    for (const what of [".here", '.partbox[aria-pressed="true"]'])
      box.current.querySelector(what)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [working, c, wish.value, s]);
}
/** Keeps the width that there is for the picture. */
// TRLC-LINKS: REQ-SND-966
function useRoom() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const o = onSize((width) => (room.value = width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  return box;
}
// TRLC-LINKS: REQ-SND-966
export function PicturePane() {
  const s = scene.value;
  const at = cursor.value;
  const box = useRoom();
  useEffect(() => follow(at), [at]);
  useFollowed(box, s);
  const ready = carried.value.has(SOUND);
  return (
    <section
      class="picturepane"
      aria-label="Picture of the sound"
      aria-busy={!ready}
      data-stale={broken.value || undefined}
    >
      <Head />
      <Lesson />
      <div class="canvas" ref={box}>
        {s ? <Picture s={s} /> : <Empty>The picture appears when the program can be read.</Empty>}
      </div>
    </section>
  );
}
