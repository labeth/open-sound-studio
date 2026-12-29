// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The trial unit answers as the unit does: protocol/editor.json has requests with their answers, which the tests
// of the unit's host program ask too (open-helixlt-firmware, ohfw-app, editor/tests/shared.rs).
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { hex, Reader, sha256, Writer } from "../src/lib/bytes.ts";
import { MockUnit } from "../src/lib/mockunit.ts";
import { decodeFrame, encodeFrame, F_ERROR, T } from "../src/lib/protocol.ts";
import { readNames } from "../src/lib/records.ts";

type Field = [string, ...unknown[]];
type Step =
  | { about: string }
  | { event: keyof typeof T }
  | { ask: keyof typeof T; say: Field[]; answer?: Field[]; error?: [number, string] };
const at = (name: string) => new URL(`../${name}`, import.meta.url);
const STEPS: Step[] = JSON.parse(readFileSync(at("../open-sharc-sounds/protocol/editor.json"), "utf8"));
const FILES = ["wide", "clean_boost", "heavy"];

/** What the fields mean, for a request and for an answer. */
class Talk {
  private readonly files = new Map<string, { data: Uint8Array; sha: Uint8Array }>();
  private readonly kept = new Map<string, number>();
  // TRLC-LINKS: REQ-SND-937
  async load(): Promise<this> {
    for (const f of FILES) {
      const data = new Uint8Array(readFileSync(at(`test/files/${f}.ohx`)));
      this.files.set(f, { data, sha: await sha256(data) });
    }
    return this;
  }
  // TRLC-LINKS: REQ-SND-937
  private piece([f, from, to]: unknown[]): Uint8Array {
    const { data } = this.files.get(f as string)!;
    return data.slice(from as number, to === -1 ? data.length : (to as number));
  }
  // TRLC-LINKS: REQ-SND-937
  write(w: Writer, [kind, ...v]: Field): void {
    const [x] = v;
    const file = () => this.files.get(x as string)!;
    const ways: Record<string, () => unknown> = {
      u8: () => w.u8(x as number),
      u16: () => w.u16(x as number),
      u32: () => w.u32(x as number),
      str: () => w.str(x as string),
      preset: () => w.str(JSON.stringify(x)),
      size: () => w.u32(file().data.length),
      sha: () => w.bytes(file().sha),
      id: () => w.bytes(file().sha.subarray(0, 16)),
      data: () => w.blob(this.piece(v)),
      kept: () => w.u32(this.kept.get(x as string)!),
    };
    ways[kind]();
  }
  /** Reads a field and compares it with what the table says. */
  // TRLC-LINKS: REQ-SND-937
  check(r: Reader, [kind, ...v]: Field): void {
    const [x] = v;
    const file = () => this.files.get(x as string)!;
    const ways: Record<string, () => void> = {
      u8: () => expect(r.u8()).toBe(x),
      u16: () => expect(r.u16()).toBe(x),
      u32: () => expect(r.u32()).toBe(x),
      any: () => void r[x as "u16"](),
      preset: () => expect(JSON.parse(r.str())).toMatchObject(x as object),
      size: () => expect(r.u32()).toBe(file().data.length),
      id: () => expect(hex(r.bytes(16))).toBe(hex(file().sha.subarray(0, 16))),
      data: () => expect(r.blob()).toEqual(this.piece(v)),
      keep: () => void this.kept.set(x as string, r.u32()),
      kept: () => expect(r.u32()).toBe(this.kept.get(x as string)),
      texts: () => expect(Array.from({ length: r.u16() }, () => r.str())).toEqual(x),
      names: () => expect(readNames(r).map((p) => [p.slot, p.name])).toEqual(x),
    };
    ways[kind]();
  }
  // TRLC-LINKS: REQ-SND-937
  checkAll(payload: Uint8Array, answer: Field[]): void {
    const r = new Reader(payload);
    for (const f of answer) if (f[0] !== "rest") this.check(r, f);
    if (answer.at(-1)?.[0] !== "rest") expect(r.pos).toBe(payload.length);
  }
}
type Ask = Extract<Step, { ask: unknown }>;
type Came = ReturnType<typeof decodeFrame>[];
// TRLC-LINKS: REQ-SND-741, REQ-SND-937
async function answersTo(s: Ask, [unit, talk, came]: [MockUnit, Talk, Came], line: string): Promise<void> {
  expect(came, `${line}: nothing more came before`).toEqual([]);
  const w = new Writer();
  for (const f of s.say) talk.write(w, f);
  await unit.send(encodeFrame({ flags: 0, type: T[s.ask], seq: 1, payload: w.finish() }));
  const a = came.shift()!;
  const r = new Reader(a.payload);
  const error = a.flags & F_ERROR ? [r.u16(), r.str()] : undefined;
  expect(error, `${line}: ${s.ask}`).toEqual(s.error);
  if (s.answer) talk.checkAll(a.payload, s.answer);
}
// TRLC-LINKS: REQ-SND-741, REQ-SND-937
async function itAnswersAsTheUnitDoes(): Promise<void> {
  const talk = await new Talk().load();
  const unit = await new MockUnit(undefined, () => {}).init();
  const came: Came = [];
  unit.onFrame = (b) => came.push(decodeFrame(b));
  let about = "";
  for (const [i, s] of STEPS.entries()) {
    const line = `${about}, line ${i + 2}`;
    if ("about" in s) about = s.about;
    else if ("event" in s) expect(came.shift()?.type, `${line}: ${s.event}`).toBe(T[s.event]);
    else await answersTo(s, [unit, talk, came], line);
  }
}
test("the trial unit answers as the unit does", itAnswersAsTheUnitDoes);
