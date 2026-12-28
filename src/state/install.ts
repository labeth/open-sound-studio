// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Adding sounds and data to the unit, and taking them away.
import { computed, signal } from "@preact/signals";
import { hex, sha256 } from "../lib/bytes.ts";
import type { UploadFile } from "../lib/client.ts";
import { KIND_MODULE, type ModuleFile } from "../lib/ohx.ts";
import type { PresetName, RemoteItem } from "../lib/records.ts";
import type { Watch } from "../lib/unitbuild.ts";
import { allowSent, isAgreed, isKept } from "./allow.ts";
import { fail, go, notify } from "./app.ts";
import { isBuiltFirst, unitFile } from "./build.ts";
import { fileName } from "./files.ts";
import { runJob } from "./jobs.ts";
import type { Sound } from "./library.ts";
import { allowHere, isKnown, type Origin, originOf, trust } from "./makers.ts";
import { type Older, olderOf, useInstead } from "./newversion.ts";
import { setPlaced } from "./placed.ts";
import { items, online, refresh, unit } from "./unit.ts";

/** What the player has to agree to before a sound goes to the unit. */
export interface InstallCheck {
  sound: Sound;
  /** Null as long as it has to be built first. */
  file: ModuleFile | null;
  /** Who made it, when that is neither the player, nor the library, nor somebody the player trusts. */
  stranger: Origin | null;
  experimental: boolean;
  unfinished: boolean;
  /** The sound on the unit that it is a new version of, or can be. */
  replaces?: Older;
}
/** Several sounds can be added at once; each is asked about in turn. */
const questions = signal<InstallCheck[]>([]);
export const question = computed(() => questions.value[0] ?? null);
// TRLC-LINKS: REQ-SND-731
function ask(c: InstallCheck): void {
  questions.value = [...questions.value.filter((q) => q.sound.id !== c.sound.id), c];
}
/** Who made it, as long as the player has neither agreed to this sound nor trusts its maker. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-731
function strangerOf(s: Sound, file: ModuleFile | null): Origin | null {
  const o = originOf(s);
  if (!o || o.allowed || o.takenOver) return null;
  return file && isKnown(file.signer) ? null : o;
}
// TRLC-LINKS: REQ-SND-731
function checkOf(sound: Sound, file: ModuleFile | null, replaces?: Older): InstallCheck {
  return {
    ...{ sound, file, stranger: strangerOf(sound, file) },
    experimental: file?.header.experimental ?? false,
    unfinished: file?.header.unfinished ?? false,
    replaces,
  };
}
// TRLC-LINKS: REQ-SND-731
function hasMark(c: InstallCheck): boolean {
  return c.experimental || c.unfinished;
}
// TRLC-LINKS: REQ-SND-731
function toAsk(c: InstallCheck): boolean {
  return !!c.stranger || hasMark(c) || c.replaces?.sure === false;
}
// TRLC-LINKS: REQ-SND-731, REQ-SND-755
function connected(): boolean {
  if (!online.value) notify("No unit is connected.", { action: { label: "Connect", run: () => go("unit") } });
  return online.value;
}
/** The code of a stranger is asked about before it is built, too. */
// TRLC-LINKS: REQ-SND-061, REQ-SND-656, REQ-SND-731
export async function addToUnit(s: Sound): Promise<void> {
  if (!connected()) return;
  const first = checkOf(s, null);
  if (isBuiltFirst(s) && first.stranger) return ask(first);
  await bringIn(first);
}
/** Builds or fetches the file, asks what is still to be asked, and sends it. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-731
async function bringIn({ sound }: InstallCheck): Promise<void> {
  await runJob(sound.id, notAdded(sound.info.title), async (w) => {
    const file = await unitFile(sound, w);
    const c = checkOf(sound, file, await olderOf(sound, file));
    if (toAsk(c)) ask(c);
    else await sendSound({ ...c, file: c.file! }, w);
  });
}
// TRLC-LINKS: REQ-SND-755
function notAdded(title: string): string {
  return `${title} was not added.`;
}
/** What the player chose beside the yes. */
export interface Agreed {
  /** Later sounds with this key are not asked about. */
  trustMaker?: boolean;
  /** Not the ready program of the file, but one built here from the source that came with it. */
  fromSource?: boolean;
  /** The old version stays, and its presets play it. */
  keepBoth?: boolean;
}
// TRLC-LINKS: REQ-SND-656, REQ-SND-659
function remember({ sound, file, stranger }: InstallCheck, trustMaker?: boolean): void {
  if (stranger) allowHere(sound);
  if (trustMaker && file?.signer) trust(file.signer, sound.info.author);
}
// TRLC-LINKS: REQ-SND-656, REQ-SND-657, REQ-SND-659, REQ-SND-731, REQ-SND-941
export async function answerInstall(yes: boolean, { trustMaker, fromSource, keepBoth }: Agreed = {}): Promise<void> {
  const c = question.value;
  questions.value = questions.value.slice(1);
  if (!c || !yes) return;
  const { sound, file } = c;
  const replaces = keepBoth ? undefined : c.replaces;
  remember(c, trustMaker);
  if (fromSource || !file) return bringIn(checkOf(fromSource ? rebuilt(sound) : sound, null));
  await runJob(sound.id, notAdded(sound.info.title), (w) => sendSound({ sound, file, replaces }, w));
}
/** A received sound without the program that came with it: it is built here, with every check. */
// TRLC-LINKS: REQ-SND-657
function rebuilt(s: Sound): Sound {
  return { ...s, file: undefined, experimental: false };
}
/** What goes to the unit, and the old version whose place it takes. */
type Ready = Pick<InstallCheck, "sound" | "replaces"> & { file: ModuleFile };
// TRLC-LINKS: REQ-SND-676, REQ-SND-731, REQ-SND-941
async function sendSound({ sound, file, replaces }: Ready, w: Watch): Promise<void> {
  const { title } = sound.info;
  setPlaced(file.id, sound.id); // also when only the answer of the unit is lost
  const f = { kind: KIND_MODULE, data: file.bytes, filename: fileName(title, "ohx") };
  await send(f, { title, on: w.on, agreed: isAgreed(sound), quiet: !!replaces });
  if (!replaces) return;
  w.on("Changing presets", null);
  await useInstead(replaces, file);
}
/** Uploads a file and reads the list again. When only the last answer was lost, the item is there. */
// TRLC-LINKS: REQ-SND-731, REQ-SND-739
async function arrived(f: UploadFile, progress: (done: number) => void): Promise<string> {
  try {
    const id = await unit().upload(f, progress);
    await refresh();
    return id;
  } catch (e) {
    const id = hex((await sha256(f.data)).subarray(0, 16));
    await refresh().catch(() => {}); // the first error says more
    if (items.value.some((i) => i.id === id)) return id;
    throw e;
  }
}
/** What is sent. */
interface Sending {
  title: string;
  on: Watch["on"];
  /** The player has said yes to it, or it needs none. Without it the unit asks for itself. */
  agreed?: boolean;
  /** Something else is said when all of it is done. */
  quiet?: boolean;
}
/** Uploads a file and says so, with the way back. */
// TRLC-LINKS: REQ-SND-650, REQ-SND-731, REQ-SND-739
export async function send(f: UploadFile, { title, on, agreed, quiet }: Sending): Promise<void> {
  on("Sending", 0);
  const id = await arrived(f, (n) => on("Sending", n / f.data.length));
  if (agreed) await allowSent(f.data);
  if (quiet) return;
  const it = items.value.find((i) => i.id === id);
  const waits = it && isKept(it) ? ". It waits there until you allow it" : "";
  const back = it && (() => void removeFromUnit(it));
  notify(`Added ${title} to the unit${waits}`, { action: back && { label: "Undo", run: back } });
}

// --- removing ---
/** An item that presets use: the player decides whether it goes anyway. */
export const inUse = signal<{ item: RemoteItem; presets: PresetName[] } | null>(null);
// TRLC-LINKS: REQ-SND-732
export async function removeFromUnit(item: RemoteItem, force = false): Promise<void> {
  inUse.value = null;
  try {
    const data = await unit().readFile(item.id); // kept for undo
    const { deleted, usedBy } = await unit().deleteItem(item.id, force);
    if (!deleted) return void (inUse.value = { item, presets: usedBy });
    await refresh();
    notify(`Removed ${item.name} from the unit`, { action: { label: "Undo", run: () => void putBack(item, data) } });
  } catch (e) {
    fail(e, `${item.name} was not removed.`);
  }
}
// TRLC-LINKS: REQ-SND-650, REQ-SND-732
async function putBack(item: RemoteItem, data: Uint8Array): Promise<void> {
  const agreed = !isKept(item); // what was allowed before is so again
  await runJob(item.id, notAdded(item.name), (w) =>
    send({ kind: item.kind, data, filename: item.name }, { title: item.name, on: w.on, agreed }),
  );
}
