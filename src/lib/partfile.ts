// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// A part of the player's own as a file. It may come from anybody: nothing in it is believed that can be looked up, and
// nothing is taken over that could reach outside of it.
import { GIFTS, type KeyGift } from "../workshop/keys.ts";
import { lex, SyntaxFault, type Token } from "../workshop/lexer.ts";
import type { OwnPart } from "../workshop/ownpart.ts";
import { parse } from "../workshop/parse.ts";
import { meaningsOf } from "../workshop/scopes.ts";
import { BORROWED, type Ends } from "../workshop/shelf.ts";
import { type Definition, definitionsOf, everyPart } from "../workshop/tree.ts";
import { parseBundle, type SourceFile, writeBundle } from "./bundle.ts";
import { CompileError, compileFaust } from "./faust.ts";
import { FAUST_FILES } from "./faustnames.ts";
import { fieldsOf } from "./untrusted.ts";

export const PART_EXT = "part.json";
const KIND = "sound-studio-part";
/** What a part may be at most: in letters, but for `files`, which counts files. */
export const MOST = { title: 48, says: 400, author: 80, license: 60, text: 60_000, file: 200_000, files: 8 } as const;
export const LARGEST = 1_000_000; // bytes

/** Why a part is not taken, for the player. */
export class Unfit extends Error {}
export type Texts = Pick<OwnPart, "title" | "says" | "author" | "license" | "text" | "files">;
export type ReadPart = { ok: true; part: OwnPart } | { ok: false; why: string };

// --- writing ---
// TRLC-LINKS: REQ-SND-990
export function partFile({ title, says, author, license, text, files }: Texts): Blob {
  const it = { kind: KIND, v: 1, title, says, author, license, text, files };
  return new Blob([`${JSON.stringify(it, null, 1)}\n`], { type: "application/json" });
}

// --- what a text may say ---
const REACHES = new Set(["ffunction", "fconstant", "fvariable", "soundfile"]);
const NAMES_FILE = new Set(["import", "library", "component"]);
const PLAIN = /^[A-Za-z0-9_-][A-Za-z0-9_-]*\.(?:lib|dsp)$/;
/** The file that the word at this place names. */
// TRLC-LINKS: REQ-SND-991
function fileAt(words: Token[], i: number): string {
  const [open, name, close] = words.slice(i + 1, i + 4);
  const plain = open?.text === "(" && name?.kind === "string" && close?.text === ")";
  const file = plain ? name.text.slice(1, -1) : "";
  if (!PLAIN.test(file)) throw new Unfit("It names a file in a way that the studio does not allow.");
  return file;
}
/** The files that a text names. It does not reach out of Faust in any other way. */
// TRLC-LINKS: REQ-SND-991
export function filesNamed(text: string): string[] {
  // (Faust reads the formulas in such notes as a program, and `lex` reads past them)
  if (text.includes("<mdoc>")) throw new Unfit("It holds notes for a printed page (<mdoc>). A part cannot have them.");
  const words = lex(text);
  const names = words.map((w) => (w.kind === "name" ? w.text : ""));
  const reaches = names.find((n) => REACHES.has(n));
  if (reaches) throw new Unfit(`It uses ${reaches}, which reaches out of the sound. A part cannot do that.`);
  return names.flatMap((n, i) => (NAMES_FILE.has(n) ? [fileAt(words, i)] : []));
}
/** The one definition of a part. */
// TRLC-LINKS: REQ-SND-991
function definitionIn(text: string): Definition {
  const { body } = parse(text);
  const [d] = definitionsOf(body);
  if (body.length !== 1 || d?.name !== BORROWED || d.params.length)
    throw new Unfit(`Its program is not one definition with the name ${BORROWED}.`);
  if (/^\/\/@file /m.test(text)) throw new Unfit("Its program holds files where none belong.");
  return d;
}
/** What it uses of the key: names that nothing in it defines. */
// TRLC-LINKS: REQ-SND-991
export function keysOf(text: string): KeyGift[] {
  const program = parse(text);
  const { of } = meaningsOf(program);
  const all = definitionsOf(program.body).flatMap((d) => everyPart(d.body));
  const free = new Set(all.map((x) => (x.t === "name" && !of.has(x) ? x.text : "")));
  return GIFTS.filter((g) => free.has(g));
}

