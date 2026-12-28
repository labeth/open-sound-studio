// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { useState } from "preact/hooks";
import { needsSource } from "../lib/source.ts";
import { unitBuilder } from "../state/build.ts";
import { type Sound, valuesOf } from "../state/library.ts";
import { valuesHere } from "../state/selection.ts";
import { exportSound, exportSource, sharing } from "../state/share.ts";
import { Note } from "../ui/parts.tsx";
import { Ask } from "./dialog.tsx";

/** What a file without its source lacks, in plain words. */
// TRLC-LINKS: REQ-SND-756
function Missing({ licence }: { licence: string }) {
  if (needsSource(licence))
    return (
      <Note tone="warn" title="The source code will be missing">
        This sound is under {licence}: whoever gets the file has the right to its source. If you share the file without
        it, you have to give them the source yourself, or tell them where it is. The file will not say so.
      </Note>
    );
  return (
    <Note title="The source code will be missing">
      Others can play the sound, but they cannot open, change or rebuild it.
    </Note>
  );
}
/** The file of a sound holds the start of each control and not where the player has turned it. */
// TRLC-LINKS: REQ-SND-1005
function Turned({ s }: { s: Sound }) {
  const start = valuesOf(s.info);
  if (valuesHere(s).every((v, i) => v === start[i])) return null;
  return (
    <Note tone="warn" title="Your settings of the controls do not go along">
      Others get the sound with its controls where the sound itself starts them. To pass yours on too, add the sound to
      a preset and send the file of that preset with it.
    </Note>
  );
}
/** Save a sound as a file for others; its source goes along unless the player says otherwise. */
// TRLC-LINKS: REQ-SND-726, REQ-SND-756
export function ShareDialog({ sound: s }: { sound: Sound }) {
  const has = s.origin !== "shared" || s.source !== undefined;
  const [withSource, setWithSource] = useState(has);
  const only = !s.file && !s.ohx && unitBuilder.value?.id === "none";
  const answer = (yes: boolean) => {
    sharing.value = null;
    if (yes) void (only ? exportSource(s) : exportSound(s, withSource));
  };
  return (
    <Ask title={`Share ${s.info.title}`} yes="Save the file" onAnswer={answer}>
      {only ? <SourceOnly /> : <WholeFile s={s} {...{ has, withSource, setWithSource }} />}
      <Turned s={s} />
    </Ask>
  );
}
// TRLC-LINKS: REQ-SND-726
function SourceOnly() {
  return (
    <>
      <p>You get the source as a text file. Others drop it on their library to hear it, change it and build it.</p>
      <Note title="Only the source can be shared from here">
        This version of the studio cannot build sounds for the unit. Its ready-made settings stay behind.
      </Note>
    </>
  );
}
interface WholeProps {
  s: Sound;
  has: boolean;
  withSource: boolean;
  setWithSource: (on: boolean) => void;
}
// TRLC-LINKS: REQ-SND-726, REQ-SND-756
function WholeFile({ s, has, withSource, setWithSource }: WholeProps) {
  return (
    <>
      <p>You get one file that ends in .ohx. Send it to others as you like: they drop it on their library.</p>
      <label class="tick">
        <input
          type="checkbox"
          checked={withSource}
          disabled={!has}
          onChange={(e) => setWithSource(e.currentTarget.checked)}
        />
        Include the source code
      </label>
      {!withSource && <Missing licence={s.info.license} />}
    </>
  );
}
