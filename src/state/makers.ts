// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whose a sound is: the first maker of what came from outside, what the player has taken over, and the makers that
// the player trusts.
import { any, flag, object, oneOf, record, text } from "../lib/shape.ts";
import { fieldsOf, textOf } from "../lib/untrusted.ts";
import { fail } from "./app.ts";
import { identity } from "./identity.ts";
import type { Sound } from "./library.ts";
import { Note } from "./notes.ts";

/** Who first made a sound, as its file or its text said; nobody has checked the name. */
export interface Origin {
  title: string;
  author: string;
  signer: string | null;
  /** The player has read it, answers for it, and signs it. */
  takenOver?: true;
  /** The player agreed that the unit may run it. */
  allowed?: true;
}
/** By the id of the sound. An entry stays when the sound is deleted, for the deletion can be undone. */
export const originNotes = new Note<Readonly<Record<string, Origin>>>({
  key: "origins",
  what: "The notes on who made which sound",
  none: {},
});
export const origins = originNotes.now;
/** The name that stood on a maker's sound when the player began to trust the key, by key. */
export const makerNotes = new Note<Readonly<Record<string, string>>>({
  key: "makers",
  what: "The makers that you trust",
  none: {},
});
export const makers = makerNotes.now;

// --- the first maker ---
// TRLC-LINKS: REQ-SND-656
export function setOrigin(id: string, o: Origin): Promise<void> {
  return originNotes.put({ ...origins.value, [id]: o });
}
const LONGEST = 200; // characters of a name
/** An entry of a file; what the player once agreed to counts only when the file is the player's own. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670
export function originIn(v: unknown, own: boolean): Origin | null {
  if (!ORIGIN(v)) return null;
  const f = fieldsOf(v);
  const o: Origin = {
    title: textOf(f.title, LONGEST),
    author: textOf(f.author, LONGEST),
    signer: textOf(f.signer, LONGEST) || null,
  };
  if (own && f.takenOver === true) o.takenOver = true;
  if (own && f.allowed === true) o.allowed = true;
  return o;
}
const ORIGIN = object(
  { title: text, author: text, signer: any(text, oneOf(null)) },
  { takenOver: flag, allowed: flag },
);
/** The notes of a file are there and undamaged. Only then does a sound without a note count as the one's who saved it. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670
export const areWhole = record(ORIGIN);
/** The player agreed that the unit may run it. */
// TRLC-LINKS: REQ-SND-656
export function allowHere(s: Parameters<typeof originOf>[0]): void {
  const o = originOf(s);
  if (o) void setOrigin(s.id, { ...o, allowed: true }).catch(fail);
}
/** The player answers for it from now on, and signs it. */
// TRLC-LINKS: REQ-SND-656
export function takeOver(id: string): void {
  const o = origins.value[id];
  if (o) void setOrigin(id, { ...o, takenOver: true, allowed: true }).catch(fail);
}
/** Nobody knows whose an own sound is when the notes could not be read: then it counts as somebody else's. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-666
export function originOf(s: Pick<Sound, "id" | "origin" | "info" | "signer">): Origin | undefined {
  const { title, author } = s.info;
  const known = origins.value[s.id];
  if (s.origin === "shared") return known ?? { title, author, signer: s.signer ?? null };
  return originNotes.unread && s.origin === "mine" ? { title, author, signer: null } : known;
}
/** A sound made of another one has the same first maker, and has to be taken over and allowed anew. */
// TRLC-LINKS: REQ-SND-656
export async function descend(id: string, from: Parameters<typeof originOf>[0] | string): Promise<void> {
  const o = typeof from === "string" ? origins.value[from] : originOf(from);
  if (o && id !== (typeof from === "string" ? from : from.id))
    await setOrigin(id, { title: o.title, author: o.author, signer: o.signer });
}
/** Made by somebody else, and not taken over by the player. */
// TRLC-LINKS: REQ-SND-656
export function isForeign(s: Parameters<typeof originOf>[0]): boolean {
  const o = originOf(s);
  return o !== undefined && !o.takenOver;
}
/** The key to sign it with: only what the player made or has taken over carries the player's signature. */
// TRLC-LINKS: REQ-SND-656
export function seedFor(s: Parameters<typeof originOf>[0]): Uint8Array | null {
  return s.origin === "mine" && !isForeign(s) ? identity.value.seed : null;
}
/** "Glass Echo by A. Maker", as far as it is known. */
// TRLC-LINKS: REQ-SND-656
export function originText({ title, author }: Origin): string {
  return `${title} by ${author || "somebody who gave no name"}`;
}

// --- the makers that are trusted ---
// TRLC-LINKS: REQ-SND-659
export function trust(key: string, name: string): void {
  makerNotes.set({ ...makers.value, [key]: name });
}
// TRLC-LINKS: REQ-SND-659
export function distrust(key: string): void {
  const { [key]: _, ...rest } = makers.value;
  makerNotes.set(rest);
}
// TRLC-LINKS: REQ-SND-659
export function distrustAll(): void {
  makerNotes.set({});
}
/** The player's own key, or one that the player has chosen to trust. */
// TRLC-LINKS: REQ-SND-659
export function isKnown(key: string | null): boolean {
  return key !== null && (key === identity.value.pub || key in makers.value);
}
