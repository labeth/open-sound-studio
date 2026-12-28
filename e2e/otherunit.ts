// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A unit at the other end of the simulator's address, in states that the trial unit never has:
// it holds sounds back until they are allowed, and it has files on its drive that it cannot use.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { Reader, Writer } from "../src/lib/bytes.ts";
import { type MockState, MockUnit } from "../src/lib/mockunit.ts";
import { decodeFrame, encodeFrame, F_EVENT, type Frame, T } from "../src/lib/protocol.ts";
import { type RefusedFile, readItem, writeItem } from "../src/lib/records.ts";
import { BOOST } from "./helpers.ts";

export interface OtherUnit {
  /** Why it does not use a sound: nobody has said yes to the one that it has from elsewhere, or it stopped while the
   * one that arrives was playing. */
  holds?: "waiting" | "held";
  refused?: RefusedFile[];
  /** It takes everything and says nothing. */
  silent?: boolean;
  /** What it reports of itself when it is connected. */
  trouble?: string;
}
/** The answer with the sounds held back that nobody has allowed. */
// TRLC-LINKS: REQ-SND-733
function heldBack(payload: Uint8Array): Uint8Array {
  const r = new Reader(payload);
  const [total, n] = [r.u16(), r.u16()];
  const w = new Writer().u16(total).u16(n);
  for (const it of Array.from({ length: n }, () => readItem(r)))
    writeItem(w, { ...it, sound: it.sound && { ...it.sound, held: true, waiting: false } });
  return w.finish();
}
// TRLC-LINKS: REQ-SND-733
function refusedFiles(l: RefusedFile[]): Uint8Array {
  return l.reduce((w, f) => w.str(f.file).str(f.reason), new Writer().u16(l.length)).finish();
}
/** Answers at the bridge's address in place of the simulator. */
// TRLC-LINKS: REQ-SND-733, REQ-SND-738
export async function answerAsUnit(page: Page, { holds, refused = [], silent, trouble }: OtherUnit): Promise<void> {
  if (silent) return page.routeWebSocket(/\/ohep$/, () => {});
  const files: MockState["files"] = holds === "waiting" ? { boost: new Uint8Array(readFileSync(BOOST)) } : {};
  const unit = await new MockUnit({ files, presets: {}, slot: 0, live: null, allowed: [] }, () => {}).init();
  let held = holds === "held";
  const changes: Partial<Record<number, (f: Frame) => Uint8Array>> = {
    [T.LIBRARY_LIST]: (f) => (held ? heldBack(f.payload) : f.payload),
    [T.LIBRARY_REFUSED]: () => refusedFiles(refused),
    [T.ITEM_ALLOW]: (f) => (held ? Uint8Array.of(1, 1) : f.payload),
  };
  await page.routeWebSocket(/\/ohep$/, (socket) => {
    unit.onFrame = (b) => {
      const f = decodeFrame(b, b.length);
      socket.send(Buffer.from(encodeFrame({ ...f, payload: changes[f.type]?.(f) ?? f.payload })));
    };
    socket.onMessage(async (m) => {
      const b = new Uint8Array(Buffer.from(m));
      if (isYesAfterAll(b)) held = false;
      await unit.send(b);
      if (trouble && decodeFrame(b, b.length).type === T.METER_SUBSCRIBE)
        socket.send(Buffer.from(encodeFrame({ flags: F_EVENT, type: T.TROUBLE, seq: 0, payload: told(trouble) })));
    });
  });
}
/** The player knows that the sound was held back, and says yes. */
// TRLC-LINKS: REQ-SND-651
function isYesAfterAll(b: Uint8Array): boolean {
  const { type, payload } = decodeFrame(b, b.length);
  return type === T.ITEM_ALLOW && payload[16] === 1;
}
// TRLC-LINKS: REQ-SND-733
function told(message: string): Uint8Array {
  return new Writer().u8(3).bytes(new Uint8Array(2)).str(message).finish();
}
