// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Building the open document for the unit: its size, what the builder says, and the large option.
import { computed, signal } from "@preact/signals";
import { type Diagnostic, overLimit } from "../lib/diagnostics.ts";
import { measuredOf, readModule } from "../lib/ohx.ts";
import { setDeclares } from "../lib/source.ts";
import { BuildError, buildSound, lastBuilt } from "./build.ts";
import { diagnostics, doc, info, isOpen, replaceSource, save } from "./doc.ts";
import { addToUnit } from "./install.ts";
import { runJob } from "./jobs.ts";
import { putSound, type Sound, sounds } from "./library.ts";
import type { Size } from "./presets.ts";
import { apply } from "./undo.ts";

const built = computed(() => (lastBuilt.value?.source === doc.value?.source ? lastBuilt.value : null));
/** What the build of the open document gave, also one on the way to the unit, when it is of this very text. */
// TRLC-LINKS: REQ-SND-729, REQ-SND-733
function builtNow(): { size: Size; experimental: boolean } | null {
  const [b, i] = [built.value, info.value];
  return b && i && { size: { cycles: b.cycles, size: i.size }, experimental: b.experimental };
}
export const docBuilt = computed(builtNow);
/** What the page's compiler says of the open document, and what the builder said when it built this very text. */
// TRLC-LINKS: REQ-SND-652, REQ-SND-702
export const said = computed((): Diagnostic[] => {
  return [...diagnostics.value, ...(built.value?.remarks ?? [])];
});
const over = signal<{ id: string; source: string; by: string | null } | null>(null);
/** The builder refuses this very text for its size, and says by how much. */
export const tooBig = computed(() => (over.value && isOpen(over.value.id, over.value.source) ? over.value.by : null));

/** Shows what the builder refused where the errors are. */
// TRLC-LINKS: REQ-SND-702, REQ-SND-729
function refused(source: string, e: unknown): never {
  if (e instanceof BuildError && doc.value?.source === source) {
    over.value = { id: doc.value.id, source, by: overLimit(e.diagnostics) };
    diagnostics.value = e.diagnostics;
  }
  throw e;
}
/** Builds the document and measures it; the stored sound remembers its size. */
// TRLC-LINKS: REQ-SND-729, REQ-SND-733
export async function buildDoc(experimental = false): Promise<void> {
  const s = await save();
  if (!s) return;
  const { source = "" } = s;
  over.value = null;
  await runJob(s.id, "The sound was not built.", async (w) => {
    const file = await buildSound({ ...s, experimental }, w).catch((e: unknown) => refused(source, e));
    const measured = measuredOf(await readModule(file));
    keep(s, { measured, ...(experimental ? { file, experimental } : {}) });
  });
}
/** Only when the player has not changed the sound meanwhile. */
// TRLC-LINKS: REQ-SND-733
function keep(s: Sound, add: Partial<Sound>): void {
  if (sounds.value.includes(s)) void putSound({ ...s, ...add });
}
/** Give the sound a DSP for itself; the next build may use all of it. */
// TRLC-LINKS: REQ-SND-660, REQ-SND-722, REQ-SND-729
export function makeLarge(): void {
  const { id, source: from } = doc.value!;
  const to = setDeclares(from, { helix_size: "large" });
  apply({ label: "Make it a large sound", from, to, put: replaceSource, is: (source) => isOpen(id, source) });
}
// TRLC-LINKS: REQ-SND-731
export async function addDoc(): Promise<void> {
  const d = doc.value!;
  const s = d.saved ? sounds.value.find((x) => x.id === d.id) : await save();
  if (s && info.value) await addToUnit(s);
}
