// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Parts of the library's sounds that can be put into any other sound: which there are, each taken out with all that it
// needs, and what it is on the shelf.
import { saidOf, titleOf } from "./comment.ts";
import { giftOf } from "./keys.ts";
import { type As, CannotLift, type Lanes, type Lifted, lift, type Source } from "./lift.ts";
import { allDefinitions } from "./probe.ts";
import { type Group, type Thing, thingOf, wholeOf } from "./shelfwords.ts";
import { type Definition, definitionsOf } from "./tree.ts";

/** What a part is called in its file, until it comes into a sound. */
export const BORROWED = "borrowed";
/** Which signals go in and come out. */
export interface Ends {
  nIn: number;
  nOut: number;
}
/** One kind of a thing: a part as one sound has it. */
export interface Kind extends Ends {
  /** Of its file on the shelf. */
  id: string;
  /** The sound that it is from, and what it is called there when it is a part of it. */
  from: string;
  title: string;
  says: string;
  tags: string[];
  /** The middle of what is heard of a guitar behind it, in Hz: the kinds stand from dark to bright. */
  bright: number;
}
/** One box on the shelf. */
export interface Item extends Thing {
  says: string;
  group: Group;
  kinds: Kind[];
}
/** What is said of a sound at its head. */
export interface About {
  title: string;
  author: string;
  license: string;
  description: string;
  cls: string;
  tags: string[];
}
/** A part that may come on the shelf, before anybody has heard it. */
export interface Candidate {
  thing: Thing;
  title: string;
  says: string;
  whole: boolean;
  d: Definition;
}
// TRLC-LINKS: REQ-SND-981
export function candidates({ program }: Source, about: About): Candidate[] {
  const { text } = program;
  const all = allDefinitions(program);
  const named = all.flatMap((d): Candidate[] => {
    const title = titleOf(d.name, { text, definitions: all });
    const headed = text.slice(0, d.from).includes(`"${title}":`);
    const thing = headed && !giftOf(d) ? thingOf(title, about) : null;
    return thing ? [{ thing, title, says: saidOf(text, d), whole: false, d }] : [];
  });
  const process = definitionsOf(program.body).find((d) => d.name === "process");
  const thing = wholeOf(about.cls, about);
  const { title, description: says } = about;
  return thing && process ? [...named, { thing, title, says, whole: true, d: process }] : named;
}
/** The library whose functions work on several samples at once, when a sound uses them. */
// TRLC-LINKS: REQ-SND-980
function laneLibrary({ program }: Source): { library: string; lanes: number } | null {
  const d = definitionsOf(program.body).find((x) => /library\("guitar\.lib"/.test(textOf(program.text, x)));
  if (!d) return null;
  return { library: d.name, lanes: Number(/\bOS\s*=\s*(\d)/.exec(textOf(program.text, d))?.[1] ?? 2) };
}
const textOf = (text: string, d: Definition) => text.slice(d.from, d.to);
/** The part alone, with the way into its lanes and out of them where it needs one; null when it cannot be taken out
 * or has other ends than one or two signals. `ends`: what the compiler says of a program. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-981
export async function takenOut(
  { d }: Candidate,
  s: Source,
  ends: (l: Lifted) => Promise<Ends | null>,
): Promise<(Lifted & Ends & { lanes: Lanes }) | null> {
  const out = async (lanes: Lanes) => {
    const l = lift(d, s, { name: BORROWED, lanes });
    const e = await ends(l);
    return e && { ...l, ...e, lanes };
  };
  try {
    const plain = await out(null);
    const by = laneLibrary(s);
    const one = by && runsIn(by.lanes, plain) ? await out(by) : plain;
    return isPlain(one) ? one : null;
  } catch (e) {
    if (e instanceof CannotLift) return null;
    throw e;
  }
}
/** Whether a part works on several samples at once. */
// TRLC-LINKS: REQ-SND-980
function runsIn(lanes: number, x: (Lifted & Ends) | null): boolean {
  return x?.nIn === lanes && x.nOut === lanes && /\.\w+X\b/.test(x.code);
}
/** One signal or two go in, and no fewer come out. */
const ENDS = ["1 1", "1 2", "2 2"];
// TRLC-LINKS: REQ-SND-981
function isPlain(x: Ends | null): boolean {
  return !!x && ENDS.includes(`${x.nIn} ${x.nOut}`);
}
/** The text of a part as it lies on the shelf: explained, as loud as what goes in, and with the name of who made it. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-982
export function shelfText(
  c: Candidate,
  s: Source,
  { lanes, loud, about }: Pick<As, "lanes" | "loud"> & { about: About },
): string {
  const { code } = lift(c.d, s, { name: BORROWED, lanes, loud });
  const says = c.says.replace(/\s*\.?\s*$/, ".");
  return `// "${c.title}": ${says}\n// From “${about.title}” by ${about.author}, ${about.license}.\n${code}\n`;
}
