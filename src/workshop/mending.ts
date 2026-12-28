// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// While the open text does not work: which changes mend it, tried with the compiler before they are offered.
import { effect, signal, untracked } from "@preact/signals";
import { withFile } from "../lib/bundle.ts";
import { compileFaust } from "../lib/faust.ts";
import { functionNames } from "../lib/faustfunctions.ts";
import { broken, compiled, compiling, diagnostics, doc, isOpen, replaceSource } from "../state/doc.ts";
import { apply } from "../state/undo.ts";
import { changed } from "./edit.ts";
import { type Mend, mendsFor } from "./mend.ts";
import { isFaust, text, write } from "./state.ts";
import { announce } from "./taken.ts";

/** Those that the compiler has found to work. */
export const mends = signal<Mend[]>([]);
/** The last text of this sound that worked. */
export const worked = signal<{ id: string; source: string } | null>(null);
const ENOUGH = 2;
let turn = 0;

// TRLC-LINKS: REQ-SND-956
async function works(m: Mend, t: string, source: string): Promise<boolean> {
  try {
    await compileFaust(withFile(source, "", changed(t, m.changes)), "workshop:mend");
    return true;
  } catch {
    return false; // it is not the remedy
  }
}
// TRLC-LINKS: REQ-SND-956
async function look(): Promise<void> {
  const now = ++turn;
  mends.value = [];
  const [t, d] = [text.value, doc.value];
  if (t === null || !d) return;
  const found: Mend[] = [];
  for (const m of mendsFor(t, diagnostics.value[0], await functionNames())) {
    const good = await works(m, t, d.source);
    if (now !== turn) return;
    if (good) found.push(m);
    if (found.length === ENOUGH) break;
  }
  mends.value = found;
}
effect(() => {
  void diagnostics.value;
  const ill = broken.value && isFaust.value && !compiling.value;
  untracked(() => {
    if (ill) void look();
    else if (!broken.value) {
      turn++;
      mends.value = [];
    }
  });
});
/** What has just been compiled is the text that is open: see checkFaust. */
effect(() => {
  if (!compiled.value) return;
  const { id, source } = doc.peek() ?? { id: "", source: "" };
  worked.value = { id, source };
});
// TRLC-LINKS: REQ-SND-956
export function mendIt(m: Mend): void {
  write("Mend the mistake", m.changes);
  announce("Mended.", null);
}
/** The way out that is always there. */
// TRLC-LINKS: REQ-SND-956
export function goBack(): void {
  const { id, source: from } = doc.value!;
  const to = worked.value!.source;
  apply({ label: "Back to what worked", from, to, put: replaceSource, is: (s) => isOpen(id, s) });
}
