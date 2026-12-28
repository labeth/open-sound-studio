// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The list of sounds, with its keys and its empty states.
import { Fragment } from "preact";
import { useRef } from "preact/hooks";
import type { SoundClass } from "../../lib/ohx.ts";
import { dialog } from "../../state/app.ts";
import {
  clearFilters,
  cls,
  favourites,
  filtered,
  kinds,
  order,
  query,
  type Shelf,
  shelf,
  shown,
  tag,
  toggleFavourite,
} from "../../state/browse.ts";
import { jobs } from "../../state/jobs.ts";
import { type Sound, selectedId } from "../../state/library.ts";
import { heard } from "../../state/listen.ts";
import { thereOf } from "../../state/placed.ts";
import { needOf } from "../../state/presets.ts";
import { choose, hearOrStop, openSound } from "../../state/selection.ts";
import { online } from "../../state/unit.ts";
import { CLASS_NAME, ClassMark, Icon } from "../../ui/icons.tsx";
import { Marks } from "../../ui/marks.tsx";
import { Empty } from "../../ui/parts.tsx";
import { only, PlayRow } from "../../ui/playrow.tsx";
import { Print } from "../../ui/print.tsx";
import { SizeTag } from "../../ui/size.tsx";
import { WhenLoaded } from "../../ui/whenloaded.tsx";

// TRLC-LINKS: REQ-SND-718, REQ-SND-755
export function List() {
  return <WhenLoaded>{() => (shown.value.length ? <Table list={shown.value} /> : <NoSounds />)}</WhenLoaded>;
}
/** The rows under the names of the columns; for a screen reader each cell says itself what it is. */
// TRLC-LINKS: REQ-SND-687, REQ-SND-718
function Table({ list }: { list: Sound[] }) {
  return (
    <div class="listed">
      <div class="listhead legend" aria-hidden="true">
        <span />
        <span>Sound</span>
        <span>Picture</span>
        <span class="rowtags">Tags</span>
        <span class="rowsize" title="The unit has two processors, called DSPs. This is how much of one the sound needs">
          DSP use
        </span>
        <span class="state">Unit</span>
        <span />
      </div>
      <Rows list={list} />
    </div>
  );
}
const MOVES: Record<string, (i: number, n: number) => number> = {
  ArrowDown: (i, n) => Math.min(n - 1, i + 1),
  ArrowUp: (i) => Math.max(0, i - 1),
  Home: () => 0,
  End: (_, n) => n - 1,
};
/** Keys for the chosen row, as its buttons are not in the tab order. */
const DO: Record<string, (s: Sound) => void> = {
  Enter: hearOrStop,
  f: (s) => toggleFavourite(s),
};
// TRLC-LINKS: REQ-SND-718, REQ-SND-753
function Rows({ list }: { list: Sound[] }) {
  const box = useRef<HTMLDivElement>(null);
  const at = list.findIndex((s) => s.id === selectedId.value);
  const grouped = order.value === "class" && !cls.value;
  const key = (e: KeyboardEvent) => {
    if (e.target !== box.current) return; // a button in the row has the focus
    if (at >= 0 && DO[e.key]) return DO[e.key](list[at]);
    const move = MOVES[e.key];
    if (!move) return;
    e.preventDefault();
    choose(list[move(at, list.length)]);
    requestAnimationFrame(() =>
      box.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }),
    );
  };
  return (
    <div
      class="rows"
      ref={box}
      role="grid"
      data-start
      tabIndex={0}
      aria-label={`${list.length} sounds`}
      aria-activedescendant={at >= 0 ? `s-${selectedId.value}` : undefined}
      onKeyDown={key}
    >
      {list.map((s, i) => (
        <Fragment key={s.id}>
          {grouped && list[i - 1]?.info.cls !== s.info.cls && (
            <div class="ghead" data-cls={s.info.cls} role="row">
              <span role="rowheader">
                <ClassMark cls={s.info.cls} text />
              </span>
            </div>
          )}
          <Row s={s} />
        </Fragment>
      ))}
    </div>
  );
}

