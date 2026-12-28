// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the engine was told and still holds, so that an engine on a new audio device goes on with the same.
import type { ToEngine } from "./messages.ts";

/** Messages with the same key take the place of each other. */
// TRLC-LINKS: REQ-SND-786
function keyOf(m: ToEngine): string {
  if (m.m === "chain") return `chain ${m.side}`;
  if (m.m === "param") return `side ${m.side} param ${m.node} ${m.i}`;
  if (m.m === "on") return `side ${m.side} on ${m.node}`;
  return m.m;
}
export class EngineMemory {
  private readonly kept = new Map<string, ToEngine>();

  /** A note is over when it is told; a new chain brings its own values. */
  // TRLC-LINKS: REQ-SND-786
  keep(m: ToEngine): void {
    if (m.m === "note") return;
    if (m.m === "chain") this.forget(`side ${m.side} `);
    this.kept.delete(keyOf(m)); // (the order is that of the last time)
    this.kept.set(keyOf(m), m);
  }
  // TRLC-LINKS: REQ-SND-786
  private forget(start: string): void {
    for (const k of [...this.kept.keys()].filter((x) => x.startsWith(start))) this.kept.delete(k);
  }
  /** The chains as they are now, with their values. */
  // TRLC-LINKS: REQ-SND-789
  chains(): ToEngine[] {
    return this.all().filter(({ m }) => m === "chain" || m === "param" || m === "on");
  }
  // TRLC-LINKS: REQ-SND-786
  all(): ToEngine[] {
    return [...this.kept.values()];
  }
}
