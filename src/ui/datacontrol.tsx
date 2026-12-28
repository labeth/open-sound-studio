// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A control that chooses an impulse response or an amp model.

import { type DataItem, KIND_OF, lengthOf } from "../lib/dataitem.ts";
import type { UiItem } from "../lib/faustui.ts";
import { percent } from "../lib/fit.ts";
import type { DataChoice } from "../lib/preset.ts";
import { dataItems } from "../state/data.ts";
import { pickFiles } from "../state/files.ts";
import { importFiles } from "../state/share.ts";
import type { PanelProps } from "./panel.tsx";

const NEW = "+";
const WORDS = {
  ir: { none: "No impulse response", files: ".wav,.ohi" },
  model: { none: "No model", files: ".nam,.ohm" },
};
export type FileKind = keyof typeof WORDS;
/** Takes in files of the player's and chooses the first of them that the control can take. */
// TRLC-LINKS: REQ-SND-728
export async function importFor(kind: FileKind, choose: (d: DataChoice) => void): Promise<void> {
  const files = await pickFiles(WORDS[kind].files, true);
  const had = new Set(dataItems.value);
  await importFiles(files);
  const d = dataItems.value.find((x) => x.kind === KIND_OF[kind] && !had.has(x));
  if (d) choose({ item: d.id, name: d.name });
}
type Choice = Pick<DataItem, "id" | "name"> & Partial<Pick<DataItem, "cycles" | "samples">>;
/** What the player should know of an item in this sound: its length and its share of a DSP. */
// TRLC-LINKS: REQ-SND-768, REQ-SND-770
function about({ samples, cycles }: Choice, most: number): string {
  const all = [samples && lengthOf(samples, most), cycles && percent(cycles)].filter(Boolean);
  return all.length ? ` (${all.join(", ")})` : "";
}
interface Props {
  item: UiItem;
  resource: FileKind;
  data: PanelProps["data"];
  /** The most samples of an impulse response that the sound plays; 0 is all. */
  most: number;
}
// TRLC-LINKS: REQ-SND-728
export function DataControl({ item, resource, data, most }: Props) {
  return (
    <div class="ctl menu data" title={item.tip}>
      <span class="legend cut">{item.label}</span>
      {data ? (
        <Chooser item={item} resource={resource} data={data} most={most} />
      ) : (
        <span class="hint">Chosen in a preset</span>
      )}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-728
function Chooser({ item, resource, data, most }: Props & { data: NonNullable<Props["data"]> }) {
  const now = data.chosen[item.label];
  const all: Choice[] = dataItems.value.filter((d) => d.kind === KIND_OF[resource]);
  // The choice stays in the list when the file itself is only on the unit.
  const list = now && !all.some((d) => d.id === now.item) ? [{ id: now.item, name: now.name }, ...all] : all;
  const chosen = now?.item ?? "";
  const pick = (menu: HTMLSelectElement) => {
    if (menu.value === NEW) {
      menu.value = chosen; // (the player may choose no file)
      return void importFor(resource, (d) => data.onChoose(item.label, d));
    }
    const d = list.find((x) => x.id === menu.value);
    data.onChoose(item.label, d ? { item: d.id, name: d.name } : null);
  };
  // (WebKit says nothing of a choice by key that is the one it knew before an undo: the key itself has to tell)
  return (
    <select
      class="field"
      aria-label={item.label}
      value={chosen}
      onChange={(e) => pick(e.currentTarget)}
      onKeyUp={(e) => e.currentTarget.value !== chosen && pick(e.currentTarget)}
    >
      <option value="">{WORDS[resource].none}</option>
      {list.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
          {about(d, most)}
        </option>
      ))}
      <option value={NEW}>Import a file…</option>
    </select>
  );
}
