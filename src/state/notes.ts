// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the studio notes beside sounds and presets. Each note is stored whole under a name of its own, is the same in
// all windows, and is not written over when it could not be read.
import { type Signal, signal } from "@preact/signals";
import { fail } from "./app.ts";
import { db } from "./db.ts";

interface Form<T> {
  key: string;
  /** What it holds, for a message: "Your practice songs". */
  what: string;
  none: T;
  /** From what is stored, and to it; as it is when nothing is said. */
  read?: (stored: unknown) => T;
  write?: (v: T) => unknown;
}
const notes = new Map<string, { load(): Promise<void>; take(stored: unknown): void }>();

export class Note<T> {
  readonly now: Signal<T>;
  /** It could not be read: what is stored may be more than what is known here. */
  unread = false;
  private readonly form: Required<Form<T>>;
  // TRLC-LINKS: REQ-SND-721
  constructor(form: Form<T>) {
    this.form = { read: (v) => v as T, write: (v) => v, ...form };
    this.now = signal(form.none);
    notes.set(form.key, this);
  }
  // TRLC-LINKS: REQ-SND-666, REQ-SND-721
  async load(): Promise<void> {
    const { key, what } = this.form;
    try {
      this.take(await db.get("kv", key));
    } catch (e) {
      this.unread = true;
      fail(e, `${what} could not be read.`);
    }
  }
  /** What is stored now, by this window or by another one. */
  // TRLC-LINKS: REQ-SND-721, REQ-SND-796
  take(stored: unknown): void {
    const { none, read } = this.form;
    this.now.value = stored === undefined ? none : read(stored);
    this.unread = false;
  }
  /** Done when it is stored. */
  // TRLC-LINKS: REQ-SND-666, REQ-SND-721
  async put(v: T): Promise<void> {
    const { key, what } = this.form;
    this.now.value = v;
    if (this.unread) throw new Error(`${what} could not be read, so the change is not stored. Open the studio again.`);
    await db.put("kv", key, this.stored);
  }
  /** For a caller that does not wait. */
  // TRLC-LINKS: REQ-SND-721, REQ-SND-755
  set(v: T): void {
    void this.put(v).catch(fail);
  }
  // TRLC-LINKS: REQ-SND-669
  get stored(): unknown {
    return this.form.write(this.now.value);
  }
  // TRLC-LINKS: REQ-SND-669
  get key(): string {
    return this.form.key;
  }
  // TRLC-LINKS: REQ-SND-669
  get what(): string {
    return this.form.what;
  }
}
// TRLC-LINKS: REQ-SND-721
export async function loadNotes(): Promise<void> {
  await Promise.all([...notes.values()].map((n) => n.load()));
}
/** Another window stored one of them. */
// TRLC-LINKS: REQ-SND-796
export function takeNote(key: string, stored: unknown): void {
  notes.get(key)?.take(stored);
}
