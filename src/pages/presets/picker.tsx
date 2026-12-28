// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Choosing a sound for the chain: what fits is told before it is added.
import { useEffect, useState } from "preact/hooks";
import { Dialog } from "../../dialogs/dialog.tsx";
import { CLASSES, type SoundClass } from "../../lib/ohx.ts";
import type { Part } from "../../lib/preset.ts";
import { namedFirst, sorted, withWords } from "../../state/browse.ts";
import { type Sound, sounds } from "../../state/library.ts";
import { playing, stop, subject } from "../../state/listen.ts";
import { addBlock, blocked, fitWith, needOf, part } from "../../state/presets.ts";
import { hearPreset } from "../../state/rig.ts";
import { CLASS_NAME, Icon } from "../../ui/icons.tsx";
import { PlayRow } from "../../ui/playrow.tsx";
import { Print } from "../../ui/print.tsx";
import { SizeTag } from "../../ui/size.tsx";

/** Kinds that come first in a part: an instrument has to be there before its effects. */
const FIRST: Record<Part, SoundClass[]> = { guitar: [], keys: ["keys", "synth"], drums: ["drums"] };
// TRLC-LINKS: REQ-SND-742
function suits(at: number): (s: Sound) => boolean {
  const kinds = FIRST[part.value];
  if (kinds.length && at === 0) return (s) => kinds.includes(s.info.cls);
  return (s) => s.info.nIn > 0;
}
/** Sounds can be tried here; afterwards the preset is what is heard, and it plays if it did before. */
// TRLC-LINKS: REQ-SND-742, REQ-SND-749
function useTrying(): void {
  useEffect(() => {
    const before = playing.value;
    return () => {
      if (subject.value?.kind !== "sound") return;
      if (!before) stop();
      void hearPreset();
    };
  }, []);
}
export interface PickerProps {
  at: number;
  /** The block whose place the sound takes. */
  instead?: string;
  onClose: () => void;
}
// TRLC-LINKS: REQ-SND-682, REQ-SND-742
export function Picker({ at, instead, onClose }: PickerProps) {
  const [words, setWords] = useState("");
  const [kind, setKind] = useState<SoundClass | null>(null);
  useTrying();
  const all = sounds.value.filter(suits(at));
  const found = withWords(all, words).filter((s) => !kind || s.info.cls === kind);
  const list = namedFirst(sorted(found, "class"), words);
  const have = new Set(all.map((s) => s.info.cls));
  const add = (s: Sound) => {
    addBlock(s, at, { instead });
    onClose();
  };
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !list[0]) return;
    e.preventDefault(); // or the button that opened the window gets the focus back and is pressed by it
    add(list[0]);
  };
  return (
    <Dialog title={instead ? "Replace the sound" : "Add a sound"} onClose={onClose} kind="wide picker">
      <div class="picktools">
        <div class="find">
          <Icon name="search" />
          <input
            class="field"
            type="search"
            aria-label="Search sounds"
            placeholder="Search"
            value={words}
            autofocus
            onInput={(e) => setWords(e.currentTarget.value)}
            onKeyDown={enter}
          />
        </div>
        <div class="tags">
          {CLASSES.filter((c) => have.has(c)).map((c) => (
            <button
              key={c}
              class="chip"
              data-cls={c}
              aria-pressed={kind === c}
              onClick={() => setKind(kind === c ? null : c)}
            >
              <Icon name={c} />
              {CLASS_NAME[c]}
            </button>
          ))}
        </div>
      </div>
      <ul class="picklist">
        {list.map((s) => (
          <Choice key={s.id} s={s} w={warning(s, at, instead)} onPick={() => add(s)} />
        ))}
        {!list.length && <li class="hint">No sound matches.</li>}
      </ul>
    </Dialog>
  );
}
/** Why it cannot be added, or what adding it leads to. */
interface Warning {
  stop: boolean;
  text: string;
}
// TRLC-LINKS: REQ-SND-682, REQ-SND-733, REQ-SND-742
function warning(s: Sound, at: number, instead?: string): Warning | null {
  const why = blocked(s, instead);
  if (why) return { stop: true, text: why };
  return fitWith(s, at, instead).ok ? null : { stop: false, text: "Does not fit beside the sounds that are there" };
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-742
function Choice({ s, w, onPick }: { s: Sound; w: Warning | null; onPick: () => void }) {
  const { title, description, cls } = s.info;
  return (
    <li data-cls={cls}>
      <PlayRow s={s} tab />
      <button class="take" disabled={w?.stop} onClick={onPick}>
        <span class="grow">
          <b class="cut">{title}</b>
          <small class={w ? "warntext" : "cut"}>{w?.text ?? description}</small>
        </span>
        <Print print={s.print} id={s.id} />
        <SizeTag {...needOf(s)} />
      </button>
    </li>
  );
}
