// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A unit made of memory: the device side of the protocol, for trying everything without hardware. It answers as the
// unit's host program does, in the same words: both are tested with ../../../open-sharc-sounds/protocol/editor.json.
import { fromHex, hex, Reader, sha256, Writer } from "./bytes.ts";
import type { Transport } from "./client.ts";
import { magicOf } from "./container.ts";
import { checkedItem, KIND_IR, KIND_MODEL } from "./dataitem.ts";
import { fit, ioOf, itemsNeed, memoryOf, type Need, permille, type Resource, takesMean } from "./fit.ts";
import { KIND_MODULE, type ModuleFile, readModule } from "./ohx.ts";
import { LONGEST_NAME, PARTS, type Part } from "./preset.ts";
import type { PresetFile } from "./presetfile.ts";
import { decodeFrame, E, encodeFrame, F_ERROR, F_EVENT, F_RESPONSE, T } from "./protocol.ts";
import {
  EDITED,
  flagsOf,
  type Load,
  type PresetName,
  type RemoteItem,
  type RemoteSound,
  remoteSize,
  writeItem,
  writeLoad,
  writeNames,
} from "./records.ts";
import { MOST_VALUES, tooManyValues } from "./snapvalues.ts";

/** As the unit: 128 presets, 1 MiB a file, and in all what its volume of 255 MiB has for files (docs/usb-drive.md). */
const SLOTS = 128;
const MAX_FILE = 1024 * 1024;
const MAX_ITEMS = 256;
const TOTAL = 129_536 * 2048;
const SECTOR = 4096;
const CHUNK = 16384;
/** The longest frame that the unit takes and sends. */
const MAX_FRAME = 20480;
const AROUND = 20;
const LIST_MAX = 60;
/** Bytes per second of the simulated link, so that progress can be seen. */
const SPEED = 2_000_000;
/** What the unit says when the sounds have too much of something. */
const TOO_MUCH: Record<Resource, string> = {
  time: "Too much processor time",
  code: "Too much program memory",
  memory: "Too much sound memory",
  models: "Too many neural models",
  responses: "Too many impulse responses",
};
const NEW_PRESET = JSON.stringify({ v: 1, name: "New Preset", tempo: 120, parts: {} });

class Refuse extends Error {
  readonly code: number;
  // TRLC-LINKS: REQ-SND-741
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}
export interface MockState {
  files: Record<string, Uint8Array>;
  presets: Record<number, string>;
  slot: number;
  /** The preset that plays, when it differs from the stored one. */
  live: string | null;
  /** The items that the player has said yes to. The others wait. */
  allowed: string[];
  /** The player has changed what plays since it was stored. */
  edited?: boolean;
}
interface Upload {
  id: number;
  kind: number;
  sha: string;
  filename: string;
  data: Uint8Array;
  got: number;
}
type Answer = (r: Reader, w: Writer) => Writer | Promise<Writer>;

export class MockUnit implements Transport {
  readonly name = "Trial unit";
  onFrame: (f: Uint8Array) => void = () => {};
  onClose: () => void = () => {};
  private readonly items = new Map<string, RemoteItem>();
  private readonly state: MockState;
  private readonly save: (s: MockState) => void;
  /** The library has changed and the client was not told yet. */
  private changed = false;
  private up: Upload | null = null;
  private nextUp = 1;
  private meter: ReturnType<typeof setInterval> | undefined;

  // TRLC-LINKS: REQ-SND-741
  constructor(state: MockState | undefined, save: (s: MockState) => void) {
    this.state = { files: {}, presets: {}, slot: 0, live: null, allowed: [], ...state };
    this.save = save;
  }
  /** Reads the stored files; one that is damaged is left out. */
  // TRLC-LINKS: REQ-SND-741
  async init(): Promise<this> {
    for (const b of Object.values(this.state.files)) {
      const it = await describe(b).catch(() => null);
      if (it) this.items.set(it.id, it);
    }
    return this;
  }