// TRLC-LINKS: REQ-SND-719, REQ-SND-720
function Row({ s }: { s: Sound }) {
  const { title, description, author, cls: kind, tags } = s.info;
  return (
    <div
      id={`s-${s.id}`}
      class={`snd ${heard(s.id) ? "playing" : ""}`}
      data-cls={kind}
      role="row"
      aria-selected={selectedId.value === s.id}
      onClick={() => openSound(s)}
      onDblClick={() => hearOrStop(s)}
    >
      <span role="gridcell">
        <PlayRow s={s} />
      </span>
      <span class="who" role="gridcell">
        <span class="named">
          <b class="cut">{title}</b>
          <Marks unfinished={s.info.unfinished} experimental={s.experimental} />
        </span>
        <small class="cut" title={description}>
          {description || author}
        </small>
      </span>
      <span role="gridcell">
        <Print print={s.print} id={s.id} />
      </span>
      <span class="rowtags cut" role="gridcell">
        {tags.slice(0, 3).join(", ")}
      </span>
      <span class="rowsize" role="gridcell">
        <SizeTag {...needOf(s)} />
      </span>
      <span class="state" role="gridcell">
        <State s={s} />
      </span>
      <span role="gridcell">
        <Star s={s} />
      </span>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-720
function Star({ s }: { s: Sound }) {
  const on = favourites.value.has(s.id);
  return (
    <button
      class={`fav ${on ? "on" : ""}`}
      tabIndex={-1}
      aria-pressed={on}
      aria-label={`Favourite ${s.info.title}`}
      onClick={only(() => toggleFavourite(s))}
    >
      <Icon name="star" fill={on} />
    </button>
  );
}
/** What is happening to it, or whether the unit has it. */
// TRLC-LINKS: REQ-SND-730, REQ-SND-733
function State({ s }: { s: Sound }) {
  const job = jobs.value[s.id];
  const there = thereOf(s.id)?.sound;
  if (job)
    return (
      <span class="hint cut working" title={`${job.what}…`}>
        {job.what}…
      </span>
    );
  if (!there) return null;
  return (
    <span class="hint onunit">
      <Icon name="check" />
      {there.version === s.info.version ? "On unit" : "Other version"}
    </span>
  );
}

const newSound = (
  <button class="btn main" onClick={() => (dialog.value = "template")}>
    <Icon name="plus" />
    New sound
  </button>
);
// TRLC-LINKS: REQ-SND-755
function emptyUnit() {
  if (!online.value) return <Empty title="No unit is connected">Connect one on the Unit page.</Empty>;
  return <Empty title="The unit has no added sounds">Press Add to unit on any sound.</Empty>;
}
const NOTHING: Record<Shelf, () => preact.JSX.Element> = {
  all: () => (
    <Empty title="Make your first sound" action={newSound}>
      Start from a small program that works, and hear every change at once.
    </Empty>
  ),
  mine: () => (
    <Empty title="Make your first sound" action={newSound}>
      Start from a small program that works, and hear every change at once.
    </Empty>
  ),
  favourites: () => <Empty title="No favourites yet">Press the star on a sound to keep it here.</Empty>,
  shared: () => (
    <Empty title="Nothing received yet">
      Sounds that others send you are files that end in .ohx. Drop them here, or press Import.
    </Empty>
  ),
  unit: emptyUnit,
};
/** What is looked for is there, but it is another kind of sound. */
// TRLC-LINKS: REQ-SND-718, REQ-SND-755
function InOtherKinds({ kind }: { kind: SoundClass }) {
  const name = CLASS_NAME[kind];
  return (
    <Empty
      title={`Nothing in ${name}`}
      action={
        <span class="row wrap">
          {[...kinds.value].map(([c, n]) => (
            <button key={c} class="btn" data-cls={c} onClick={() => (cls.value = c)}>
              <Icon name={c} />
              {n} in {CLASS_NAME[c]}
            </button>
          ))}
        </span>
      }
    >
      Other kinds of sound have what you look for.
    </Empty>
  );
}
// TRLC-LINKS: REQ-SND-755
function NoSounds() {
  if (!filtered()) return NOTHING[shelf.value]();
  const asked = query.value || tag.value;
  if (asked && cls.value && kinds.value.size) return <InOtherKinds kind={cls.value} />;
  const text = query.value
    ? `Nothing here is called “${query.value}” or tagged with it.`
    : "Nothing here has all of these filters.";
  return (
    <Empty
      title="No sound matches"
      action={
        <button class="btn" onClick={clearFilters}>
          Clear the filters
        </button>
      }
    >
      {text}
    </Empty>
  );
}
