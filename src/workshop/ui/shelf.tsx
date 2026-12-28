// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The shelf: parts of the library's sounds, in boxes by what one hears, to be heard on the open sound and taken.
import { fail } from "../../state/app.ts";
import { pickFiles } from "../../state/files.ts";
import { dropPart, keepPart, openPart, savePart } from "../../state/ownparts.ts";
import { Note } from "../../ui/parts.tsx";
import type { Where } from "../borrow.ts";
import type { OwnPart } from "../ownpart.ts";
import { type OwnShown, ownNow } from "../ownshelf.ts";
import { firstSentence } from "../says.ts";
import {
  asked,
  boxesNow,
  costOf,
  folded,
  group,
  hearOffer,
  lookFor,
  lookIn,
  more,
  type Shown,
  takeOffer,
  turnTo,
  typed,
  waiting,
  YOURS,
} from "../shelfstate.ts";
import { GROUPS } from "../shelfwords.ts";
import { trying } from "../trial.ts";
import { HearOrTake, isHeard } from "./tryout.tsx";

const GOES: Record<Where, string | null> = {
  here: null,
  end: "It makes two sounds, one for each ear, so it goes to the end of the whole sound.",
  keys: "It goes after all keys together, at the end of the whole sound.",
};
/** A kind by the sound that it comes from, and by its name there when that says more. */
// TRLC-LINKS: REQ-SND-981
function calledIn(box: Shown["box"], { k }: Shown["offers"][number]): string {
  return [k.from, box.name].includes(k.title) ? k.from : `${k.from}: ${k.title}`;
}
/** From the darkest kind of a thing to the brightest. */
// TRLC-LINKS: REQ-SND-981
function Kinds({ s }: { s: Shown }) {
  const { box, offers, nth } = s;
  const { k } = offers[nth];
  const to = (n: number) => turnTo(s, n, isHeard(k.id) || trying.value === k.id);
  if (offers.length < 2) return <p class="hint">From “{k.from}”</p>;
  return (
    <div class="shades">
      <button class="btn" aria-label={`A darker one: ${box.name}`} disabled={!nth} onClick={() => to(nth - 1)}>
        A darker one
      </button>
      <select
        class="field"
        aria-label={`Which one: ${box.name}`}
        value={k.id}
        onChange={(e) => to(offers.findIndex((o) => o.k.id === e.currentTarget.value))}
      >
        <optgroup label="From dark to bright">
          {offers.map((o) => (
            <option key={o.k.id} value={o.k.id}>
              {calledIn(box, o)}
            </option>
          ))}
        </optgroup>
      </select>
      <button
        class="btn"
        aria-label={`A brighter one: ${box.name}`}
        disabled={nth === offers.length - 1}
        onClick={() => to(nth + 1)}
      >
        A brighter one
      </button>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-980, REQ-SND-981, REQ-SND-982
function OneBox({ s, first }: { s: Shown; first: boolean }) {
  const { box, offers, nth } = s;
  const o = offers[nth];
  const goes = GOES[o.goes.where];
  return (
    <li>
      <b>{box.name}</b>
      <p>{firstSentence(box.says)}</p>
      <Kinds s={s} />
      <HearOrTake
        id={o.k.id}
        name={box.name}
        hear={() => void hearOffer(o, box)}
        take={() => void takeOffer(o)}
        first={first}
      />
      <div class="besides">
        {goes && <p class="hint">{goes}</p>}
        <p class="hint">{costOf(o)}</p>
      </div>
    </li>
  );
}
// TRLC-LINKS: REQ-SND-981
function Found() {
  if (waiting.value) return <p class="hint">Getting the shelf…</p>;
  if (!asked.value) return null;
  if (!boxesNow.value.length)
    return ownNow.value.length ? null : <p class="hint">No part is called that and fits here.</p>;
  return (
    <>
      <ul class="ways shelf" aria-label="On the shelf">
        {boxesNow.value.map((s, i) => (
          <OneBox key={`${s.box.group} ${s.box.name}`} s={s} first={!i && !typed.value} />
        ))}
      </ul>
      {folded.value > 0 && (
        <button class="btn quiet" onClick={() => (more.value = true)}>
          Show all
        </button>
      )}
    </>
  );
}
// TRLC-LINKS: REQ-SND-991
async function openFile(): Promise<void> {
  const [f] = await pickFiles(".json,application/json");
  if (!f) return;
  const r = await openPart(f);
  if (!r.ok) return fail(new Error(r.why), `${f.name} was not opened.`);
  keepPart(r.part);
}
/** Who made it, as the file says; nobody can tell whether that is true. */
// TRLC-LINKS: REQ-SND-991
function Stranger({ p }: { p: OwnPart }) {
  return (
    <Note tone="warn" title="Somebody else made this part">
      {`${p.author || "Nobody"}, says the file, and nobody can tell whether that is true. It can be very loud: begin quietly.`}
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-990, REQ-SND-991, REQ-SND-992
function OwnBox({ s: { p, box, o, why }, first }: { s: OwnShown; first: boolean }) {
  return (
    <li>
      <b>{p.title}</b>
      <p>{firstSentence(p.says)}</p>
      {p.stranger && <Stranger p={p} />}
      <p class="hint">{o ? (GOES[o.goes.where] ?? costOf(o)) : why}</p>
      {o && (
        <HearOrTake
          id={p.id}
          name={p.title}
          hear={() => void hearOffer(o, box)}
          take={() => void takeOffer(o)}
          first={first}
        />
      )}
      <div class="row">
        <button class="btn quiet" aria-label={`Save as a file: ${p.title}`} onClick={() => savePart(p).catch(fail)}>
          Save as a file
        </button>
        <button class="btn quiet" aria-label={`Throw away: ${p.title}`} onClick={() => dropPart(p.id)}>
          Throw away
        </button>
      </div>
    </li>
  );
}
/** What the player has kept, and what came as a file. */
// TRLC-LINKS: REQ-SND-990, REQ-SND-991
function Yours() {
  const all = ownNow.value;
  const here = group.value === YOURS;
  return (
    <>
      {all.length > 0 && (
        <ul class="ways kept" aria-label="Your own parts">
          {all.map((s, i) => (
            <OwnBox key={s.p.id} s={s} first={!i && !typed.value} />
          ))}
        </ul>
      )}
      {here && !all.length && (
        <p class="hint">
          Nothing here yet. Press a part in the picture, and then “Keep it for other sounds”. They stay in this browser.
        </p>
      )}
      {here && (
        <div class="row">
          <button class="btn" onClick={() => openFile().catch(fail)}>
            Open a part from a file
          </button>
        </div>
      )}
    </>
  );
}
// TRLC-LINKS: REQ-SND-981
export function Shelf() {
  return (
    <>
      <div class="words" role="group" aria-label="What it does">
        {([...GROUPS, YOURS] as const).map((g) => (
          <button
            key={g}
            class="btn"
            aria-pressed={group.value === g}
            onClick={() => lookIn(group.value === g ? null : g)}
          >
            {g}
          </button>
        ))}
      </div>
      <input
        class="field"
        type="search"
        aria-label="Look for a part"
        placeholder="Or type what you hear: valve, wobble, dark"
        value={typed.value}
        onInput={(e) => {
          lookFor(e.currentTarget.value);
          // (what is found stands below it)
          e.currentTarget.scrollIntoView({ block: "start" });
        }}
      />
      <Yours />
      {group.value !== YOURS && <Found />}
    </>
  );
}
