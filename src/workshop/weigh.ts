// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What comes out of the open sound with a change in it, measured before the change is heard.

import type { SourceFile } from "../lib/bundle.ts";
import { type Compiled, compileFaust } from "../lib/faust.ts";
import { startWorker } from "../lib/startworker.ts";
import { values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import type { Change } from "./edit.ts";
import type { Measured, MeasureJob } from "./measure.ts";
import type { MeasureReply } from "./measure.worker.ts";
import measureWorker from "./measure.worker.ts?worker&url";
import { sourceWith } from "./state.ts";
import { phraseNow } from "./wires.ts";

export interface Weighed {
  c: Compiled;
  m: Measured;
}
let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, (r: MeasureReply) => void>();
// TRLC-LINKS: REQ-SND-982
export function measured(job: Omit<MeasureJob, "id">): Promise<Measured> {
  worker ??= startWorker(measureWorker);
  worker.onmessage = ({ data }: MessageEvent<MeasureReply>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  const id = ++last;
  worker.postMessage({ ...job, id });
  return new Promise((done, failed) => waiting.set(id, (r) => (r.ok ? done(r.wires[0]) : failed(new Error(r.text)))));
}
// TRLC-LINKS: REQ-SND-982
export function compiledWith(changes: Change[], files?: SourceFile[]): Promise<Compiled> {
  return compileFaust(sourceWith(changes, files), "workshop:weigh");
}
/** `turns`: knobs that the change turns. */
// TRLC-LINKS: REQ-SND-982
export async function weigh(changes: Change[], files?: SourceFile[]): Promise<Weighed> {
  const c = await compiledWith(changes, files);
  const { spec, info } = c;
  const set = valuesOf(info, values.value);
  const m = await measured({ spec, values: set, taps: { main: [], effect: [] }, phrase: phraseNow(info.cls) });
  return { c, m };
}
