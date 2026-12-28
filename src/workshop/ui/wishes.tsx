// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// "What should change?": words of the ear, and for the one that is pressed the ways to do it.
import { useMemo, useState } from "preact/hooks";
import { fail } from "../../state/app.ts";
import { broken, info } from "../../state/doc.ts";
import { Note } from "../../ui/parts.tsx";
import { costText } from "../costs.ts";
import { step } from "../course.ts";
import { WISHES } from "../pieces.ts";
import { type Stand, standOf } from "../rows.ts";
import { openShelf, tooBigNow, uncounted } from "../shelfstate.ts";
import { chosen, shown, shows } from "../state.ts";
import { borrowing, choose, givesNumber, hear, readied, shapesNow, spotNow, take, wish } from "../trial.ts";
import { landing, type Way, type Wish, waysTo } from "../ways.ts";
import { MakeOne } from "./makeone.tsx";
import { Shelf } from "./shelf.tsx";
import { useShown } from "./shown.ts";
import { HearOrTake } from "./tryout.tsx";

// TRLC-LINKS: REQ-SND-953, REQ-SND-960
function OneWay({ w, first }: { w: Way; first: boolean }) {
  return (
    <li>
      <b>{w.name}</b>
      <p>{w.says}</p>
      <HearOrTake
        id={w.name}
        name={w.name}
        hear={() => hear(w)}
        take={() => take(w)}
        next={step.value?.way === w.name}
        first={first}
      />
      <div class="besides">
        <p class="hint">{costText(w.cost, info.value?.voices ?? 0)}</p>
        {shows.value !== "picture" && (
          <pre class="writes">
            <span class="hint">{w.turns ? "The knob it turns" : "The code it writes"}</span>
            <code>{w.shows}</code>
          </pre>
        )}
      </div>
    </li>
  );
}
// TRLC-LINKS: REQ-SND-953
function Ways() {
  const now = wish.value!;
  const spot = spotNow();
  const ways = useMemo(() => (spot ? waysTo(now, spot) : []), [now, spot?.program, spot?.behind, spot?.knobs]);
  return (
    <ul class="ways" aria-label={now.word}>
      {ways.map((w, i) => (
        <OneWay key={w.name} w={w} first={i === 0} />
      ))}
      {!ways.length && (
        <li class="hint">There is no simple way to do that at this place. Try it at the end of the whole sound.</li>
      )}
    </ul>
  );
}
/** Where the parts of the pressed word go, when that is not where the player points. */
// TRLC-LINKS: REQ-SND-953
function ownPlace(): string | null {
  const [now, spot] = [wish.value, spotNow()];
  if (!now || !spot) return null;
  const at = landing(now, spot);
  if (at === "keys") return "This goes after all keys together, at the end of the whole sound.";
  if (!at) return "No new part: this turns a number that the sound has already.";
  return at === spot ? null : "This goes beside the first tone, so it passes through all the parts after it.";
}
// TRLC-LINKS: REQ-SND-953
function whereTo(where: string, number: boolean): string {
  if (broken.value) return "First mend the mistake in the code.";
  if (number) return "A number comes out here and no sound. Choose a wire with a wave on it.";
  return ownPlace() ?? `Changes go ${where}: see the mark in the picture.`;
}
// TRLC-LINKS: REQ-SND-953
function Word({ w, closed }: { w: Wish; closed: boolean }) {
  const on = wish.value === w;
  const next = step.value?.word === w.word && !on;
  const shown = useShown<HTMLButtonElement>(next);
  return (
    <button
      ref={shown}
      class="btn"
      aria-pressed={on}
      data-next={next || undefined}
      disabled={closed}
      onClick={() => choose(on ? null : w)}
    >
      {w.word}
    </button>
  );
}
/** The words that suit the sound; none can be pressed where there is no sound to change. */
// TRLC-LINKS: REQ-SND-953
function Words({ kind, closed }: { kind: Wish["for"]; closed: boolean }) {
  return (
    <div class="words">
      {WISHES.filter((w) => !w.for || w.for === kind).map((w) => (
        <Word key={w.word} w={w} closed={closed} />
      ))}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-987
function OneOfThese({ open }: { open: () => void }) {
  return (
    <li>
      <b>Make this one part</b>
      <p>Puts this part and its neighbours into one box with a name of your own. You can keep it for other sounds.</p>
      <div class="row">
        <button class="btn" onClick={open}>
          Choose the parts
        </button>
      </div>
    </li>
  );
}
// TRLC-LINKS: REQ-SND-985
function OneShape({ w }: { w: Way }) {
  return (
    <li>
      <b>{w.name}</b>
      <p>{w.says}</p>
      <HearOrTake
        id={w.id!}
        name={w.name}
        hear={() => void readied(w).then(hear, fail)}
        take={() => void readied(w).then(take, fail)}
      />
    </li>
  );
}
/** The row that the chosen part stands in, and where in it. */
// TRLC-LINKS: REQ-SND-987
function standNow(): Stand | null {
  const [c, d] = [chosen.value, shown.value];
  return c?.t === "part" && d ? standOf(c.at, d) : null;
}
/** Two ways side by side, a way back, and one box, around the part that is chosen. */
// TRLC-LINKS: REQ-SND-985, REQ-SND-987
function Shapes() {
  const [making, setMaking] = useState(false);
  const [ways, stand] = [shapesNow(), standNow()];
  if (making && stand) return <MakeOne stand={stand} outer={shown.value!} close={() => setMaking(false)} />;
  if (!ways.length && !stand) return null;
  return (
    <details
      class="morebuild"
      onToggle={(e) =>
        e.currentTarget.open && e.currentTarget.querySelector("li")?.scrollIntoView({ block: "nearest" })
      }
    >
      <summary>
        More ways to build <span class="hint">two ways at once, an echo around this part, your own part</span>
      </summary>
      <ul class="ways">
        {ways.map((w) => (
          <OneShape key={w.id} w={w} />
        ))}
        {stand && <OneOfThese open={() => setMaking(true)} />}
      </ul>
    </details>
  );
}
// TRLC-LINKS: REQ-SND-981
function ToShelf({ open, closed }: { open: boolean; closed: boolean }) {
  return (
    <button
      class={open ? "btn quiet" : wish.value ? "btn" : "btn main"}
      aria-expanded={open ? undefined : false}
      disabled={closed}
      onClick={() => (open ? choose(null) : openShelf())}
    >
      {open ? "Close the shelf" : "Borrow a part from another sound"}
    </button>
  );
}
/** What stands below the button of the shelf: the shelf, or other ways to build. */
// TRLC-LINKS: REQ-SND-981, REQ-SND-985
function Below({ open, closed }: { open: boolean; closed: boolean }) {
  if (open) return <Shelf />;
  return closed || wish.value ? null : <Shapes />;
}
const HAS = { work: "one of the unit's two processors", memory: "the unit's memory" };
const UNCOUNTED =
  "A borrowed part in this sound is not measured yet, so nobody knows whether it is too big for the unit. “Check the size” tells it.";
/** The whole sound is too much for the unit, or nobody knows. */
// TRLC-LINKS: REQ-SND-989
function TooBig() {
  const big = tooBigNow.value;
  if (!big) return uncounted.value ? <p class="hint">{UNCOUNTED}</p> : null;
  const { of, percent, most, sure } = big;
  return (
    <div role="status">
      <Note tone="warn" title={sure ? "Too big for the unit" : "Probably too big for the unit"}>
        {`A sound can use ${HAS[of]}. This one needs about ${percent}% of that. “${most.title}” takes the most: about ${most.percent}%.`}
      </Note>
    </div>
  );
}
/** Nothing can be put on a wire that carries a number, nor into a text that has a mistake. */
// TRLC-LINKS: REQ-SND-953
export function Wishes({ where }: { where: string }) {
  const spot = spotNow();
  const number = !!spot && givesNumber(spot);
  const closed = [!spot, number, broken.value].some(Boolean);
  const open = !closed && borrowing.value;
  // (the button stays the same one, so that it keeps the focus)
  return (
    <section class="wishes" aria-label="What should change?">
      <TooBig />
      <h3 class="name">What should change?</h3>
      <p class="hint">{whereTo(where, number)}</p>
      {!open && <Words kind={spot?.instrument ? "instrument" : "effect"} closed={closed} />}
      {wish.value && <Ways />}
      <ToShelf open={open} closed={closed} />
      <Below open={open} closed={closed} />
    </section>
  );
}
