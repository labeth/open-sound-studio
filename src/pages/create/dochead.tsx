// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The head of the open document: name, state, and the way to the unit.
import { signal } from "@preact/signals";
import { dialog, fail, notify } from "../../state/app.ts";
import { BUILD_TIME, unitBuilder } from "../../state/build.ts";
import { broken, closeDoc, doc, goesOn, info, save, titleOf } from "../../state/doc.ts";
import { addDoc, buildDoc, docBuilt } from "../../state/docbuild.ts";
import { textIsKept } from "../../state/draft.ts";
import { fileName, giveFile } from "../../state/files.ts";
import { exportingHxtra } from "../../state/hxtra.ts";
import { jobs } from "../../state/jobs.ts";
import { sounds } from "../../state/library.ts";
import { thereOf } from "../../state/placed.ts";
import { sharing } from "../../state/share.ts";
import { tryingStomp } from "../../state/stomp.ts";
import { ClassMark, Icon } from "../../ui/icons.tsx";
import { Marks } from "../../ui/marks.tsx";
import { type Action, MoreMenu } from "../../ui/menu.tsx";
import { IconButton, JobLine, type Option, Seg } from "../../ui/parts.tsx";
import { SizeTag } from "../../ui/size.tsx";
import { learnt } from "../../workshop/course.ts";
import { isFaust, narrow, type Pane, pane, picturing, type Shows, shows } from "../../workshop/state.ts";
import { Details } from "./details.tsx";

const LANG = { c: "C", faust: "Faust" };
const SHOWS: Option<Shows>[] = [
  ["picture", "Picture"],
  ["both", "Picture and code"],
  ["code", "Code"],
];
const PANES: Option<Pane>[] = [
  ["picture", "Picture"],
  ["sound", "Sound"],
  ["code", "Code"],
];
/** What of the sound is shown. A program in C has no picture. */
// TRLC-LINKS: REQ-SND-952
function Showing() {
  if (!narrow.value)
    return isFaust.value && <Seg label="Show" options={SHOWS} value={shows.value} onPick={(s) => (shows.value = s)} />;
  const [, ...others] = PANES;
  const now = isFaust.value || pane.value !== "picture" ? pane.value : "sound";
  return <Seg label="Show" options={isFaust.value ? PANES : others} value={now} onPick={(p) => (pane.value = p)} />;
}
/** The name and what else is said about the sound are open. */
const naming = signal(false);
// TRLC-LINKS: REQ-SND-721
export function DocHead() {
  const { lang, saved, source } = doc.value!;
  const i = info.value;
  return (
    <header class="dochead">
      <IconButton icon="left" label="Close this sound" quiet onClick={() => void closeDoc()} />
      {i && <ClassMark cls={i.cls} />}
      <button class="title" title="Name, maker, tags" disabled={!i} onClick={() => (naming.value = true)}>
        <h2 class="name cut">{i?.title ?? titleOf(source)}</h2>
        <Icon name="edit" />
      </button>
      <span class="hint" title={WHERE}>
        {stateOf(lang, saved)}
      </span>
      <span class="grow" />
      <NewSound />
      <Showing />
      <button
        class="btn"
        data-next={(learnt.value && !saved) || undefined}
        disabled={saved}
        onClick={() => void saveIt()}
      >
        Save
      </button>
      <UnitActions />
      {naming.value && i && <Details i={i} onClose={() => (naming.value = false)} />}
    </header>
  );
}
const SAVED = ["in My sounds", "In My sounds"];
const CHANGED = ["changed since it was saved", "Kept here, changed since it was saved"];
const KEPT = ["kept here", "Kept here, not in My sounds yet"];
const LOST = ["not kept", "Not kept: save it"];
const WHERE =
  "What you make is kept in this browser at once. Save puts it into My sounds in the library, and so does closing it.";