// --- what a file may say ---
/** Letters that change how the text around them is read, and those that nobody sees. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
// TRLC-LINKS: REQ-SND-991
function line(v: unknown, what: string, most: number): string {
  if (typeof v !== "string") throw new Unfit(`Its ${what} is missing.`);
  const text = v.trim();
  if (text.length > most) throw new Unfit(`Its ${what} is too long: at most ${most} letters.`);
  if (UNSEEN.test(text)) throw new Unfit(`Its ${what} holds letters that cannot be seen.`);
  return text;
}
// TRLC-LINKS: REQ-SND-991
function program(v: unknown, what: string, most: number): string {
  if (typeof v !== "string" || !v.trim()) throw new Unfit(`${what} is empty.`);
  if (v.length > most) throw new Unfit(`${what} is too long: at most ${most} letters.`);
  return v;
}
/** The shared files of the sound library: a part can name them, and cannot bring another one of that name. */
type Shared = ReadonlySet<string>;
// TRLC-LINKS: REQ-SND-991
function fileIn(v: unknown, shared: Shared): SourceFile {
  const f = fieldsOf(v);
  const name = line(f.name, "file's name", 64);
  if (!PLAIN.test(name)) throw new Unfit(`“${name}” is not the name of a file that a part can bring.`);
  // (in some folders of a computer a name in capitals is the same one)
  if ([...FAUST_FILES, ...shared].some((n) => n.toLowerCase() === name.toLowerCase()))
    throw new Unfit(`It brings another ${name} than the studio has.`);
  const text = program(f.text, `Its file ${name}`, MOST.file);
  if (/^\/\/@file /m.test(text)) throw new Unfit(`Its file ${name} holds files where none belong.`);
  return { name, text };
}
// TRLC-LINKS: REQ-SND-991
function filesIn(v: unknown, shared: Shared): SourceFile[] {
  if (!Array.isArray(v)) throw new Unfit("Its list of files is missing.");
  if (v.length > MOST.files) throw new Unfit(`It brings too many files: at most ${MOST.files}.`);
  const all = v.map((f) => fileIn(f, shared));
  if (new Set(all.map((f) => f.name.toLowerCase())).size < all.length)
    throw new Unfit("Two of its files have one name.");
  return all;
}
/** Every file that is named is there, and every one that is there is named. */
// TRLC-LINKS: REQ-SND-991
function belong({ text, files }: Pick<Texts, "text" | "files">, shared: Shared): void {
  const named = new Set([text, ...files.map((f) => f.text)].flatMap(filesNamed));
  const here = new Set(files.map((f) => f.name));
  const missing = [...named].find((n) => ![here, shared, FAUST_FILES].some((all) => all.has(n)));
  if (missing) throw new Unfit(`It needs the file ${missing}, which is not in it.`);
  const idle = files.find((f) => !named.has(f.name));
  if (idle) throw new Unfit(`It brings the file ${idle.name} and does not use it.`);
}
/** The texts of a part, each as it may be; throws Unfit with the first thing that is not. */
// TRLC-LINKS: REQ-SND-991
export function textsOf(v: unknown, shared: Shared): Texts {
  const f = fieldsOf(v);
  const title = line(f.title, "name", MOST.title);
  if (!title) throw new Unfit("It has no name.");
  const it = {
    title,
    says: line(f.says, "explanation", MOST.says),
    author: line(f.author, "author", MOST.author),
    license: line(f.license, "licence", MOST.license),
    text: program(f.text, "Its program", MOST.text),
    files: filesIn(f.files, shared),
  };
  try {
    definitionIn(it.text);
    belong(it, shared);
  } catch (e) {
    if (e instanceof SyntaxFault) throw new Unfit(`Its program cannot be read: ${e.message}`);
    throw e;
  }
  return it;
}

// --- reading ---
/** What the unit gives to a part, so that it can be compiled alone. */
const GIVEN: Record<KeyGift, string> = {
  freq: 'hslider("freq", 220, 20, 8000, 0.01)',
  gate: 'button("gate")',
  gain: 'hslider("gain", 0.8, 0, 1, 0.01)',
  bend: 'hslider("bend", 0, -24, 24, 0.01)',
};
/** A part as a sound of its own. */
// TRLC-LINKS: REQ-SND-991
export function alone({ text, files }: Pick<OwnPart, "text" | "files">, keys = keysOf(text)): string {
  const given = keys.map((k) => `${k} = ${GIVEN[k]};\n`).join("");
  return writeBundle({ text: `import("stdfaust.lib");\n${given}${text}\nprocess = ${BORROWED};\n`, files });
}
// TRLC-LINKS: REQ-SND-991
async function endsOf(source: string): Promise<Ends> {
  const { nIn, nOut } = (await compileFaust(source, `part:${crypto.randomUUID()}`)).info;
  if (nIn > 2 || nOut < 1 || nOut > 2) throw new Unfit("It has other ends than one or two signals.");
  return { nIn, nOut };
}
// TRLC-LINKS: REQ-SND-991
function jsonOf(bytes: Uint8Array): unknown {
  if (bytes.length > LARGEST) throw new Unfit("The file is too large for a part.");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Unfit("This is not the file of a part.");
  }
}
// TRLC-LINKS: REQ-SND-991
async function read(bytes: Uint8Array, shared: Shared): Promise<OwnPart> {
  const v = jsonOf(bytes);
  const { kind, v: version } = fieldsOf(v);
  if (kind !== KIND) throw new Unfit("This is not the file of a part.");
  if (version !== 1) throw new Unfit("This part was made by a newer studio. Open the studio again to have the newest.");
  const it = textsOf(v, shared);
  const keys = keysOf(it.text);
  const ends = await endsOf(alone(it, keys));
  return { ...it, ...ends, keys, id: `part:${crypto.randomUUID()}`, made: Date.now(), stranger: true };
}
/** A part from a file, checked and compiled. It is a stranger's until the player says something else. */
// TRLC-LINKS: REQ-SND-991
export async function readPart(bytes: Uint8Array, shared: Shared): Promise<ReadPart> {
  try {
    return { ok: true, part: await read(bytes, shared) };
  } catch (e) {
    if (e instanceof Unfit) return { ok: false, why: e.message };
    if (e instanceof CompileError) return { ok: false, why: `Its program does not work: ${e.message}` };
    throw e;
  }
}

/** The files of a part that the open sound has under the same name with another text. */
// TRLC-LINKS: REQ-SND-992
export function clashes(files: readonly SourceFile[], source: string): string[] {
  const there = new Map(parseBundle(source).files.map((f) => [f.name, f.text]));
  return files.filter((f) => (there.get(f.name) ?? f.text) !== f.text).map((f) => f.name);
}
