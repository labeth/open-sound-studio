// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// Tells when the open sound does not die away any more, and turns down what goes in again until it does.
import { effect, signal, untracked } from "@preact/signals";
import { type Compiled, CompileError } from "../lib/faust.ts";
import { values } from "../state/doc.ts";
import { valuesOf } from "../state/library.ts";
import { type Change, written } from "./edit.ts";
import { briefly, type Calming, calmed, cureOf, goesOn, hasLoop } from "./fading.ts";
import { definitions, program, write } from "./state.ts";
import { announce } from "./taken.ts";
import { compiledWith, measured } from "./weigh.ts";
import { phraseNow, pierced } from "./wires.ts";

/** Why the open sound goes on for ever: with a cure, or without one that the studio knows. */
export const endless = signal<{ by: Calming | null } | null>(null);
/** The studio looks for a setting that dies away. */
export const calming = signal(false);
// TRLC-LINKS: REQ-SND-988
async function isEndless({ spec, info }: Compiled): Promise<boolean> {
  const set = valuesOf(info, values.value);
  const phrase = briefly(phraseNow(info.cls));
  return goesOn((await measured({ spec, values: set, taps: { main: [], effect: [] }, phrase })).wave);
}
// TRLC-LINKS: REQ-SND-988
async function goesWith(changes: Change[]): Promise<boolean | null> {
  try {
    return await isEndless(await compiledWith(changes));
  } catch (e) {
    if (e instanceof CompileError) return null;
    throw e;
  }
}
const read = () => ({ text: program.value!.text, all: definitions.value });
// TRLC-LINKS: REQ-SND-988
async function lookedAt(c: Compiled): Promise<typeof endless.value> {
  if (!(await isEndless(c))) return null;
  const cure = await cureOf(read(), goesWith);
  return cure === "itself" ? null : { by: cure?.by ?? null };
}
const PAUSE = 400; // ms after the last change
let turn = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const x = pierced.value;
  void values.value;
  const now = ++turn;
  clearTimeout(timer);
  if (!x || !untracked(() => hasLoop(definitions.value))) {
    endless.value = null;
    return;
  }
  timer = setTimeout(async () => {
    // (a sound that cannot be measured is told of where its wires are)
    const why = await lookedAt(x.c).catch(() => null);
    if (now === turn) endless.value = why;
  }, PAUSE);
});
// TRLC-LINKS: REQ-SND-988
export async function letItFade(by: Calming): Promise<void> {
  const now = turn;
  calming.value = true;
  try {
    const { list, times } = await calmed(read(), by, goesWith);
    // (the player has gone on meanwhile)
    if (now !== turn) return;
    write("Let it fade", list);
    announce(`It fades now. Of what went in again, ${written(times * 100)}% still does.`, null);
  } finally {
    calming.value = false;
  }
}
