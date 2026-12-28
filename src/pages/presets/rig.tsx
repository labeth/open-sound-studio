// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The open preset: head, parts, chain, snapshots, the chosen sound and the floor.
import { signal } from "@preact/signals";
import { useRef, useState } from "preact/hooks";
import { besideText, fullTitle } from "../../lib/beside.ts";
import { type Fit, fullness } from "../../lib/fit.ts";
import { LIMITS } from "../../lib/limits.ts";
import { blocksOf, type Preset, type PresetBlock, withoutBlock } from "../../lib/preset.ts";
import { pickFiles } from "../../state/files.ts";
import { addToUnit } from "../../state/install.ts";
import { jobs } from "../../state/jobs.ts";
import type { Sound } from "../../state/library.ts";
import {
  block,
  blocked,
  change,
  helpfulMono,
  helpfulMove,
  mixedDown,
  moveBlock,
  namedAlike,
  onUnit,
  part,
  preset,
  presetBeside,
  presetFit,
  removeBlock,
  setStereo,
  soundOf,
  takeNamed,
} from "../../state/presets.ts";
import { importFiles } from "../../state/share.ts";
import { online } from "../../state/unit.ts";
import { IconButton, JobLine, Note, NumberField, WHOLE } from "../../ui/parts.tsx";
import { BlockPanel } from "./block.tsx";
import { Chain } from "./chain.tsx";
import { FitBars } from "./fitbars.tsx";
import { Floor } from "./floor.tsx";
import { PartBar } from "./partbar.tsx";
import { Picker, type PickerProps } from "./picker.tsx";
import { Setup } from "./setup.tsx";
import { Snapshots } from "./snapshots.tsx";
import { RigMenu, StoreButton } from "./store.tsx";

