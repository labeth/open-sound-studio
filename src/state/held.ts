// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the play button is about, kept for the next visit.
import { effect } from "@preact/signals";
import { recall, remember } from "./app.ts";
import { doc, hearWhenReady } from "./doc.ts";
import { here } from "./here.ts";
import { selectedId, sounds } from "./library.ts";
import { load, type Subject, subject } from "./listen.ts";
import { part, preset } from "./presets.ts";
import { hearPreset } from "./rig.ts";
import { valuesHere } from "./selection.ts";

const BACK: Record<Subject["kind"], (id: string) => unknown> = {
  sound: (id) => {
    const s = sounds.value.find((x) => x.id === id);
    return s && load(s, valuesHere(s));
  },
  doc: (id) => doc.value?.id === id && hearWhenReady(),
  preset: (id) => `${preset.value?.id}/${part.value}` === id && hearPreset(),
};
/** After a reload: what was held, unless the page is about something itself. From then on it is kept. */
// TRLC-LINKS: REQ-SND-696
export async function bringBack(): Promise<void> {
  const [kind, ...id] = (recall("held") ?? "").split(" ");
  if (!subject.value && !here.value) await BACK[kind as Subject["kind"]]?.(id.join(" "));
  effect(() => {
    const { kind, id } = subject.value ?? { kind: "sound", id: selectedId.value };
    if (id) remember("held", `${kind} ${id}`);
  });
}
