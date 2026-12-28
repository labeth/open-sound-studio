// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What is chosen in the picture, in plain words: what it does, what it makes of the sound, and its numbers.
import type { ComponentChildren, ComponentProps } from "preact";
import { useEffect, useMemo, useRef } from "preact/hooks";
import { CLASS_COLOR } from "../../lib/faustui.ts";
import { fail } from "../../state/app.ts";
import { broken, info } from "../../state/doc.ts";
import { saidOf, titleOf } from "../comment.ts";
import { shelfCost } from "../costs.ts";
import { step } from "../course.ts";
import { type Box, drawn, LOOKS, type Wire } from "../figure.ts";
import { sidesOf } from "../here.ts";
import { keepPartOf } from "../keep.ts";
import { canKeep } from "../keeping.ts";
import { GIFTS, KEY_WORDS } from "../keys.ts";
import type { Measured } from "../measure.ts";
import { mostApart, takesTime } from "../moment.ts";
import { moversOf } from "../movers.ts";
import { bendsIn, carriedText, difference, firstSentence, loudnessOf, wordsOf } from "../says.ts";
import { type Scene, treeOf } from "../scene.ts";
import { hand } from "../shelfstate.ts";
import {
  type Chosen,
  chosen,
  definitions,
  isWhole,
  narrow,
  open,
  program,
  shown,
  shows,
  trail,
  write,
} from "../state.ts";
import { movedName, stilled } from "../stilled.ts";
import { announce, taken } from "../taken.ts";
import type { Definition } from "../tree.ts";
import { borrowing, boxAt, trying } from "../trial.ts";
import { arity, carried, scene, whole, wireId } from "../wires.ts";
import { LOOP_WORDS } from "../words.ts";
import { Handles } from "./handles.tsx";
import { Mender } from "./mender.tsx";
import { behindWhat, isAway } from "./picture.tsx";
import { BigPicture } from "./plot.tsx";
import { useShown } from "./shown.ts";
import { isHeard } from "./tryout.tsx";
import { Numbers } from "./turn.tsx";
import { Wishes } from "./wishes.tsx";

