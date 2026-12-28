// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Who makes the sounds here: a name and a signing key.
import { signal } from "@preact/signals";
import { fromHex, hex } from "../lib/bytes.ts";
import { publicKey } from "../lib/ohx.ts";
import { fail, notify } from "./app.ts";
import { db } from "./db.ts";

export interface Identity {
  author: string;
  seed: Uint8Array | null;
  pub: string | null;
}
export const identity = signal<Identity>({ author: "", seed: null, pub: null });

/** What is stored could not be read, so nothing is stored in its place. */
export const unread = signal(false);
/** The key that waits for a yes, to take the place of the one in use. */
export const coming = signal<Uint8Array | null>(null);

// TRLC-LINKS: REQ-SND-666, REQ-SND-725
export async function loadIdentity(): Promise<void> {
  try {
    identity.value = (await db.get<Identity>("kv", "identity")) ?? identity.value;
  } catch (e) {
    unread.value = true;
    fail(e, "Your name and key could not be read.");
  }
}
/** Another window changed the name or the key. */
// TRLC-LINKS: REQ-SND-796
export function takeIdentity(key: string, v: unknown): void {
  if (key === "identity") identity.value = v as Identity;
}
// TRLC-LINKS: REQ-SND-666, REQ-SND-725
export function saveIdentity(i: Partial<Identity>): void {
  identity.value = { ...identity.value, ...i };
  if (unread.value) return;
  void db.put("kv", "identity", identity.value).catch((e) => fail(e, "Your name and key could not be stored."));
}
// TRLC-LINKS: REQ-SND-725
export async function useSeed(seed: Uint8Array): Promise<void> {
  return saveIdentity({ seed, pub: await publicKey(seed) });
}
/** Takes the key from a file that "Save a copy" wrote. */
// TRLC-LINKS: REQ-SND-725
export async function useKeyFile(f: File): Promise<void> {
  const text = (await f.text()).trim();
  if (!/^[0-9a-f]{64}$/i.test(text)) return fail(new Error(`${f.name} is not a studio key.`));
  await offerKey(fromHex(text));
}
/** The key in use is replaced only when the user says so. */
// TRLC-LINKS: REQ-SND-665
export async function offerKey(seed: Uint8Array): Promise<void> {
  const now = identity.value.seed;
  if (!now) await useSeed(seed);
  else if (hex(now) === hex(seed)) notify("This is the key that you have already.");
  else coming.value = seed;
}
// TRLC-LINKS: REQ-SND-665
export async function answerKey(yes: boolean): Promise<void> {
  const seed = coming.value;
  coming.value = null;
  if (yes && seed) await useSeed(seed);
}
