// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The workbench: the picture of the sound above, the code and what is to be known of it below.
import { signal } from "@preact/signals";
import { useRef } from "preact/hooks";
import { parseBundle } from "../../lib/bundle.ts";
import { clamp } from "../../lib/values.ts";
import { recall, remember } from "../../state/app.ts";
import { doc, info } from "../../state/doc.ts";
import { Editor, type FileKind } from "../../ui/editor.tsx";
import { Seg } from "../../ui/parts.tsx";
import { narrow, pane, picturing, shows } from "../../workshop/state.ts";
import { PicturePane } from "../../workshop/ui/picture.tsx";
import { DocHead } from "./dochead.tsx";
import { GoesOn } from "./goeson.tsx";
import { Problems } from "./problems.tsx";
import { SoundPane } from "./soundpane.tsx";
import { Start } from "./start.tsx";
import { Whose } from "./whose.tsx";

const NARROW = 28;
const WIDE = 72;
const split = signal(Number(recall("split") ?? 42));
/** Width of the code in percent. */
// TRLC-LINKS: REQ-SND-754
function setSplit(v: number): void {
  split.value = clamp(v, NARROW, WIDE);
  remember("split", String(split.value));
}
// TRLC-LINKS: REQ-SND-701
export function Create() {
  return doc.value ? <Bench /> : <Start />;
}
/** What there is room for: on a narrow screen one thing, else what the player has chosen. */
// TRLC-LINKS: REQ-SND-952
function shownNow(): string {
  if (doc.value!.lang === "c") return narrow.value && pane.value !== "code" ? "sound" : "code";
  return narrow.value ? pane.value : shows.value;
}
// TRLC-LINKS: REQ-SND-701, REQ-SND-952
function Bench() {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div class="bench" data-cls={info.value?.cls ?? "utility"} style={{ "--split": `${split.value}%` }}>
      <DocHead />
      <div>
        <GoesOn />
        <Whose />
      </div>
      <div class="work" data-shows={shownNow()}>
        {picturing.value && <PicturePane />}
        <div class="split" ref={box}>
          <CodePane />
          <Grip box={box} />
          <section class="soundpane" aria-label="Sound">
            <SoundPane />
          </section>
        </div>
      </div>
    </div>
  );
}
const MAIN = "";
const PANEL = "ui.json";
/** The text that is shown: the program, the panel of a C sound, or a file the program came with. */
const file = signal(MAIN);
// TRLC-LINKS: REQ-SND-701, REQ-SND-704, REQ-SND-727
function CodePane() {
  const { lang, source } = doc.value!;
  const own = parseBundle(source).files.map((f): [string, string] => [f.name, f.name]);
  const tabs: [string, string][] = [
    [MAIN, "Program"],
    ...(lang === "c" ? [[PANEL, "Control panel"] as [string, string]] : []),
    ...own,
  ];
  const now = tabs.some(([name]) => name === file.value) ? file.value : MAIN;
  const kind: FileKind = now === PANEL ? "ui" : lang;
  return (
    <section class="codepane" aria-label="Code">
      {tabs.length > 1 && (
        <div class="panehead files">
          <Seg label="File" options={tabs} value={now} onPick={(f) => (file.value = f)} />
        </div>
      )}
      <Editor kind={kind} file={kind === "ui" ? MAIN : now} />
      <Problems show={(f) => (file.value = f)} />
    </section>
  );
}
const STEP: Record<string, number> = { ArrowLeft: -2, ArrowRight: 2 };
/** The bar between code and sound. */
// TRLC-LINKS: REQ-SND-753, REQ-SND-754
function Grip({ box }: { box: { current: HTMLElement | null } }) {
  const move = (e: PointerEvent) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    setSplit(((e.clientX - r.left) / r.width) * 100);
  };
  return (
    <div
      class="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the code"
      aria-valuenow={Math.round(split.value)}
      aria-valuemin={NARROW}
      aria-valuemax={WIDE}
      tabIndex={0}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={move}
      onKeyDown={(e) => setSplit(split.value + (STEP[e.key] ?? 0))}
    />
  );
}
