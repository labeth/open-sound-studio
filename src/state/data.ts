// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The player's impulse responses and amp models.
import { signal } from "@preact/signals";
import { type DataItem, importData, KIND_IR, lengthOf } from "../lib/dataitem.ts";
import { percent } from "../lib/fit.ts";
import { LIMITS } from "../lib/limits.ts";
import { fail, notify } from "./app.ts";
import { db } from "./db.ts";
import { send } from "./install.ts";
import { runJob } from "./jobs.ts";
import { didDelete } from "./undo.ts";

export const dataItems = signal<DataItem[]>([]);
// TRLC-LINKS: REQ-SND-728
export function kindName(kind: number): string {
  return kind === KIND_IR ? "Impulse response" : "Amp model";
}

// TRLC-LINKS: REQ-SND-728
export async function loadData(): Promise<void> {
  dataItems.value = sorted((await db.all<DataItem>("data")).map(asNow));
}
// TRLC-LINKS: REQ-SND-728
function sorted(l: DataItem[]): DataItem[] {
  return l.sort((a, b) => a.name.localeCompare(b.name));
}
/** An impulse response that an older studio stored has the cost of that time. */
// TRLC-LINKS: REQ-SND-768
function asNow(d: DataItem): DataItem {
  return d.kind === KIND_IR ? { ...d, cycles: LIMITS.response } : d;
}
/** Also what another window stored or removed. */
// TRLC-LINKS: REQ-SND-728, REQ-SND-796
export function takeData(id: string, d: DataItem | undefined): void {
  dataItems.value = sorted([...dataItems.value.filter((x) => x.id !== id), ...(d ? [asNow(d)] : [])]);
}
// TRLC-LINKS: REQ-SND-670, REQ-SND-728
export async function addData(d: DataItem): Promise<boolean> {
  takeData(d.id, d);
  try {
    await db.put("data", d.id, d);
    return true;
  } catch (e) {
    fail(e, `${d.name} could not be stored.`);
    return false;
  }
}
// TRLC-LINKS: REQ-SND-728
function drop(d: DataItem): void {
  takeData(d.id, undefined);
  void db.del("data", d.id).catch(fail);
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-768, REQ-SND-770
export async function importDataFile(f: File): Promise<void> {
  const d = await importData(f.name, new Uint8Array(await f.arrayBuffer()));
  void addData(d);
  const length = d.samples ? `${lengthOf(d.samples)}, ` : "";
  notify(`Added ${d.name} to your ${kindName(d.kind).toLowerCase()}s: ${length}${percent(d.cycles)} of a DSP`);
}
// TRLC-LINKS: REQ-SND-664, REQ-SND-722, REQ-SND-728
export function removeData(d: DataItem): void {
  drop(d);
  /** Its id is made of its bytes: what is there is the same. */
  const there = () => dataItems.value.some((x) => x.id === d.id);
  const action = didDelete(d.name, { put: () => void addData(d), drop: () => drop(d), there, same: there });
  notify(`Deleted ${d.name}`, { action });
}
// TRLC-LINKS: REQ-SND-728, REQ-SND-731
export async function sendData(d: DataItem): Promise<void> {
  const ext = d.kind === KIND_IR ? "ohi" : "ohm";
  await runJob(d.id, `${d.name} was not added.`, (w) =>
    send({ kind: d.kind, data: d.bytes, filename: `${d.name}.${ext}` }, { title: d.name, on: w.on }),
  );
}
