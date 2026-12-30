// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The frame around the pages: places at the top, the listen bar at the bottom, windows above.

import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { AboutDialog } from "./dialogs/about.tsx";
import { AllowDialog } from "./dialogs/allow.tsx";
import { HelpDialog } from "./dialogs/help.tsx";
import { HxtraDialog } from "./dialogs/hxtra.tsx";
import { InstallDialog, InUseDialog } from "./dialogs/install.tsx";
import { KeysDialog, ReplaceKey } from "./dialogs/keys.tsx";
import { NewDialog } from "./dialogs/new.tsx";
import { ShareDialog } from "./dialogs/share.tsx";
import { StompDialog } from "./dialogs/stomp.tsx";
import { WorkDialog } from "./dialogs/work.tsx";
import { Create } from "./pages/create/page.tsx";
import { Library } from "./pages/library/page.tsx";
import { Practice } from "./pages/practice/page.tsx";
import { Transport } from "./pages/practice/play.tsx";
import { Presets } from "./pages/presets/page.tsx";
import { Unit } from "./pages/unit/page.tsx";
import { allowing } from "./state/allow.ts";
import {
  dialog,
  dismiss,
  go,
  type Notice,
  notices,
  PLACES,
  type Place,
  place,
  shownTheme,
  theme,
} from "./state/app.ts";
import { wantsSearch } from "./state/browse.ts";
import { resume } from "./state/compare.ts";
import { doc } from "./state/doc.ts";
import { playOrStop } from "./state/here.ts";
import { exportingHxtra } from "./state/hxtra.ts";
import { coming } from "./state/identity.ts";
import { inUse, question } from "./state/install.ts";
import { selectedId } from "./state/library.ts";
import { leave, stage } from "./state/practice.ts";
import { openPreset } from "./state/presets.ts";
import { sharing } from "./state/share.ts";
import { keyboardOpen } from "./state/source.ts";
import { tryingStomp } from "./state/stomp.ts";
import { canRedo, canUndo, redo, undo } from "./state/undo.ts";
import { items, type LinkKind, link } from "./state/unit.ts";
import { FirstWords } from "./ui/firstwords.tsx";
import { Guard } from "./ui/guard.tsx";
import { Icon } from "./ui/icons.tsx";
import { Keeping } from "./ui/keeping.tsx";
import { Keyboard } from "./ui/keyboard.tsx";
import { ListenBar } from "./ui/listenbar.tsx";
import { LongCompile } from "./ui/longcompile.tsx";
import { IconButton } from "./ui/parts.tsx";
import { WhyQuiet } from "./ui/whyquiet.tsx";

const PAGES: Record<Place, { name: string; page: () => ComponentChildren }> = {
  library: { name: "Library", page: Library },
  create: { name: "Create", page: Create },
  presets: { name: "Presets", page: Presets },
  practice: { name: "Practice", page: Practice },
  unit: { name: "Unit", page: Unit },
};

/** What can be open on a page. */
const CLOSE: Record<Place, () => void> = {
  library: () => (selectedId.value = null),
  create: () => (doc.value = null),
  presets: () => openPreset(null),
  practice: leave,
  unit: () => {},
};

// --- shortcuts ---
const TEXT = "input:not([type=range]):not([type=checkbox]),textarea,.cm-editor";
const PRESSABLE = "button,select,a,[role=switch],[role=radio],[type=checkbox],dialog";
interface Shortcut {
  /** Not while the focus is in one of these. */
  not: string;
  run: () => void;
}
/** To the search of the library, from every page. */
// TRLC-LINKS: REQ-SND-685
function toSearch(): void {
  go("library");
  wantsSearch.value = true;
}
const SHORTCUTS: Record<string, Shortcut> = {
  "ctrl z": { not: TEXT, run: undo },
  "ctrl shift z": { not: TEXT, run: redo },
  "ctrl y": { not: TEXT, run: redo },
  " ": { not: `${TEXT},${PRESSABLE}`, run: () => void playOrStop() },
  // (with Shift on many keyboards)
  "/": { not: `${TEXT},dialog`, run: toSearch },
  "shift /": { not: `${TEXT},dialog`, run: toSearch },
  "ctrl k": { not: `${TEXT},dialog`, run: toSearch },
  "shift ?": { not: TEXT, run: () => (dialog.value = "help") },
  ...Object.fromEntries(PLACES.map((p, i) => [`alt ${i + 1}`, { not: "dialog", run: () => go(p) }])),
};
// TRLC-LINKS: REQ-SND-753
function nameOf(e: KeyboardEvent): string {
  const mods = [e.ctrlKey || e.metaKey ? "ctrl" : "", e.altKey ? "alt" : "", e.shiftKey ? "shift" : ""];
  return [...mods.filter(Boolean), e.key.toLowerCase()].join(" ");
}
// TRLC-LINKS: REQ-SND-722, REQ-SND-753
function shortcut(e: KeyboardEvent): void {
  const s = SHORTCUTS[nameOf(e)];
  if (!s || (e.target as HTMLElement).closest(s.not)) return;
  e.preventDefault();
  s.run();
}