/** The place in the chain that the player is choosing a sound for, and the block whose place it takes. */
export const picking = signal<Pick<PickerProps, "at" | "instead"> | null>(null);
// TRLC-LINKS: REQ-SND-742
export function Rig({ p }: { p: Preset }) {
  const b = block.value;
  return (
    <section class="rig" aria-label={p.name}>
      <Head p={p} />
      <PartBar p={p} />
      <Chain p={p} />
      <Snapshots p={p} />
      <div class="rignotes">
        <TooMuch p={p} />
        <MixedDown p={p} />
        <Lost p={p} />
        <NamedAlike p={p} />
      </div>
      <div class="rignotes lasting">
        <RoomLeft />
        <Missing p={p} />
      </div>
      <div class="rigbody">
        <div class="blockpane">
          {b && b.part === part.value ? <BlockPanel key={b.key} p={p} b={b} /> : <Setup p={p} />}
        </div>
        <Floor p={p} />
      </div>
      {picking.value !== null && <Picker {...picking.value} onClose={() => (picking.value = null)} />}
    </section>
  );
}
/** Takes a typed name; an empty one leaves the old. */
// TRLC-LINKS: REQ-SND-722, REQ-SND-742
function rename(p: Preset, field: HTMLInputElement): void {
  const name = field.value.trim();
  if (name && name !== p.name) change("Rename preset", (q) => ({ ...q, name }));
  else field.value = p.name;
}
const LONGEST = 24; // as in the unit's list of presets
const NEARLY = 4; // letters left when the count appears
// TRLC-LINKS: REQ-SND-722, REQ-SND-742
function NameField({ p }: { p: Preset }) {
  const [typed, setTyped] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  return (
    <span class="named grow">
      <input
        ref={field}
        {...WHOLE}
        class="name titlefield"
        aria-label="Preset name"
        maxLength={LONGEST}
        value={typed ?? p.name}
        onInput={(e) => setTyped(e.currentTarget.value)}
        onBlur={() => setTyped(null)}
        onChange={(e) => rename(p, e.currentTarget)}
      />
      <IconButton icon="edit" label="Rename this preset" quiet onClick={() => field.current!.focus()} />
      {typed !== null && typed.length >= LONGEST - NEARLY && (
        <small role="status">
          {typed.length} of {LONGEST}
        </small>
      )}
      <small class="hint kept">Every change is kept by itself</small>
    </span>
  );
}
// TRLC-LINKS: REQ-SND-742, REQ-SND-748
function Head({ p }: { p: Preset }) {
  return (
    <header class="dochead">
      <NameField p={p} />
      <div class="bpm row">
        <span class="legend">Tempo</span>
        <NumberField
          label="Tempo"
          min={20}
          max={300}
          value={p.tempo}
          onSet={(tempo) => change("Set tempo", (q) => ({ ...q, tempo }))}
        />
      </div>
      <FitBars />
      <div class="row">
        <RigMenu p={p} />
        <StoreButton p={p} />
      </div>
    </header>
  );
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-742
function titleOf(b: PresetBlock): string {
  return soundOf(b)?.info.title ?? "the missing sound";
}
/** Its name, with its place among those of the same name. */
// TRLC-LINKS: REQ-SND-733
function nameOf(p: Preset, b: PresetBlock): string {
  const same = p.blocks.filter((x) => x.module === b.module);
  return same.length > 1 ? `${titleOf(b)} ${same.indexOf(b) + 1}` : titleOf(b);
}
/** What the sounds have too much of. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-768
function reason({ over, plays, used }: Fit): string {
  if (over === "time") return `Too much processor time (${fullness(Math.max(...used))}).`;
  if (over === "models") return `Each DSP plays ${LIMITS.models} amp model, and these sounds play ${plays.models}.`;
  if (over === "responses")
    return `Each DSP plays ${LIMITS.responses} impulse responses, and these sounds play ${plays.responses}.`;
  const what = over === "code" ? "program memory" : "sound memory";
  return `Together they need more ${what} than the two DSPs have.`;
}
/** A stereo sound in front of one that mixes left and right, in the unit's words. */
// TRLC-LINKS: REQ-SND-771
function MixedDown({ p }: { p: Preset }) {
  const [first] = mixedDown.value;
  if (!first) return null;
  const chain = blocksOf(p, part.value);
  const [to, from] = first.map((k) => chain.findIndex((b) => b.key === k));
  return (
    <Note
      icon="help"
      title={`${titleOf(chain[to])} mixes stereo to mono`}
      action={
        <button class="btn" onClick={() => moveBlock(chain[from].key, to + 1)}>
          Move {titleOf(chain[from])} after it
        </button>
      }
    >
      What {titleOf(chain[from])} spreads to the left and the right becomes one here. Behind it, it stays wide.
    </Note>
  );
}
/** What makes them fit without taking a sound out: a mono input, or a stereo effect in another place. */
// TRLC-LINKS: REQ-SND-774
function Rearrange({ p }: { p: Preset }) {
  const mono = helpfulMono.value;
  if (mono)
    return (
      <button class="btn main" onClick={() => setStereo(mono, false)}>
        Set {nameOf(p, mono)}'s input to Mono
      </button>
    );
  const [wide, last] = (helpfulMove.value ?? []).map((k) => p.blocks.find((b) => b.key === k)!);
  if (!wide) return null;
  return (
    <button class="btn main" onClick={() => moveBlock(wide.key, blocksOf(p, last.part).indexOf(last) + 1)}>
      Move {nameOf(p, wide)} behind {nameOf(p, last)}
    </button>
  );
}
const OFFERS = 3;
/** Sounds of which one, taken out, is enough. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-742
function TakeOut({ p, offers }: { p: Preset; offers: PresetBlock[] }) {
  return offers.map((b) => (
    <button key={b.key} class="btn" onClick={() => removeBlock(b.key)}>
      Take out {nameOf(p, b)}
    </button>
  ));
}
/** Too much only with the guess for sounds that nobody has measured: that is no reason to take one out. */
// TRLC-LINKS: REQ-SND-978
function PerhapsTooMuch({ unknown }: Fit) {
  const [some, it] = unknown === 1 ? ["One sound has", "it"] : [`${unknown} sounds have`, "them"];
  return (
    <Note tone="warn" title="It is not known yet whether these sounds fit into the unit together">
      {some} no measured size. The studio measures {it} when it builds {it} for the unit.
    </Note>
  );
}
/** The sounds do not fit together: why, and what helps. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-742, REQ-SND-774
function TooMuch({ p }: { p: Preset }) {
  const f = presetFit.value;
  if (!f || f.ok) return null;
  if (!f.sure) return <PerhapsTooMuch {...f} />;
  const offers = f.remove.slice(0, OFFERS).flatMap((k) => p.blocks.filter((b) => b.key === k));
  const way = offers.length ? "Any one of these is enough:" : "More than one has to go; begin with the largest.";
  return (
    <Note
      tone="bad"
      title="These sounds do not fit into the unit together"
      action={
        <span class="row">
          <Rearrange p={p} />
          <TakeOut p={p} offers={offers} />
        </span>
      }
    >
      {blocked(null) ?? reason(f)} {way}
    </Note>
  );
}
/** They fit, and there is little room for more: that is said before something is added or the preset is stored. */
// TRLC-LINKS: REQ-SND-998
function RoomLeft() {
  const [title, text] = roomText();
  return (
    <Note icon="unit" title={title}>
      {text}
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-998
function roomText(): [string, string] {
  if (!preset.value?.blocks.length) return ["Nothing is in it yet", "Both DSPs of the unit are free."];
  if (presetBeside.value) {
    const { left, full } = presetBeside.value;
    if (full) return [fullTitle(left), besideText(left)];
    return ["What still fits", `Effects of up to ${left.effect}% of a DSP, and all tools of the unit.`];
  }
  if (presetFit.value?.unknown)
    return [
      "What still fits is not known",
      "Not every sound here is measured. That happens when it is built for the unit.",
    ];
  return ["Nothing more fits", "Take something out first."];
}
/** Sounds that neither the library nor the unit has: nobody can play the preset as it is. */
// TRLC-LINKS: REQ-SND-782
function Lost({ p }: { p: Preset }) {
  const lost = p.blocks.filter((b) => !soundOf(b) && !onUnit(b) && !namedAlike(b));
  if (!lost.length) return null;
  const names = [...new Set(lost.map((b) => b.module))];
  const [title, them] =
    names.length === 1 ? ["A sound is missing", "it"] : [`${names.length} sounds are missing`, "them"];
  const remove = () => {
    const keys = new Set(lost.map((b) => b.key));
    change("Remove missing sounds", (q) => [...keys].reduce(withoutBlock, q));
  };
  return (
    <Note
      tone="warn"
      title={title}
      action={
        <span class="row">
          <button class="btn main" onClick={() => void pickFiles(".ohx,.dsp,.c", true).then(importFiles)}>
            Import {them}
          </button>
          <button class="btn" onClick={remove}>
            Remove {them}
          </button>
        </span>
      }
    >
      The preset asks for {names.join(", ")}. Until then it cannot be stored on the unit.
    </Note>
  );
}
/** The unit has a file of that name, and nothing else says that it is the same sound: the player decides. */
// TRLC-LINKS: REQ-SND-658
function NamedAlike({ p }: { p: Preset }) {
  const b = p.blocks.find(namedAlike);
  if (!b) return null;
  const there = namedAlike(b)!;
  const here = soundOf(b);
  return (
    <Note
      tone="warn"
      icon="unit"
      title={`Is ${there.name} on the unit the sound of this preset?`}
      action={
        <span class="row">
          <button class="btn main" onClick={() => takeNamed(b)}>
            Use it
          </button>
          {here && (
            <button class="btn" onClick={() => void addToUnit(here)}>
              Add {here.info.title} from here
            </button>
          )}
        </span>
      }
    >
      Only the name is the same: {b.module}, version {there.sound?.version} there and {b.version} in the preset. It did
      not come from this studio, or its record of it is gone. Adding the sound from here takes its place.
    </Note>
  );
}
/** Sounds of the preset that the connected unit does not have, once each. */
// TRLC-LINKS: REQ-SND-748
function missingOf(p: Preset): Sound[] {
  return [...new Set(p.blocks.flatMap((b) => (onUnit(b) ? [] : (soundOf(b) ?? []))))];
}
/** Which of the missing sounds is being added, in words. */
const turn = signal("");
// TRLC-LINKS: REQ-SND-689, REQ-SND-731
async function addAll(l: Sound[]): Promise<void> {
  for (const [i, s] of l.entries()) {
    turn.value = l.length > 1 ? ` (${i + 1} of ${l.length})` : "";
    await addToUnit(s);
  }
  turn.value = "";
}
// TRLC-LINKS: REQ-SND-640, REQ-SND-689, REQ-SND-731, REQ-SND-748
function Missing({ p }: { p: Preset }) {
  const l = missingOf(p);
  if (!online.value || !l.length) return null;
  const now = l.find((s) => jobs.value[s.id]);
  if (now)
    return (
      <Note icon="unit" title={`Adding ${now.info.title}${turn.value}`} action={<JobLine job={jobs.value[now.id]} />} />
    );
  const [title, them] =
    l.length === 1
      ? [`${l[0].info.title} is not on the unit yet`, "it"]
      : [`${l.length} sounds are not on the unit yet`, "them"];
  return (
    <Note
      icon="unit"
      title={title}
      action={
        <button class="btn" onClick={() => void addAll(l)}>
          Add {them}
        </button>
      }
    />
  );
}
