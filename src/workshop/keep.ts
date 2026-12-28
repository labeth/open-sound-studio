// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// "Keep it for other sounds": a part of the open sound goes to the player's own shelf.
import { parseBundle } from "../lib/bundle.ts";
import { fail } from "../state/app.ts";
import { doc, info, values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import { keepOwn } from "../state/ownparts.ts";
import { type Keeping, kept } from "./keeping.ts";
import { CannotLift } from "./lift.ts";
import { parse } from "./parse.ts";
import { filesOf } from "./sharedfiles.ts";
import { program } from "./state.ts";
import { announce } from "./taken.ts";
import type { Definition } from "./tree.ts";

const NOT = "This part cannot be kept.";
/** How the knobs of the open sound stand, by their names. */
// TRLC-LINKS: REQ-SND-987
export function standing(): Record<string, number> {
  const i = info.value!;
  const now = valuesOf(i, values.value);
  return Object.fromEntries(i.params.map((p, n) => [p.label, now[n]]));
}
// TRLC-LINKS: REQ-SND-992
async function keeping(): Promise<Keeping> {
  const [p, { source }, { title, author, license }] = [program.value!, doc.value!, info.value!];
  const own = parseBundle(source).files;
  const library = await filesOf(source);
  const files = (name: string) => {
    const mine = own.find((f) => f.name === name);
    return mine ? parse(mine.text) : library(name);
  };
  return { program: p, files, own, values: standing(), of: { title, author, license } };
}
// TRLC-LINKS: REQ-SND-990
export async function keepPartOf(d: Definition): Promise<void> {
  try {
    const texts = kept(d.name, await keeping());
    const why = await keepOwn(texts);
    if (why) return fail(new Error(why), NOT);
    announce(`Kept in this browser: “${texts.title}” is on the shelf now, under “Yours”.`, null);
  } catch (e) {
    if (!(e instanceof CannotLift)) throw e;
    fail(new Error(`It ${e.why}.`), NOT);
  }
}