  // --- link ---
  // TRLC-LINKS: REQ-SND-741
  async send(frame: Uint8Array): Promise<void> {
    if (frame.length > MAX_FRAME) return; // no answer, as for a damaged one
    const f = decodeFrame(frame);
    const reply = (flags: number, payload: Uint8Array) =>
      this.onFrame(encodeFrame({ flags: F_RESPONSE | flags, type: f.type, seq: f.seq, payload }));
    try {
      const answer = this.answers[f.type];
      if (!answer) throw new Refuse(E.UNKNOWN_TYPE, "The unit does not know this message");
      const said = (await answer(new Reader(f.payload), new Writer())).finish();
      if (said.length + AROUND > MAX_FRAME) throw new Refuse(E.NOT_SUPPORTED, "Too long for one message");
      reply(0, said);
    } catch (e) {
      reply(
        F_ERROR,
        new Writer()
          .u16(e instanceof Refuse ? e.code : E.BAD_PAYLOAD)
          .str(e instanceof Refuse ? e.message : "The message is damaged")
          .finish(),
      );
    }
    this.tell();
  }
  /** The library is not what the client has listed. */
  // TRLC-LINKS: REQ-SND-937
  private tell(): void {
    if (this.changed)
      this.onFrame(encodeFrame({ flags: F_EVENT, type: T.LIBRARY_CHANGED, seq: 0, payload: new Uint8Array() }));
    this.changed = false;
  }
  // TRLC-LINKS: REQ-SND-734
  async close(): Promise<void> {
    clearInterval(this.meter);
    this.onClose();
  }

  private readonly answers: Record<number, Answer> = {
    [T.HELLO]: (_, w) =>
      w.u16(1).u32(20480).str("Trial unit").str("simulated").str("0").u32(15).u8(2).u32(1).u16(MAX_ITEMS),
    [T.PING]: (r, w) => w.blob(r.blob()),
    [T.LIBRARY_LIST]: (r, w) => this.list(r.u16(), w),
    [T.ITEM_READ]: (r, w) => {
      const b = this.state.files[this.item(r).id];
      const at = r.u32();
      return w.u32(b.length).blob(b.subarray(at, at + Math.min(CHUNK, r.u32())));
    },
    // Damaged files do not come this far: it has no drive that others write to.
    [T.LIBRARY_REFUSED]: (_, w) => w.u16(0),
    [T.ITEM_ALLOW]: (r, w) => {
      const it = this.item(r);
      r.u8(); // `again`: no sound stops this unit
      this.keep({ allowed: [...new Set([...this.state.allowed, it.id])] });
      return w.u8(0).u8(0);
    },
    [T.ITEM_DELETE]: (r, w) => this.remove(this.item(r), r.u8() === 1, w),
    [T.UPLOAD_BEGIN]: (r, w) => this.begin(r, w),
    [T.UPLOAD_DATA]: (r, w) => this.data(r, w),
    [T.UPLOAD_END]: (r, w) => this.end(r, w),
    [T.UPLOAD_ABORT]: (r, w) => {
      if (this.up?.id === r.u32()) this.up = null;
      return w;
    },
    [T.PRESET_LIST]: (_, w) => writeNames(w.u16(this.state.slot).u8(this.isEdited() ? 1 : 0), this.names()),
    [T.PRESET_GET]: (r, w) => {
      const n = r.u16();
      return w.str(n === EDITED ? this.playing() : this.stored(n));
    },
    [T.PRESET_PUT]: (r, w) => {
      const slot = this.slot(r);
      const json = JSON.stringify(presetIn(r.str()));
      const l = this.load(json);
      this.change({ ...this.state.presets, [slot]: json });
      if (slot === this.state.slot) this.came(json, l.ok);
      return writeLoad(w, l);
    },
    [T.PRESET_LIVE]: (r, w) => {
      const json = JSON.stringify(presetIn(r.str()));
      const l = this.fits(json);
      this.keep({ live: json, edited: true });
      return writeLoad(w, l);
    },
    [T.PRESET_SELECT]: (r, w) => {
      const slot = this.slot(r);
      const json = JSON.stringify(presetIn(this.stored(slot)));
      const l = this.fits(json);
      this.keep({ slot, live: json, edited: false });
      return writeLoad(w, l);
    },
    [T.PRESET_DELETE]: (r, w) => {
      const slot = this.slot(r);
      this.change(Object.fromEntries(Object.entries(this.state.presets).filter(([n]) => Number(n) !== slot)));
      if (slot === this.state.slot) this.keep({ edited: true });
      return w;
    },
    [T.METER_SUBSCRIBE]: (r, w) => {
      const ms = r.u16();
      clearInterval(this.meter);
      this.meter = ms ? setInterval(() => this.sendMeter(), ms) : undefined;
      return w;
    },
  };
  // TRLC-LINKS: REQ-SND-741
  private keep(s: Partial<MockState>): void {
    Object.assign(this.state, s);
    this.save(this.state);
  }
  /** What is stored changes; what plays goes on. */
  // TRLC-LINKS: REQ-SND-937
  private change(presets: MockState["presets"]): void {
    this.keep({ live: this.playing(), edited: this.isEdited(), presets });
  }
  /** This was stored in the place of the preset that plays: it plays now, unless that one has unsaved changes. */
  // TRLC-LINKS: REQ-SND-937
  private came(json: string, isPlayable: boolean): void {
    if (isSamePreset(json, this.playing())) this.keep({ edited: false });
    else if (isPlayable && !this.isEdited()) this.keep({ live: json });
  }
  // TRLC-LINKS: REQ-SND-937
  private isEdited(): boolean {
    return this.state.edited ?? this.state.live !== null;
  }

