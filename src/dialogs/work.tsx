// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The user's work as a whole: where it lies, and all of it in one file.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { ARCHIVE_EXT } from "../lib/archive.ts";
import { isNative } from "../lib/shell.ts";
import { closeDialog, fail } from "../state/app.ts";
import { saveEverything } from "../state/everything.ts";
import { pickFiles } from "../state/files.ts";
import { identity } from "../state/identity.ts";
import { keptForGood } from "../state/keepstore.ts";
import { lacksMakers, openArchive, opened, restore } from "../state/restore.ts";
import { Icon } from "../ui/icons.tsx";
import { Dialog } from "./dialog.tsx";

// TRLC-LINKS: REQ-SND-671
function whereItLies(): string {
  if (isNative()) return "Your work lies only in this app on this computer. The website has a store of its own.";
  const cleared = "Clearing the data of this site deletes it, and a private window forgets it when it is closed.";
  const agreed = keptForGood.value
    ? "This browser has agreed to keep it."
    : "This browser may also delete it when the disk is full, or when you have not been here for some weeks.";
  return `Your work lies only in this browser on this computer. Nobody else has a copy. ${cleared} ${agreed}`;
}
/** Runs one thing at a time, and shows that it runs. */
// TRLC-LINKS: REQ-SND-669, REQ-SND-670
function useWork(): [boolean, (f: () => Promise<void>) => void] {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<void>) => {
    setBusy(true);
    void f()
      .catch(fail)
      .finally(() => setBusy(false));
  };
  return [busy, run];
}
// TRLC-LINKS: REQ-SND-669
function Section({ title, text, children }: { title: string; text: string; children: ComponentChildren }) {
  return (
    <section class="stack2">
      <h3 class="legend">{title}</h3>
      <p>{text}</p>
      {children}
    </section>
  );
}
// TRLC-LINKS: REQ-SND-669
function SaveAll({ busy, run }: { busy: boolean; run: (f: () => Promise<void>) => void }) {
  const [withKey, setWithKey] = useState(false);
  return (
    <Section
      title="Save"
      text="One file with all your sounds, presets, impulse responses and amp models, and the texts that are not saved as sounds."
    >
      {identity.value.seed && (
        <label class="tick">
          <input type="checkbox" checked={withKey} onChange={(e) => setWithKey(e.currentTarget.checked)} />
          With my signing key. Whoever has the file can then sign in your name
        </label>
      )}
      <div class="row">
        <button class="btn main" disabled={busy} onClick={() => run(() => saveEverything(withKey))}>
          <Icon name="export" />
          Save everything to a file
        </button>
      </div>
    </Section>
  );
}
// TRLC-LINKS: REQ-SND-670
async function pickAndRestore(): Promise<void> {
  const [f] = await pickFiles(`.${ARCHIVE_EXT}`);
  if (f) await openArchive(f);
}
/** Nobody can tell the player's own from what came from others: only the player's word makes it the player's. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-670, REQ-SND-979
function WhoMadeIt({ run }: { run: (f: () => Promise<void>) => void }) {
  return (
    <Dialog title="Did you make all of it yourself?" onClose={() => (opened.value = null)}>
      <p>
        The notes on who made which sound are missing from this file or damaged. You get everything back either way. If
        you are not sure, sounds and texts without a known maker count as somebody else's: they are not signed with your
        key, and you are asked before the unit gets them. You can take over each one later in Create.
      </p>
      <div class="row wrap">
        <button class="btn main" onClick={() => run(() => restore(true))}>
          I am not sure
        </button>
        <button class="btn" onClick={() => run(() => restore(true, true))}>
          These are mine
        </button>
      </div>
    </Dialog>
  );
}
/** A file of another person must not make the user sign as that person, or trust whom he trusts. */
// TRLC-LINKS: REQ-SND-670
function WhoseFile({ run }: { run: (f: () => Promise<void>) => void }) {
  const { at, author } = opened.value!.all;
  const by = author ? ` by ${author}` : "";
  const [mine, setMine] = useState(false);
  if (mine) return <WhoMadeIt run={run} />;
  return (
    <Dialog title="Did you save this file yourself?" onClose={() => (opened.value = null)}>
      <p>{`Saved on ${new Date(at).toLocaleDateString()}${by}. From your own file you get everything back. From the file of somebody else you get the sounds, presets and texts, but not the name, the key and the makers that person trusts.`}</p>
      <div class="row wrap">
        <button class="btn main" onClick={() => (lacksMakers() ? setMine(true) : run(() => restore(true)))}>
          It is mine
        </button>
        <button class="btn" onClick={() => run(() => restore(false))}>
          It is from somebody else
        </button>
      </div>
    </Dialog>
  );
}
// TRLC-LINKS: REQ-SND-671
export function WorkDialog() {
  const [busy, run] = useWork();
  return (
    <Dialog title="Your work" onClose={closeDialog}>
      <p>{whereItLies()}</p>
      <SaveAll busy={busy} run={run} />
      {opened.value && <WhoseFile run={run} />}
      <Section title="Restore" text="Adds what is in such a file. What you have here stays as it is.">
        <div class="row">
          <button class="btn" disabled={busy} onClick={() => run(pickAndRestore)}>
            <Icon name="import" />
            Restore from a file
          </button>
        </div>
      </Section>
    </Dialog>
  );
}
