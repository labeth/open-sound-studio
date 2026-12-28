// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The signal chain of the shown part. Blocks are moved by dragging or with Alt and the arrow keys.
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { blocksOf, isOn, type Part, type Preset, type PresetBlock } from "../../lib/preset.ts";
import type { Sound } from "../../state/library.ts";
import {
  block,
  blocked,
  blockKey,
  mixedDown,
  moveBlock,
  part,
  removeBlock,
  type Size,
  sizeHere,
  soundOf,
  toggleBlock,
} from "../../state/presets.ts";
import { silent } from "../../state/rig.ts";
import { Icon } from "../../ui/icons.tsx";
import { SizeTag } from "../../ui/size.tsx";
import { picking } from "./rig.tsx";

/** What feeds the chain, and where its settings are. */
const SOURCE: Record<Part, { name: string; about: string }> = {
  guitar: { name: "Guitar", about: "Guitar input and MIDI out" },
  keys: { name: "Keyboard", about: "Octave, bend and touch" },
  drums: { name: "Pattern", about: "Drum pattern and swing" },
};
// TRLC-LINKS: REQ-SND-742
export function Chain({ p }: { p: Preset }) {
  const blocks = blocksOf(p, part.value);
  const dragged = useRef<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const now = blockKey.value;
  useEffect(() => {
    if (now) row.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [now]);
  const drop = (at: number) => {
    if (dragged.current) moveBlock(dragged.current, at);
    dragged.current = null;
  };
  const { name, about } = SOURCE[part.value];
  return (
    <div class="chain" ref={row} role="group" aria-label="Signal chain">
      <button class="end source" title={about} aria-current={!block.value} onClick={() => (blockKey.value = null)}>
        {name}
      </button>
      {blocks.map((b, i) => (
        <Fragment key={b.key}>
          <Gap at={i} onDrop={drop} />
          <Block
            {...{ p, b }}
            at={i}
            last={i === blocks.length - 1}
            onDrag={() => (dragged.current = b.key)}
            onDrop={drop}
          />
        </Fragment>
      ))}
      <Gap at={blocks.length} onDrop={drop} />
      <span class="end">Out</span>
    </div>
  );
}
/** The place between two blocks: add here, drop here. */
// TRLC-LINKS: REQ-SND-742
function Gap({ at, onDrop }: { at: number; onDrop: (at: number) => void }) {
  const [over, setOver] = useState(false);
  const why = blocked(null);
  const enter = (e: DragEvent) => {
    e.preventDefault();
    setOver(true);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    onDrop(at);
  };
  return (
    <div class={`gap ${over ? "over" : ""}`} onDragOver={enter} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button
        aria-label={`Add a sound at place ${at + 1}`}
        title={why ?? "Add a sound here"}
        disabled={why !== null}
        onClick={() => (picking.value = { at })}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
interface BlockProps {
  p: Preset;
  b: PresetBlock;
  at: number;
  last: boolean;
  onDrag: () => void;
  onDrop: (at: number) => void;
}
/** Dropped on another block: before it on its left half, behind it on its right half. */
// TRLC-LINKS: REQ-SND-742
function besideIt(e: DragEvent & { currentTarget: HTMLElement }, at: number): number {
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientX < r.left + r.width / 2 ? at : at + 1;
}
/** Where Alt and an arrow key put the block: in front of the block at this place. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-753
function target(e: KeyboardEvent, at: number, last: boolean): number | null {
  if (!e.altKey) return null;
  if (e.key === "ArrowLeft" && at > 0) return at - 1;
  return e.key === "ArrowRight" && !last ? at + 2 : null;
}
// TRLC-LINKS: REQ-SND-742, REQ-SND-744
function Block({ p, b, at, last, onDrag, onDrop }: BlockProps) {
  const s = soundOf(b);
  const on = isOn(p, b);
  const { title, cls } = s?.info ?? { title: "Missing sound", cls: "utility" as const };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Delete") removeBlock(b.key);
    const to = target(e, at, last);
    if (to === null) return;
    e.preventDefault();
    moveBlock(b.key, to);
  };
  return (
    <div
      class={`blk ${on ? "" : "off"} ${s ? "" : "gone"}`}
      data-cls={cls}
      draggable
      onDragStart={onDrag}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(besideIt(e, at));
      }}
    >
      <button
        class="face"
        aria-current={blockKey.value === b.key}
        title="Alt and the arrow keys move it"
        onClick={() => (blockKey.value = b.key)}
        onKeyDown={key}
      >
        <Icon name={s ? cls : "warn"} />
        <b>{title}</b>
        <small>
          <Foot b={b} s={s} size={sizeHere(b)} />
        </small>
      </button>
      <button
        class="led"
        role="switch"
        aria-checked={on}
        aria-label={`${title} on`}
        title={on ? "On" : "Bypassed"}
        onClick={() => toggleBlock(b)}
      >
        <i />
      </button>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-749, REQ-SND-771
function Foot({ b, s, size }: { b: PresetBlock; s: Sound | undefined; size: Size }) {
  if (!s) return <>{b.module}</>;
  return (
    <>
      {mixedDown.value.has(b.key) && (
        <span title="Mixes stereo to mono. A stereo effect stays stereo after it.">mono </span>
      )}
      {silent.value[b.key] ? "Not heard here" : <SizeTag {...size} />}
    </>
  );
}
