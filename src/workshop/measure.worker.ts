// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Measures the wires away from the page, so that nothing waits for it.
import { closeNetwork } from "../lib/closed.ts";
import { type Measured, type MeasureJob, measure } from "./measure.ts";

export type MeasureReply = { id: number } & ({ ok: true; wires: Measured[] } | { ok: false; text: string });
// TRLC-LINKS: REQ-SND-967
function answer(job: MeasureJob): MeasureReply {
  try {
    return { id: job.id, ok: true, wires: measure(job) };
  } catch (x) {
    return { id: job.id, ok: false, text: x instanceof Error ? x.message : String(x) };
  }
}
closeNetwork();
self.onmessage = (e: MessageEvent<MeasureJob>) => self.postMessage(answer(e.data));