// --- frame ---
/** To what the page is about, where it says so, else to its beginning. */
// TRLC-LINKS: REQ-SND-753
function skip(): void {
  const main = document.getElementById("main")!;
  (main.querySelector<HTMLElement>("[data-start]") ?? main).focus();
}
// TRLC-LINKS: REQ-SND-711
function Listening() {
  return (
    <>
      <WhyQuiet />
      <ListenBar />
    </>
  );
}
// ENGMODEL-LINKS: IF-SND-STUDIO-UI
// TRLC-LINKS: REQ-SND-753
export function App() {
  const now = place.value;
  const { name, page: Page } = PAGES[now];
  useEffect(() => {
    addEventListener("keydown", shortcut);
    return () => removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    document.title = `${name} – Sound Studio`;
    if (now === "create") resume();
  }, [now]);
  return (
    <div class="app">
      <button class="skip" onClick={skip}>
        Skip to the page
      </button>
      <div>
        <Top />
        <FirstWords />
        <Keeping />
      </div>
      <main id="main" tabIndex={-1}>
        <Guard key={now} close={CLOSE[now]}>
          <Page />
        </Guard>
      </main>
      {keyboardOpen.value && <Keyboard />}
      {now !== "practice" ? <Listening /> : stage.value === "play" && <Transport />}
      <div class="notices" role="status">
        {notices.value.map((n) => (
          <NoticeLine key={n.id} n={n} />
        ))}
        <LongCompile />
      </div>
      <Windows />
    </div>
  );
}
// TRLC-LINKS: REQ-SND-731, REQ-SND-732
function Questions() {
  return (
    <>
      {question.value && <InstallDialog check={question.value} />}
      {allowing.value && <AllowDialog item={allowing.value} />}
      {inUse.value && <InUseDialog {...inUse.value} />}
    </>
  );
}
const WINDOWS = { keys: KeysDialog, help: HelpDialog, template: NewDialog, about: AboutDialog, work: WorkDialog };
// TRLC-LINKS: REQ-SND-731, REQ-SND-753
function Windows() {
  const Window = dialog.value && WINDOWS[dialog.value];
  return (
    <>
      {Window && <Window />}
      <Questions />
      {sharing.value && <ShareDialog sound={sharing.value} />}
      {exportingHxtra.value && <HxtraDialog sound={exportingHxtra.value} />}
      {tryingStomp.value && <StompDialog sound={tryingStomp.value} />}
      {coming.value && <ReplaceKey />}
    </>
  );
}
// TRLC-LINKS: REQ-SND-722
function HistoryButton({ what, step, run }: { what: "undo" | "redo"; step: string | null; run: () => void }) {
  const word = what === "undo" ? "Undo" : "Redo";
  return (
    <IconButton
      icon={what}
      label={step ? `${word}: ${step}` : `Nothing to ${what}`}
      disabled={!step}
      quiet
      onClick={run}
    />
  );
}
// TRLC-LINKS: REQ-SND-754
function ThemeButton() {
  const night = shownTheme.value === "night";
  return (
    <IconButton
      icon={night ? "sun" : "moon"}
      label={night ? "Use the light theme" : "Use the dark theme"}
      quiet
      onClick={() => (theme.value = night ? "day" : "night")}
    />
  );
}
// TRLC-LINKS: REQ-SND-753
function Top() {
  return (
    <header class="top">
      <h1 class="mark">
        <svg viewBox="0 0 22 22" aria-hidden="true">
          <path d="M4.3 17.2a9 9 0 1 1 13.4 0" />
          <path d="M11 11l3.8-4.5" />
        </svg>
        <span>Sound Studio</span>
      </h1>
      <nav aria-label="Main">
        {PLACES.map((p) => (
          <a key={p} href={`#/${p}`} aria-current={place.value === p ? "page" : undefined}>
            {PAGES[p].name}
          </a>
        ))}
      </nav>
      <span class="grow" />
      <HistoryButton what="undo" step={canUndo.value} run={undo} />
      <HistoryButton what="redo" step={canRedo.value} run={redo} />
      <IconButton icon="help" label="Help and shortcuts" quiet onClick={() => (dialog.value = "help")} />
      <ThemeButton />
      <UnitChip />
    </header>
  );
}
const LINK_NAME: Record<LinkKind, string> = { practice: "Trial unit", simulator: "Simulator", usb: "Unit" };
// TRLC-LINKS: REQ-SND-734
function UnitChip() {
  const { state, kind } = link.value;
  const n = items.value.length;
  const name = { off: "No unit", connecting: "Connecting…", on: kind && LINK_NAME[kind] }[state];
  return (
    <a class="unitchip" href="#/unit" data-state={state}>
      <i />
      <span>
        <b>{name}</b>
        {state === "on" && <small>{n === 1 ? "1 item" : `${n} items`}</small>}
      </span>
    </a>
  );
}
// TRLC-LINKS: REQ-SND-755
function NoticeLine({ n }: { n: Notice }) {
  const { action } = n;
  const act = () => {
    dismiss(n.id);
    action!.run();
  };
  return (
    <div class={`notice ${n.tone}`} role={n.tone === "bad" ? "alert" : undefined}>
      {n.tone === "bad" && <Icon name="warn" />}
      <span>{n.text}</span>
      {action && (
        <button class="btn" onClick={act}>
          {action.label}
        </button>
      )}
      <IconButton icon="close" label="Dismiss" quiet onClick={() => dismiss(n.id)} />
    </div>
  );
}
