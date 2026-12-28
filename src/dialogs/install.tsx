// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { useState } from "preact/hooks";
import { keyName } from "../lib/ohx.ts";
import { EDITED, type PresetName, type RemoteItem } from "../lib/records.ts";
import { canBuild } from "../state/build.ts";
import { answerInstall, type InstallCheck, inUse, removeFromUnit } from "../state/install.ts";
import { type Origin, originText } from "../state/makers.ts";
import { named, type Older } from "../state/newversion.ts";
import { Note } from "../ui/parts.tsx";
import { Ask } from "./dialog.tsx";

/** Who made it, as far as anybody knows. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-731
function Stranger({ from, signer }: { from: Origin; signer: string | null }) {
  if (!signer)
    return (
      <Note tone="warn" title="Somebody else made this sound">
        {originText(from)}, says the file. It is not signed, so nobody can tell whether that is true.
      </Note>
    );
  return (
    <Note tone="warn" title="You have not trusted this maker so far">
      {originText(from)}, says the file. It is signed with the key <code class="keytext">{keyName(signer)}</code>. Ask
      the maker whether that is the right key.
    </Note>
  );
}
/** What each mark means, with the reason. */
// TRLC-LINKS: REQ-SND-775
function MarkNotes({ check: { sound, experimental, unfinished } }: { check: InstallCheck }) {
  return (
    <>
      {unfinished && (
        <Note tone="warn" title="This sound is unfinished">
          Its maker says that it does not do yet all that it should.{" "}
          {sound.info.description || "It does not say what is missing."}
        </Note>
      )}
      {experimental && (
        <Note tone="warn" title="Experimental build">
          This sound was built without the limits, or a check did not pass. It may use memory that is not its own, take
          more than its share of the time, disturb other sounds, or be very loud.
        </Note>
      )}
    </>
  );
}
const PLAYS = { now: "Use the new one in these presets, and remove the old one", both: "Keep both" };
type Which = keyof typeof PLAYS;
interface AlikeProps {
  old: Older;
  which: Which;
  onPick: (w: Which) => void;
}
/** A sound of this name is there, and nobody can tell whether it is by the same maker. */
// TRLC-LINKS: REQ-SND-676, REQ-SND-941
function Alike({ old: { item, presets, sure }, which, onPick }: AlikeProps) {
  return (
    <>
      {!sure && (
        <Note tone="warn" title={`${item.name} is on the unit already`}>
          Both say that they are the sound <code class="keytext">{item.sound?.module}</code>. One of them is not signed,
          so nobody can tell whether they are by the same maker.
        </Note>
      )}
      <fieldset class="which">
        <legend>
          {presets.length
            ? `${presets.length === 1 ? "1 preset plays" : `${presets.length} presets play`} the one that is there: ${named(presets)}`
            : "No preset plays the one that is there"}
        </legend>
        {(Object.keys(PLAYS) as Which[]).map((w) => (
          <label key={w} class="tick">
            <input type="radio" name="which" checked={which === w} onChange={() => onPick(w)} />
            {presets.length || w === "both" ? PLAYS[w] : "Remove the old one"}
          </label>
        ))}
      </fieldset>
    </>
  );
}
const MADE_OF = {
  source: "Build it here from its source, which you can read",
  file: "Take the ready program that came in the file",
};
type From = keyof typeof MADE_OF;
interface ProgramProps {
  readable: boolean;
  from: From;
  onPick: (f: From) => void;
}
/** A file has a source and a program, and nothing proves that the one was made from the other. */
// TRLC-LINKS: REQ-SND-657
function WhichProgram({ readable, from, onPick }: ProgramProps) {
  if (!readable)
    return (
      <Note tone="warn" title="Nobody can read what this sound does">
        The file has a ready program and no source to compare it with.
      </Note>
    );
  return (
    <fieldset class="which">
      <legend>What goes to the unit</legend>
      {(Object.keys(MADE_OF) as From[]).map((f) => (
        <label key={f} class="tick">
          <input type="radio" name="from" checked={from === f} onChange={() => onPick(f)} />
          {MADE_OF[f]}
        </label>
      ))}
      <p class="hint">
        You hear the source here. The studio has not compared the ready program with it: it can be something else.
      </p>
    </fieldset>
  );
}
/** Whether the sound can be built here, from the source that came with it. */
// TRLC-LINKS: REQ-SND-657
function isReadable({ source }: InstallCheck["sound"]): boolean {
  return source !== undefined && canBuild();
}
/** The makers that a sound of a stranger can be signed by are trusted only when the player says so here. */
// TRLC-LINKS: REQ-SND-659
function TrustKey({ check, on, onPick }: { check: InstallCheck; on: boolean; onPick: (on: boolean) => void }) {
  if (!check.stranger || !check.file?.signer) return null;
  return (
    <label class="tick">
      <input type="checkbox" checked={on} onChange={(e) => onPick(e.currentTarget.checked)} />
      Do not ask again for sounds signed with this key
    </label>
  );
}
/** Asks before a sound of a stranger, one with a mark, or one that replaces another goes to the unit. */
// TRLC-LINKS: REQ-SND-655, REQ-SND-657, REQ-SND-659, REQ-SND-676, REQ-SND-731, REQ-SND-775
export function InstallDialog({ check }: { check: InstallCheck }) {
  const { sound, file, stranger, replaces } = check;
  const readable = isReadable(sound);
  const [from, setFrom] = useState<From>(readable ? "source" : "file");
  const [trustMaker, setTrustMaker] = useState(false);
  const [which, setWhich] = useState<Which>("now");
  const program = stranger && file;
  const answer = (yes: boolean) =>
    void answerInstall(yes, {
      trustMaker,
      fromSource: !!program && readable && from === "source",
      keepBoth: which === "both",
    });
  return (
    <Ask title={`Add ${sound.info.title}?`} yes="Add to unit" onAnswer={answer}>
      {stranger && <Stranger from={stranger} signer={file?.signer ?? null} />}
      <MarkNotes check={check} />
      {replaces && <Alike old={replaces} which={which} onPick={setWhich} />}
      {program && <WhichProgram readable={readable} from={from} onPick={setFrom} />}
      <p>
        A sound is a program. On the unit it can do anything: stop the unit, or make it very loud. Add only sounds from
        people you trust, and turn the volume down before you play one for the first time.
      </p>
      <p class="hint">
        The unit looks at the form of a file, not at what the program in it does. If a sound ever stops the unit, hold
        footswitch 1 while you switch it on: it then starts without added sounds.
      </p>
      <TrustKey check={check} on={trustMaker} onPick={setTrustMaker} />
    </Ask>
  );
}
/** Asks before something that presets use is removed. */
// TRLC-LINKS: REQ-SND-732
export function InUseDialog({ item, presets }: { item: RemoteItem; presets: PresetName[] }) {
  const answer = (yes: boolean) => (yes ? void removeFromUnit(item, true) : void (inUse.value = null));
  return (
    <Ask title={`Remove ${item.name}?`} yes="Remove anyway" onAnswer={answer}>
      <p>
        These presets on the unit use it. They keep its place and its settings, and are silent there until it is back.
      </p>
      <ul class="plainlist">
        {presets.map((p) => (
          <li key={p.slot}>
            {p.slot === EDITED ? `${p.name}, which you are changing on the unit` : `${p.slot + 1}. ${p.name}`}
          </li>
        ))}
      </ul>
    </Ask>
  );
}