  // --- library ---
  // TRLC-LINKS: REQ-SND-741
  private list(from: number, w: Writer): Writer {
    const title = (i: RemoteItem) => i.name.toLowerCase();
    const all = [...this.items.values()].sort((a, b) => (title(a) < title(b) ? -1 : Number(title(a) > title(b))));
    const part = all.slice(from, from + LIST_MAX);
    w.u16(all.length).u16(part.length);
    for (const it of part) writeItem(w, { ...it, ...this.waits(it), uses: this.usedBy(it).length });
    return w;
  }
  /** Nobody's key is trusted here, so each sound waits for a yes. */
  // TRLC-LINKS: REQ-SND-650, REQ-SND-741
  private waits({ id, sound }: RemoteItem): Pick<RemoteItem, "sound"> {
    return { sound: sound && { ...sound, waiting: !this.state.allowed.includes(id) } };
  }
  // TRLC-LINKS: REQ-SND-741
  private item(r: Reader): RemoteItem {
    const it = this.items.get(hex(r.bytes(16)));
    if (!it) throw new Refuse(E.NO_SUCH, "This item is not on the unit");
    return it;
  }
  /** Presets that name the item; the one that plays counts too, as the edited one when it is not stored with it. */
  // TRLC-LINKS: REQ-SND-732, REQ-SND-741, REQ-SND-937
  private usedBy({ id }: RemoteItem): PresetName[] {
    const uses = (json: string) =>
      blocksIn(json).some((b) => [b.item, ...(b.data ?? []).map((d) => d.item)].includes(id));
    const all = this.names().filter(({ slot }) => uses(this.stored(slot)));
    const now = this.playing();
    if (all.some((p) => p.slot === this.state.slot) || !uses(now)) return all;
    return [...all, { slot: EDITED, name: nameIn(now) }];
  }
  // TRLC-LINKS: REQ-SND-732, REQ-SND-741
  private remove(it: RemoteItem, force: boolean, w: Writer): Writer {
    const used = this.usedBy(it);
    const go = force || !used.length;
    if (go) {
      this.forget(it.id);
      this.save(this.state);
    }
    return writeNames(w.u8(go ? 1 : 0), used);
  }
  // TRLC-LINKS: REQ-SND-741
  private forget(id: string): void {
    this.items.delete(id);
    this.changed = true;
    delete this.state.files[id];
    this.state.allowed = this.state.allowed.filter((x) => x !== id);
  }

