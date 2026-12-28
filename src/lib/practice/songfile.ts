// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// A song file that somebody else wrote: looked through before it is read, so that a wrong or a harmful one is
// refused in words and never stops the page.
import { readSong, type Song, type SongFile } from "./song.ts";

const MOST_EVENTS = 20_000;
const MOST_BEATS = 10_000;
const LONGEST_TEXT = 300;
type Fields = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const isFields = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const text: Check = (v) => typeof v === "string" && v.length <= LONGEST_TEXT;
const place: Check = (v) => typeof v === "number" && v >= 0 && v <= MOST_BEATS;
const within =
  (from: number, to: number): Check =>
  (v) =>
    typeof v === "number" && v >= from && v <= to;
/** A list in which each item has these things in this order. */
const listOf =
  (...parts: Check[]): Check =>
  (v) =>
    Array.isArray(v) &&
    v.length <= MOST_EVENTS &&
    v.every((item) => Array.isArray(item) && item.length === parts.length && parts.every((ok, i) => ok(item[i])));
const fingerings: Check = (v) => isFields(v) && Object.values(v).every(text);
const maybe =
  (ok: Check): Check =>
  (v) =>
    v === undefined || ok(v);

const HEAD: Record<string, Check> = {
  ...{ title: text, origin: text, key: text, tempo: within(20, 400), beats: within(1, 32) },
  ...{ chords: maybe(listOf(place, text)), sections: listOf(text, place, place), fingers: fingerings },
};
const EVENTS: Record<string, Check> = {
  guitar: listOf(place, place, text),
  keys: listOf(place, place, text, text),
};
const PART: Record<string, Check> = { id: text, name: text, level: within(1, 5) };
/** The first thing that is not as it should be. */
// TRLC-LINKS: REQ-SND-654
function wrongIn(f: Fields, checks: Record<string, Check>): string | undefined {
  return Object.keys(checks).find((k) => !checks[k](f[k]));
}
// TRLC-LINKS: REQ-SND-654
function checkPart(p: unknown, i: number): void {
  const where = `Part ${i + 1}`;
  if (!isFields(p)) throw new Error(`${where} is not a part of a song.`);
  const events = new Map(Object.entries(EVENTS)).get(String(p.instrument));
  if (!events) throw new Error(`${where} is neither for "guitar" nor for "keys".`);
  const wrong = wrongIn(p, { ...PART, events });
  if (wrong) throw new Error(`${where} has no "${wrong}" that the studio can read.`);
}
// TRLC-LINKS: REQ-SND-654
function parsed(json: string): Fields {
  try {
    const f: unknown = JSON.parse(json);
    if (isFields(f)) return f;
  } catch {
    // answered below, in words for a player
  }
  throw new Error("This is not a song file of the studio.");
}
// TRLC-LINKS: REQ-SND-654
export function songOfFile(json: string): Song {
  const f = parsed(json);
  if (!Array.isArray(f.parts) || !f.parts.length) throw new Error("This file has no parts to play.");
  const wrong = wrongIn(f, HEAD);
  if (wrong) throw new Error(`The song has no "${wrong}" that the studio can read.`);
  f.parts.forEach(checkPart);
  return readSong(f as unknown as SongFile);
}
