// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The library: filters, list, details.
import { useSignalEffect } from "@preact/signals";
import { useRef } from "preact/hooks";
import { CLASSES, type SoundClass } from "../../lib/ohx.ts";
import { READY } from "../../lib/ready.ts";
import { dialog } from "../../state/app.ts";
import {
  clearFilters,
  cls,
  kinds,
  type Order,
  onShelf,
  order,
  pool,
  query,
  readyFound,
  type Shelf,
  shelf,
  shown,
  tag,
  tags,
  wantsSearch,
} from "../../state/browse.ts";
import { pickFiles } from "../../state/files.ts";
import { inspector, selected } from "../../state/library.ts";
import { presets } from "../../state/presets.ts";
import { showReady } from "../../state/ready.ts";
import { closeInspector, leaveUnlisted, openSound } from "../../state/selection.ts";
import { importFiles } from "../../state/share.ts";
import { CLASS_NAME, Icon } from "../../ui/icons.tsx";
import { Pick } from "../../ui/parts.tsx";
import { ReadyList } from "../../ui/readylist.tsx";
import { Detail } from "./detail.tsx";
import { List } from "./list.tsx";

const FILES = ".ohx,.dsp,.c,.json,.wav,.nam,.ohi,.ohm";
// TRLC-LINKS: REQ-SND-726
function drop(e: DragEvent): void {
  e.preventDefault();
  void importFiles(e.dataTransfer?.files ?? []);
}
// TRLC-LINKS: REQ-SND-718
export function Library() {
  const s = selected.value;
  return (
    <div class="lib" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <aside class="rail" aria-label="Filter">
        <Shelves />
        <ul class="shelves">
          <li>
            <button onClick={showReady}>
              Ready presets<span>{READY.length}</span>
            </button>
          </li>
        </ul>
        <Kinds />
      </aside>
      <section class="browse" aria-label="Sounds">
        <Tools />
        <Tags />
        <ReadyRow first={!presets.value.length && !s} />
        <List />
      </section>
      <aside class={`inspect ${inspector.value ? "open" : ""}`} aria-label="Selected sound">
        {s ? <Detail key={s.id} s={s} onClose={closeInspector} /> : <Welcome />}
      </aside>
    </div>
  );
}
/** The player looks for something certain: nothing else stands over the list. */
// TRLC-LINKS: REQ-SND-777
function filtered(): boolean {
  return query.value !== "" || cls.value !== null || shelf.value !== "all";
}
/** Over the list: the ready presets that were searched for, or on a first visit all of them. */
// TRLC-LINKS: REQ-SND-684, REQ-SND-777
function ReadyRow({ first }: { first: boolean }) {
  const found = readyFound.value;
  if (found.length)
    return (
      <section class="readyrow found" aria-label="Ready presets found">
        <ReadyList list={found} />
      </section>
    );
  if (!first || filtered()) return null;
  return (
    <div class="readyrow">
      <ReadyList />
    </div>
  );
}
/** While no sound is chosen: something to play at once. */
// TRLC-LINKS: REQ-SND-755, REQ-SND-777
function Welcome() {
  return (
    <div class="welcome">
      <h2 class="name">Play something</h2>
      <p class="hint">Ready presets to start from. Or choose a sound in the list to hear it and turn its controls.</p>
      <ReadyList />
    </div>
  );
}
const SHELVES: [Shelf, string][] = [
  ["all", "Everything"],
  ["favourites", "Favourites"],
  ["mine", "My sounds"],
  ["shared", "Received"],
  ["unit", "On the unit"],
];
/** Enter opens the sound with these words in its name, or what was found first. */
// TRLC-LINKS: REQ-SND-718
function openFirst(): void {
  const words = query.value.trim().toLowerCase();
  const best = shown.value.find((s) => s.info.title.toLowerCase().includes(words)) ?? shown.value[0];
  if (best) openSound(best);
}
// TRLC-LINKS: REQ-SND-718
function chooseShelf(k: Shelf): void {
  shelf.value = k;
  if (!shown.value.length) clearFilters(); // what was looked for before would make the shelf look empty
  leaveUnlisted();
}
// TRLC-LINKS: REQ-SND-718
function Shelves() {
  return (
    <ul class="shelves">
      {SHELVES.map(([k, text]) => (
        <li key={k}>
          <button aria-pressed={shelf.value === k} onClick={() => chooseShelf(k)}>
            {text}
            <span>{onShelf(k)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
/** Choosing the chosen kind again shows all kinds. */
// TRLC-LINKS: REQ-SND-718
function chooseKind(c: SoundClass): void {
  cls.value = cls.value === c ? null : c;
  leaveUnlisted();
}
// TRLC-LINKS: REQ-SND-718
function allKinds(): void {
  cls.value = null;
}
// TRLC-LINKS: REQ-SND-718
function Kinds() {
  return (
    <>
      <h2 class="legend">Kind of sound</h2>
      <ul>
        <li>
          <button aria-pressed={cls.value === null} onClick={allKinds}>
            <i class="dot any" />
            All kinds<span>{pool.value.length}</span>
          </button>
        </li>
        {CLASSES.map((c) => (
          <li key={c} data-cls={c}>
            <button aria-pressed={cls.value === c} onClick={() => chooseKind(c)}>
              <Icon name={c} />
              {CLASS_NAME[c]}
              <span>{kinds.value.get(c) ?? 0}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
const KIND_OPTIONS: [SoundClass | "", string][] = [
  ["", "All kinds"],
  ...CLASSES.map((c): [SoundClass, string] => [c, CLASS_NAME[c]]),
];
const ORDERS: [Order, string][] = [
  ["class", "By kind"],
  ["name", "By name"],
  ["recent", "Newest first"],
];
/** Chooses a shelf; the ready presets have a page of their own. */
// TRLC-LINKS: REQ-SND-718, REQ-SND-777
function show(k: Shelf | "ready"): void {
  if (k === "ready") showReady();
  else chooseShelf(k);
}
/** The filters of the left side, for a window that has no room for them. */
// TRLC-LINKS: REQ-SND-718, REQ-SND-779
function NarrowFilters() {
  return (
    <>
      <div class="kindpick">
        <Pick label="Show" options={[...SHELVES, ["ready", "Ready presets"]]} value={shelf.value} onPick={show} />
      </div>
      <div class="kindpick">
        <Pick
          label="Kind of sound"
          options={KIND_OPTIONS}
          value={cls.value ?? ""}
          onPick={(c) => (c ? chooseKind(c) : allKinds())}
        />
      </div>
    </>
  );
}
// TRLC-LINKS: REQ-SND-685, REQ-SND-718, REQ-SND-726
function Tools() {
  const field = useRef<HTMLInputElement>(null);
  useSignalEffect(() => {
    if (!wantsSearch.value) return;
    wantsSearch.value = false;
    field.current?.focus();
    field.current?.select();
  });
  return (
    <div class="tools">
      <div class="find">
        <Icon name="search" />
        <input
          ref={field}
          class="field"
          type="search"
          aria-label="Search sounds"
          placeholder="Search name, tag, maker"
          value={query.value}
          onInput={(e) => (query.value = e.currentTarget.value)}
          onKeyDown={(e) => e.key === "Enter" && openFirst()}
        />
      </div>
      <NarrowFilters />
      <div class="sorter">
        <span class="legend">Sort</span>
        <Pick label="Sort" options={ORDERS} value={order.value} onPick={(o) => (order.value = o)} />
      </div>
      <button class="btn" onClick={() => void pickFiles(FILES, true).then(importFiles)}>
        <Icon name="import" />
        <span class="wide">Import</span>
      </button>
      <button class="btn main" onClick={() => (dialog.value = "template")}>
        <Icon name="plus" />
        <span class="roomy">New sound</span>
      </button>
    </div>
  );
}
/** The tags are put in another order then, and WebKit takes the focus from a button that is moved. */
// TRLC-LINKS: REQ-SND-718, REQ-SND-753
function chooseTag(t: string | null, button: HTMLButtonElement): void {
  tag.value = t;
  requestAnimationFrame(() => document.activeElement === document.body && button.focus());
}
// TRLC-LINKS: REQ-SND-718
function Tags() {
  const now = tag.value;
  // A chosen tag stays there to be switched off, also when nothing else has it.
  const list = now && !tags.value.includes(now) ? [now, ...tags.value] : tags.value;
  if (!list.length) return null;
  return (
    <div class="tags" role="group" aria-label="Tags">
      {list.map((t) => (
        <button
          key={t}
          class="chip"
          aria-pressed={now === t}
          onClick={(e) => chooseTag(now === t ? null : t, e.currentTarget)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