  // --- upload ---
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  private begin(r: Reader, w: Writer): Writer {
    const kind = r.u8();
    const size = r.u32();
    if (![KIND_MODULE, KIND_IR, KIND_MODEL].includes(kind))
      throw new Refuse(E.NOT_SUPPORTED, "The unit does not take files of this kind");
    const [sha, filename] = [hex(r.bytes(32)), r.str()];
    if (this.items.size >= MAX_ITEMS) throw new Refuse(E.STORAGE_FULL, "The library is full: remove something");
    const same = (u: Upload) =>
      [u.kind, u.data.length, u.sha, u.filename].join() === [kind, size, sha, filename].join();
    this.up = this.up && same(this.up) ? this.up : this.opened({ kind, sha, filename }, size);
    return w.u32(this.up.id).u32(CHUNK);
  }
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  private opened(what: Pick<Upload, "kind" | "sha" | "filename">, size: number): Upload {
    this.up = null; // a new upload takes the place of an open one
    if (!size || size > MAX_FILE) throw new Refuse(E.BAD_PAYLOAD, "The file is empty or above 1 MB");
    if (this.used() + size > TOTAL) throw new Refuse(E.STORAGE_FULL, "The unit is full: remove something");
    return { ...what, id: this.nextUp++, data: new Uint8Array(size), got: 0 };
  }
  // TRLC-LINKS: REQ-SND-741
  private used(): number {
    return [...this.items.values()].reduce((a, i) => a + Math.ceil(i.size / SECTOR) * SECTOR, 0);
  }
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  private transfer(r: Reader): Upload {
    if (this.up?.id !== r.u32() || !this.up) throw new Refuse(E.TRANSFER, "This transfer is not open");
    return this.up;
  }
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  private async data(r: Reader, w: Writer): Promise<Writer> {
    const u = this.transfer(r);
    const at = r.u32();
    const d = r.blob();
    if (at > u.got || at + d.length > u.data.length || d.length > CHUNK)
      throw new Refuse(E.TRANSFER, "The data came in the wrong order");
    u.data.set(d, at);
    u.got = Math.max(u.got, at + d.length);
    await new Promise((ok) => setTimeout(ok, (1000 * d.length) / SPEED));
    return w.u32(u.got);
  }
  // TRLC-LINKS: REQ-SND-739, REQ-SND-741
  private async end(r: Reader, w: Writer): Promise<Writer> {
    const u = this.transfer(r);
    if (u.got !== u.data.length) throw new Refuse(E.TRANSFER, "The file is not complete");
    this.up = null;
    if (hex(await sha256(u.data)) !== u.sha) throw new Refuse(E.VERIFY_FAILED, "The file was damaged on the way");
    const it = await describe(u.data).catch((e: Error) => {
      throw new Refuse(E.VERIFY_FAILED, `Damaged file: ${e.message}`);
    });
    if (it.kind !== u.kind) throw new Refuse(E.VERIFY_FAILED, "Damaged file: another kind than announced");
    this.changed ||= !this.items.has(it.id);
    this.items.set(it.id, it);
    this.state.files[it.id] = u.data;
    this.save(this.state);
    return w.u16(flagsOf({ ...it, ...this.waits(it) })).bytes(fromHex(it.id));
  }

  // --- presets ---
  // TRLC-LINKS: REQ-SND-741
  private names(): PresetName[] {
    return Object.entries(this.state.presets).map(([slot, json]) => ({
      slot: Number(slot),
      name: nameIn(json),
    }));
  }
  // TRLC-LINKS: REQ-SND-741
  private slot(r: Reader): number {
    const n = r.u16();
    if (n >= SLOTS) throw new Refuse(E.NO_SUCH, "There is no such preset");
    return n;
  }
  // TRLC-LINKS: REQ-SND-741
  private stored(slot: number): string {
    const json = this.state.presets[slot];
    if (!json) throw new Refuse(E.NO_SUCH, "This place is empty");
    return json;
  }
  // TRLC-LINKS: REQ-SND-741
  private playing(): string {
    return this.state.live ?? this.state.presets[this.state.slot] ?? NEW_PRESET;
  }
  /** Places the sounds on the two DSPs, as the unit does, and says what is wrong. */
  // TRLC-LINKS: REQ-SND-741
  private load(json: string): Load & { ok: boolean } {
    const wanted = blocksIn(json);
    const need = (b: BlockFile, i: number): Need => ({
      key: String(i),
      cycles: this.find(b)?.sound?.cycles ?? 0,
      absent: !this.plays(b),
      module: b.module,
      memory: memoryOf(this.find(b)?.sound),
      size: remoteSize(this.find(b)?.sound),
      io: ioOf(this.find(b)?.sound),
      ...this.itemsOf(b),
    });
    const { used, ok, over } = fit(PARTS.map((part) => blocksIn(json, part).map(need)));
    const silent = wanted.filter((b) => !this.plays(b)).map((b) => `${b.module}: ${this.whyNot(b)}`);
    const problems = [...new Set(silent)];
    return {
      ok,
      dsp: ok ? permille(used) : [0, 0],
      problems: over ? [...problems, tooMuch(over, Math.max(...used))] : problems,
    };
  }
  // TRLC-LINKS: REQ-SND-741, REQ-SND-768
  private itemsOf(b: BlockFile): Pick<Need, "items" | "single"> {
    const items = itemsNeed((b.data ?? []).map((d) => this.items.get(d.item)));
    const takes = { model: items.models > 0, stereo: b.stereo === true };
    return { items, single: takesMean(this.find(b)?.sound?.cls, takes) };
  }
  // TRLC-LINKS: REQ-SND-741
  private find(b: BlockFile): RemoteItem | undefined {
    const it = this.items.get(b.item ?? "");
    return it?.sound && it;
  }
  /** A sound without a yes stays silent. */
  // TRLC-LINKS: REQ-SND-650, REQ-SND-937
  private plays(b: BlockFile): boolean {
    return this.state.allowed.includes(this.find(b)?.id ?? "");
  }
  // TRLC-LINKS: REQ-SND-650, REQ-SND-937
  private whyNot(b: BlockFile): string {
    const it = this.find(b);
    if (!it) return "Not in the library";
    return it.sound?.signed ? "Unknown maker: allow it first" : "Not signed: allow it first";
  }
  // TRLC-LINKS: REQ-SND-741, REQ-SND-748
  private fits(json: string): Load {
    const l = this.load(json);
    if (!l.ok) throw new Refuse(E.OVERLOAD, l.problems.at(-1)!);
    return l;
  }
  // TRLC-LINKS: REQ-SND-733, REQ-SND-741
  private sendMeter(): void {
    const [a, b] = this.load(this.playing()).dsp;
    this.onFrame(
      encodeFrame({
        flags: F_EVENT,
        type: T.METER,
        seq: 0,
        payload: new Writer().u16(a).u16(a).u16(b).u16(b).u16(0).finish(),
      }),
    );
  }
}