const NEUTRAL = "#a9b4b2";
// TRLC-LINKS: REQ-SND-967
function One({ name, ...p }: ComponentProps<typeof BigPicture> & { name: string }) {
  return (
    <figure>
      <BigPicture {...p} />
      <figcaption>
        {name}{" "}
        <span class="hint">
          {carriedText(p.m).text}, {carriedText(p.m).exact}
        </span>
      </figcaption>
    </figure>
  );
}
interface Compared {
  a?: Measured;
  b?: Measured;
  bends: boolean;
}
/** Where two seconds begin in which it is seen what a part does; undefined when a single wave shows more. */
// TRLC-LINKS: REQ-SND-967
function secondsOf({ a, b, bends }: Compared): number | undefined {
  if (!a || !b || bends) return undefined;
  return takesTime(a, b) ? mostApart(a, b) : undefined;
}
const NEAR = "A tenth of a second, so near that each swing of the wave can be seen.";
const FAR = "Two seconds. The higher it stands, the louder it is at that moment.";
const isSound = (m?: Measured) => !!m && !carriedText(m).still;
/** The two wires of a part, on the same scale, and what is different. */
// TRLC-LINKS: REQ-SND-967
function BeforeAndBehind({ off, ...c }: Compared & { off: boolean }) {
  const { a, b, bends } = c;
  const color = CLASS_COLOR[info.value?.cls ?? "utility"];
  const says = useMemo(() => difference(a, b, bends), [a, b, bends]);
  const from = useMemo(() => secondsOf(c), [a, b, bends]);
  if (!isSound(b)) return null;
  return (
    <section class="compare">
      <h4>{off ? "What it does when it is in" : "What it does here"}</h4>
      {says && <p>{says}</p>}
      <div class="two">
        {isSound(a) && <One m={a!} beside={b} color={NEUTRAL} name="Goes in" from={from} />}
        <One m={b!} beside={a} color={color} name="Comes out" from={from} />
      </div>
      <p class="hint">{from === undefined ? NEAR : FAR}</p>
    </section>
  );
}
/** One thing to read, beside what can be done about it. */
// TRLC-LINKS: REQ-SND-968
function Sheet({
  title,
  action,
  children,
  where,
}: Record<"title" | "where", string> & Record<"action" | "children", ComponentChildren>) {
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    top.current?.scrollTo(0, 0);
    // (where one column holds it all; but whoever looks for a part on the shelf stays there)
    if (chosen.peek() && !borrowing.peek()) top.current?.scrollIntoView();
  }, [title]);
  return (
    <div class="explain">
      <section ref={top} aria-label="Explanation">
        <header>
          <h3 class="name">{title}</h3>
          {action}
        </header>
        {children}
      </section>
      <Wishes where={where} />
    </div>
  );
}
const STILL = { louder: "because it stands still now", quieter: "because it stands still now" };
/** What moves a number of the part, with how far and how fast. */
// TRLC-LINKS: REQ-SND-984
function Moved({ d, part }: { d: Definition; part: Definition }) {
  const { text } = program.value!;
  const name = movedName(text, d);
  const title = titleOf(d.name, { text, definitions: definitions.value });
  const still = stilled(d, program.value!);
  // (whoever has just let it move sees how to stop it)
  const sight = useShown<HTMLElement>(taken.value?.step === title);
  const stop = () => {
    const than = { m: whole.value, why: STILL };
    write(`Stop moving ${name}`, still!.changes);
    announce(still!.says, part.name, than);
  };
  return (
    <section class="moved" aria-label="What moves it">
      <header ref={sight}>
        <h4>{title}</h4>
        {still && (
          <button class="btn" aria-label={`Stop moving this: ${name}`} onClick={stop}>
            Stop moving this
          </button>
        )}
      </header>
      <p>{firstSentence(saidOf(text, d))}</p>
      <Numbers x={d.body} outer={d} hears={false} />
    </section>
  );
}
/** The definition that a part stands for, or else the one that it stands in. */
// TRLC-LINKS: REQ-SND-955
function insideOf(b: Box, all: Definition[]): Definition {
  return (b.kind === "name" && all.find((d) => d.name === b.code)) || shown.value!;
}
/** Whether there is more to see inside than the one part. */
// TRLC-LINKS: REQ-SND-966
function hasInside(b: Box, d: Definition): boolean {
  if (b.kind === "group") return true;
  if (!b.opens || b.opens === shown.value?.name) return false;
  const scope = { text: program.value!.text, definitions: definitions.value, arity, look: LOOKS.lying };
  return drawn(d, scope).boxes.length > 1;
}
const measured = (w: Pick<Wire, "source" | "signal"> | undefined) => w && carried.value.get(wireId(w.source, w.signal));
// TRLC-LINKS: REQ-SND-966
function Enter({ b, d }: { b: Box; d: Definition }) {
  const next = !!step.value?.inside && step.value.part === b.code;
  const shown = useShown<HTMLButtonElement>(next);
  if (!hasInside(b, d)) return null;
  return (
    <button ref={shown} class="btn" data-next={next || undefined} onClick={() => open(b.opens!)}>
      Look inside
    </button>
  );
}
// TRLC-LINKS: REQ-SND-968
function Said({ b, said }: { b: Box; said: ReturnType<typeof wordsOf> }) {
  const hint = (name: string, text: string) => (
    <p>
      <span class="hint">{name}: </span>
      {text}
    </p>
  );
  return (
    <>
      <p class="says">
        {said.by === "author" && b.kind !== "name" && <span class="hint">Its author writes: </span>}
        {said.says}
      </p>
      {said.by === "us" && hint("What to expect", said.hear)}
      {said.use && hint("To try", said.use)}
    </>
  );
}
/** A part that takes a sound in can go to the player's own shelf. */
// TRLC-LINKS: REQ-SND-990
function Keep({ b, d }: { b: Box; d: Definition }) {
  if (!canKeep(d) || !arity(b)?.inputs) return null;
  return (
    <div class="row">
      <button class="btn" disabled={broken.value} onClick={() => keepPartOf(d).catch(fail)}>
        Keep it for other sounds
      </button>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-955, REQ-SND-966, REQ-SND-968
function OfPart({ s, b }: { s: Scene; b: Box }) {
  const [p, all] = [program.value!, definitions.value];
  const said = wordsOf(b, p, all);
  const inside = insideOf(b, all);
  const x = b.kind === "name" ? inside.body : treeOf(b, all);
  return (
    <Sheet title={b.title} action={<Enter b={b} d={inside} />} where={`after “${b.title}”`}>
      {narrow.value && <Handles b={b} />}
      <Said b={b} said={said} />
      {x && moversOf(x, all).map((d) => <Moved key={d.name} d={d} part={inside} />)}
      {x && (
        <Numbers x={x} outer={inside} hears={arity(b)?.inputs === 1} key={`${trail.value} ${s.f.boxes.indexOf(b)}`} />
      )}
      <BeforeAndBehind {...sidesOf(s.f, b)} bends={bendsIn(b, p, all)} off={isAway(b)} />
      {b.kind === "name" && <Keep b={b} d={inside} />}
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-967
function OfWire({ s, w }: { s: Scene; w: Wire }) {
  const what = behindWhat(s, w);
  const [m, all] = [measured(w), whole.value];
  return (
    <Sheet
      title={`The sound ${what === "what comes in" ? "that comes in" : what}`}
      action={null}
      where={what === "what comes in" ? "right at the start" : what}
    >
      <p class="says">
        {m ? `The loudness here: ${loudnessOf(m)}.` : "Nothing is measured here yet."} You hear it as loud as the
        finished sound, so that you can compare the two.
      </p>
      {m && all && (
        <section class="compare">
          <div class="two">
            <One m={m} color={NEUTRAL} name="Here" from={0} />
            <One m={all} color={CLASS_COLOR[info.value?.cls ?? "utility"]} name="At the end" from={0} />
          </div>
        </section>
      )}
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-951
function OfKeys() {
  const gives = GIFTS.filter((g) => definitions.value.some((d) => d.name === g));
  return (
    <Sheet title="The key you press" action={null} where="at the end">
      <p class="says">
        A key makes no sound. It only tells the parts what to do. You do not have to work out the pitch: the key brings
        it along, already as the right number.
      </p>
      <dl class="gives">
        {gives.map((g) => (
          <div key={g}>
            <dt>
              {KEY_WORDS[g].name} <code>{g}</code>
            </dt>
            <dd>{KEY_WORDS[g].says}</dd>
          </div>
        ))}
      </dl>
      <p>Open the keyboard in the bar below to play it yourself. Until then a few notes are played for you.</p>
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-951
function OfInput() {
  return (
    <Sheet title={isWhole.value ? "Your guitar" : "What comes in"} action={null} where="right at the start">
      <p class="says">
        {isWhole.value
          ? "The sound of your guitar comes in here and goes through the parts, one after the other."
          : "What the part before gives out comes in here."}
      </p>
      <p>
        A computer has no guitar, so a short piece is played for you. Under “Source” in the bar below you can choose
        another one, or play through the input of your computer.
      </p>
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-968
function OfWhole({ s }: { s: Scene }) {
  const loops = s.f.wires.some((w) => w.late);
  return (
    <Sheet title={isWhole.value ? "The whole sound" : "This part, from inside"} action={null} where="at the end">
      <p>
        Press a part to read what it does and to turn its numbers. Press a small wave between two parts to hear the
        sound at that place.
      </p>
      {loops && (
        <p>
          <span class="hint">{LOOP_WORDS.name}: </span>
          {LOOP_WORDS.says} {LOOP_WORDS.hear}
        </p>
      )}
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-968
export function Explain() {
  return (
    <>
      {(narrow.value || shows.value === "picture") && <Mender alone />}
      <OfChosen />
    </>
  );
}
/** What is told of the chosen thing; nothing when the picture has it no more. */
// TRLC-LINKS: REQ-SND-968
function about(c: Chosen, s: Scene): ComponentChildren {
  if (c.t === "part") {
    const b = boxAt(s, c.at);
    return b && <OfPart s={s} b={b} />;
  }
  if (c.t === "wire") {
    const w = [...s.f.wires, ...s.outs].find((x) => wireId(x.source, x.signal) === c.id);
    return w && <OfWire s={s} w={w} />;
  }
  return c.t === "keys" ? <OfKeys /> : <OfInput />;
}
/** The sound now, and with the part that is tried. */
// TRLC-LINKS: REQ-SND-982
function BothWaves({ m }: { m: Measured | undefined }) {
  const now = whole.value;
  if (!m || !now) return null;
  const color = CLASS_COLOR[info.value?.cls ?? "utility"];
  return (
    <>
      <p>{difference(now, m, true)}</p>
      <div class="two">
        <One m={now} color={NEUTRAL} name="Now" from={0} />
        <One m={m} color={color} name="With it" from={0} />
      </div>
    </>
  );
}
/** The part of the shelf that is tried, and what it does to the sound. */
// TRLC-LINKS: REQ-SND-982
function InHand() {
  const h = hand.value;
  const where = chosen.value ? "where you point" : "at the end";
  if (!h)
    return (
      <Sheet title="Parts of other sounds" action={null} where={where}>
        <p>
          Choose a kind of part, and press “Hear it”. Then you see here what it does to your sound. Nothing is changed
          before you press “Take it”.
        </p>
      </Sheet>
    );
  const { o, box, m } = h;
  // (another group can be open on the shelf while this one still sounds)
  const verb = isHeard(o.k.id) || trying.value === o.k.id ? "You hear" : "You tried";
  return (
    <Sheet title={`${verb}: ${box.name}, ${o.k.from}`} action={null} where={where}>
      <p class="says">{firstSentence(o.k.says)}</p>
      {box.push && <p>When you have taken it, you can push it harder or more softly: that makes most of its sound.</p>}
      <p class="hint">{shelfCost(o.k.id)}</p>
      <section class="compare" aria-busy={!m}>
        <h4>What it does to your sound</h4>
        <BothWaves m={m} />
      </section>
    </Sheet>
  );
}
// TRLC-LINKS: REQ-SND-968
function OfChosen() {
  const [s, c] = [scene.value, chosen.value];
  if (!s) return null;
  // (a part that is pressed while the shelf is open is told of, until another one is tried)
  if (borrowing.value && (hand.value || !c)) return <InHand />;
  return (c && about(c, s)) || <OfWhole s={s} />;
}
