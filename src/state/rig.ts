// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The live preview of a preset: the part that is shown, as the current snapshot has it.
import { computed, effect, signal, untracked } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import type { PlayedPart, SlotSpec } from "../audio/messages.ts";
import { DEFAULT_SOURCE, patternPhrase } from "../audio/phrases.ts";
import { type DataItem, itemOf } from "../lib/dataitem.ts";
import { messageOf } from "../lib/diagnostics.ts";
import { drumNames } from "../lib/drumnames.ts";
import { blocksOf, isOn, PART_NAME, type Part, type Preset, type PresetBlock, paramsOf } from "../lib/preset.ts";
import { place } from "./app.ts";
import { dataItems } from "./data.ts";
import { loading, specOf, valuesOf } from "./library.ts";
import { play, type Subject, setSubject, subject, tempo } from "./listen.ts";
import { part, preset, runsTwice, soundOf } from "./presets.ts";
import { ownPattern } from "./source.ts";

/** Blocks that cannot be heard in the preview, with the reason. */
export const silent = signal<Record<string, string>>({});
/** The blocks in the engine's chain, in order. */
let nodes: PresetBlock[] = [];
let sent = "";

// TRLC-LINKS: REQ-SND-749
function slotOf(p: Preset, b: PresetBlock, ready: Playable): SlotSpec {
  return { ...ready, values: valuesIn(p, b), on: isOn(p, b), twice: runsTwice(b) };
}
/** The program of a block, and the file that is chosen for it. */
type Playable = Pick<SlotSpec, "spec" | "item">;
/** The file that is chosen for a block, if the page has it. */
// TRLC-LINKS: REQ-SND-783
function chosenFile(b: PresetBlock): DataItem | undefined {
  const ids = Object.values(b.data).map((c) => c.item);
  return dataItems.value.find((d) => ids.includes(d.id));
}
/** The values of a block; the choice of a file is 1, the number under which its program has it. */
// TRLC-LINKS: REQ-SND-749, REQ-SND-783
function valuesIn(p: Preset, b: PresetBlock): number[] {
  const { info } = soundOf(b)!;
  const files = Object.fromEntries(Object.keys(b.data).map((label) => [label, 1]));
  return valuesOf(info, { ...paramsOf(p, b), ...files });
}
const NOT_HERE = "The file that it plays is not in this browser. Import it to hear the sound.";
// TRLC-LINKS: REQ-SND-749
async function program(b: PresetBlock): Promise<Playable | string> {
  const s = soundOf(b);
  if (!s) return "This sound is not in your library.";
  const file = chosenFile(b);
  if (Object.keys(b.data).length && !file) return NOT_HERE;
  try {
    return { spec: await specOf(s), item: file && itemOf(file) };
  } catch (e) {
    return messageOf(e);
  }
}
/** Is there a sound in this part that follows a string and sends notes? */
// TRLC-LINKS: REQ-SND-788, REQ-SND-791
function followsString(p: Preset, x: Part): boolean {
  return x === "guitar" && blocksOf(p, x).some((b) => soundOf(b)?.info.cls === "midi");
}
/** The phrase for it: low notes are drums, and high ones are not. */
// TRLC-LINKS: REQ-SND-711, REQ-SND-788
function lineFor(p: Preset, x: Part): Subject["follows"] {
  if (!followsString(p, x)) return undefined;
  return p.midi.plays === "drums" ? "low" : DEFAULT_SOURCE.midi;
}
/** The part that plays the notes of a guitar-to-MIDI sound in the guitar's part, if there is such a sound. */
// TRLC-LINKS: REQ-SND-788
function partPlayed(p: Preset, x: Part): Part | null {
  return followsString(p, x) ? p.midi.plays : null;
}
/** The sounds of a part that can be heard, with their blocks, and why the others cannot. */
interface Loaded {
  blocks: PresetBlock[];
  mods: SlotSpec[];
  silent: Record<string, string>;
}
// TRLC-LINKS: REQ-SND-749
async function loadPart(p: Preset, x: Part): Promise<Loaded> {
  const loaded: Loaded = { blocks: [], mods: [], silent: {} };
  const all = blocksOf(p, x);
  const programs = await Promise.all(all.map(program));
  programs.forEach((ready, i) => {
    if (typeof ready === "string") loaded.silent[all[i].key] = ready;
    else {
      loaded.blocks.push(all[i]);
      loaded.mods.push(slotOf(p, all[i], ready));
    }
  });
  return loaded;
}
// TRLC-LINKS: REQ-SND-788
async function loadPlayed(p: Preset, x: Part | null): Promise<PlayedPart | undefined> {
  return x ? { mods: (await loadPart(p, x)).mods, strip: p.mix[x] } : undefined;
}
// TRLC-LINKS: REQ-SND-710, REQ-SND-749
function padsOf(b: PresetBlock): Subject["drums"] {
  const s = soundOf(b);
  return s ? drumNames(s.info) : [];
}
// TRLC-LINKS: REQ-SND-749
function subjectFor(p: Preset, x: Part): Subject {
  const [first] = blocksOf(p, x);
  const instrument = x !== "guitar";
  return {
    kind: "preset",
    id: `${p.id}/${x}`,
    title: `${p.name}, ${PART_NAME[x].toLowerCase()}`,
    cls: null,
    instrument,
    drums: instrument && first ? padsOf(first) : [],
    follows: lineFor(p, x),
  };
}
/** A preset that gets another name while it is heard. */
// TRLC-LINKS: REQ-SND-722, REQ-SND-749
function keepTheName(): void {
  const p = preset.value;
  const now = subject.peek();
  if (!p || now?.kind !== "preset") return;
  const { id, title } = subjectFor(p, part.value);
  if (now.id === id && now.title !== title) subject.value = { ...now, title };
}
effect(keepTheName);
let turn = 0;
/** Builds the chain of a part and hears it; false when the chain changed meanwhile. */
// TRLC-LINKS: REQ-SND-749
async function hear(p: Preset, x: Part): Promise<boolean> {
  const mine = ++turn;
  const [own, played] = await Promise.all([loadPart(p, x), loadPlayed(p, partPlayed(p, x))]);
  if (mine !== turn) return false;
  silent.value = own.silent;
  nodes = own.blocks;
  setSubject(subjectFor(p, x), own.mods, played);
  return true;
}
// TRLC-LINKS: REQ-SND-749
export async function hearPreset(): Promise<void> {
  if (preset.value) await hear(preset.value, part.value);
}
/** A preset that is only listened to: it is not among the player's own, and no page shows it. */
const tried = signal<Preset | null>(null);
// TRLC-LINKS: REQ-SND-777
export async function tryPreset(p: Preset, x: Part): Promise<void> {
  tried.value = p;
  if (!(await hear(p, x))) return;
  tempo.value = p.tempo;
  engine.send({ m: "strip", strip: p.mix[x] });
  await play();
}
/** Values and switches of an unchanged chain, without building it again. */
// TRLC-LINKS: REQ-SND-744, REQ-SND-749
function sync(p: Preset): void {
  nodes.forEach((b, node) => {
    engine.send({ m: "on", side: 0, node, on: isOn(p, b) });
    const { info } = soundOf(b)!;
    valuesIn(p, b).forEach((v, i) => {
      if (!info.params[i].tempo) engine.send({ m: "param", side: 0, node, i, v });
    });
  });
}
/** The drums part is played by its own pattern. */
effect(() => {
  const shown = place.value === "presets" && part.value === "drums";
  const heard = (p: Preset | null) => !!p && subject.value?.id === `${p.id}/drums`;
  const p = heard(tried.value) ? tried.value : preset.value;
  ownPattern.value = p && (shown || heard(p)) ? patternPhrase(p.drums, p.tempo) : null;
});
/** Is a sound of the preset still on its way with the library? */
// TRLC-LINKS: REQ-SND-674
function isAwaited(p: Preset): boolean {
  return loading.value === "loading" && p.blocks.some((b) => !soundOf(b));
}
/** What a chain is made of. A sound that comes to the library later changes it. */
// TRLC-LINKS: REQ-SND-674, REQ-SND-749
function madeOf(p: Preset, x: Part): string {
  return `${blocksOf(p, x).map((b) => b.key + b.module + soundOf(b)?.id + runsTwice(b) + chosenFile(b)?.id)}`;
}
/** A part that is played by notes has its values and its place in the mix from the start. */
// TRLC-LINKS: REQ-SND-788
function settingsOf(p: Preset, x: Part | null): string {
  if (!x) return "";
  const values = blocksOf(p, x).map((b) => [isOn(p, b), soundOf(b) ? valuesIn(p, b) : null]);
  return JSON.stringify([x, madeOf(p, x), values, p.mix[x]]);
}
/** The engine's chain is built again only when this changes. */
const shape = computed(() => {
  const [p, x] = [preset.value, part.value];
  return p && `${p.id}/${x}:${madeOf(p, x)}${settingsOf(p, partPlayed(p, x))}`;
});
effect(() => {
  const p = preset.value;
  const now = shape.value;
  if (!p || place.value !== "presets" || isAwaited(p)) return;
  const same = now === sent && untracked(() => subject.value?.id) === `${p.id}/${part.value}`;
  sent = now ?? "";
  untracked(() => {
    tempo.value = p.tempo;
    engine.send({ m: "strip", strip: p.mix[part.value] });
    if (same) sync(p);
    else void hearPreset();
  });
});
// TRLC-LINKS: REQ-SND-714
export function nodeOf(b: PresetBlock): number {
  return nodes.findIndex((x) => x.key === b.key);
}