type BlockFile = NonNullable<NonNullable<PresetFile["parts"]["guitar"]>["blocks"]>[number];
// TRLC-LINKS: REQ-SND-741
function blocksIn(json: string, part?: Part): BlockFile[] {
  const { parts } = JSON.parse(json) as PresetFile;
  return (part ? [parts[part]] : Object.values(parts)).flatMap((q) => q?.blocks ?? []);
}
const nameIn = (json: string) => (JSON.parse(json) as PresetFile).name ?? "Untitled";
/** A text from the client that is a preset, or the reason why the unit does not take it. */
// TRLC-LINKS: REQ-SND-937
function presetIn(json: string): PresetFile {
  const p = parsed(json);
  if (p?.v !== 1 || !p.parts) throw new Refuse(E.BAD_PAYLOAD, "This is not a preset");
  if (tooManyValues(p)) throw new Refuse(E.BAD_PAYLOAD, `The snapshots change more than ${MOST_VALUES} values`);
  return { ...(p as PresetFile), name: [...(p.name || "Untitled")].slice(0, LONGEST_NAME).join("") };
}
// TRLC-LINKS: REQ-SND-937
function parsed(json: string): Partial<PresetFile> | null {
  try {
    return JSON.parse(json);
  } catch {
    throw new Refuse(E.BAD_PAYLOAD, "This is not JSON");
  }
}
/** The same but for the snapshot that is chosen. */
// TRLC-LINKS: REQ-SND-937
function isSamePreset(...both: [string, string]): boolean {
  const [a, b] = both.map((json) => JSON.stringify({ ...parsed(json), snapshot: undefined }));
  return a === b;
}
// TRLC-LINKS: REQ-SND-937
function tooMuch(over: Resource, used: number): string {
  return `${TOO_MUCH[over]} (${Math.ceil(100 * used)} %): remove a sound`;
}
/** What the unit's list says about a file, after reading it with every check. */
// TRLC-LINKS: REQ-SND-741
async function describe(b: Uint8Array): Promise<RemoteItem> {
  if (magicOf(b) !== "OHSX") {
    const { id, kind, name, cycles } = await checkedItem(b);
    return { id, kind, cycles, size: b.length, name, redistributable: false, uses: 0 };
  }
  const m = await readModule(b);
  return {
    id: m.id,
    kind: KIND_MODULE,
    size: b.length,
    redistributable: m.licence.redistributable,
    name: m.licence.title || m.ui.name,
    uses: 0,
    sound: soundOf(m),
  };
}
// TRLC-LINKS: REQ-SND-741
function soundOf(m: ModuleFile): RemoteSound {
  const { nIn, nOut, cls, events, emits, codeWords48, stateInt, stateExt, cycles, cyclesBound } = m.header;
  const { module = "", version = "" } = m.meta;
  return {
    module,
    version,
    cls,
    nIn,
    nOut,
    nParams: m.params.length,
    events,
    emits,
    codeWords48,
    stateInt,
    stateExt,
    cycles: Math.max(cycles, cyclesBound),
    experimental: m.header.experimental,
    unfinished: m.header.unfinished,
    signed: m.signer !== null,
    waiting: false,
    held: false,
    namesake: false,
    large: m.header.size === "large",
    wholeUnit: m.header.size === "unit",
    hasSource: m.source !== null,
  };
}