/** My sounds may hold an older state of it: the store has confirmed that one, and it was not deleted since. */
// TRLC-LINKS: REQ-SND-721
function unsaved(): string[] {
  if (!textIsKept.value) return LOST;
  const { id, base } = doc.value!;
  return base !== undefined && sounds.value.some((s) => s.id === id) ? CHANGED : KEPT;
}
/** Whoever works in the picture does not need to know the language. */
// TRLC-LINKS: REQ-SND-721
function stateOf(lang: keyof typeof LANG, saved: boolean): string {
  const [short, long] = saved ? SAVED : unsaved();
  return picturing.value ? long : `${LANG[lang]}, ${short}`;
}
// TRLC-LINKS: REQ-SND-721
function NewSound() {
  if (narrow.value || goesOn.value) return null; // (it stands below the head then)
  return (
    <button class="btn quiet" title="Closes this one. What you have made is kept" onClick={() => void closeDoc()}>
      New sound
    </button>
  );
}
/** Build state, size and the way to the unit. */
// TRLC-LINKS: REQ-SND-729, REQ-SND-730, REQ-SND-731, REQ-SND-733
function UnitActions() {
  const job = jobs.value[doc.value!.id];
  if (job) return <JobLine job={job} />;
  const there = thereOf(doc.value!.id) !== undefined;
  return (
    <>
      <Marks unfinished={info.value?.unfinished} experimental={docBuilt.value?.experimental} />
      <SizeOrBuild />
      <div class="row">
        <button class="btn main" disabled={broken.value || !info.value} onClick={() => void addDoc()}>
          {there ? "Update on unit" : "Add to unit"}
        </button>
        <button
          class="btn"
          title="Build and run this sound from RAM on an HX Stomp (writes nothing)"
          disabled={broken.value || !info.value}
          onClick={() => void tryOnStomp()}
        >
          Try on HX Stomp
        </button>
        <DocMenu />
      </div>
    </>
  );
}
// TRLC-LINKS: REQ-SND-733
function SizeOrBuild() {
  const built = docBuilt.value;
  if (built) return <SizeTag {...built.size} />;
  if (unitBuilder.value?.id === "none") return null;
  return (
    <button
      class="btn"
      title={`Builds the sound for the unit and measures how much of one of its two DSPs it uses. Takes about ${BUILD_TIME}`}
      disabled={!unitBuilder.value || broken.value || !info.value}
      onClick={() => void buildDoc()}
    >
      Check the size
    </button>
  );
}
// TRLC-LINKS: REQ-SND-662, REQ-SND-721
async function saveIt(): Promise<void> {
  if ((await save()) && doc.value?.saved)
    notify("Saved to My sounds", { action: { label: "Change the name", run: () => (naming.value = true) } });
}
// TRLC-LINKS: REQ-SND-726
async function share(): Promise<void> {
  sharing.value = await save();
}
async function exportHxtra(): Promise<void> {
  exportingHxtra.value = await save();
}
async function tryOnStomp(): Promise<void> {
  tryingStomp.value = await save();
}
const EXT = { c: "c", faust: "dsp" };
// TRLC-LINKS: REQ-SND-726, REQ-SND-729
function DocMenu() {
  const { lang, source } = doc.value!;
  const can = unitBuilder.value !== null && unitBuilder.value.id !== "none";
  const actions: Action[] = [
    ["export", "Share as a file", () => void share()],
    ["export", "Export for hxtra (.ohx)", () => void exportHxtra()],
    [
      "export",
      `Save the source (.${EXT[lang]})`,
      () => void giveFile(source, fileName(info.value?.title ?? "sound", EXT[lang])).catch(fail),
    ],
    ["plus", "New sound", () => (dialog.value = "template")],
  ];
  if (can) actions.splice(3, 0, ["warn", "Build without limits, as experimental", () => void buildDoc(true)]);
  return (
    <MoreMenu
      label="More"
      actions={actions}
      note={
        can ? undefined : "This version of the studio has no unit builder: save the source and build it with soundc."
      }
    />
  );
}
