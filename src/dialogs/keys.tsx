// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { hex } from "../lib/bytes.ts";
import { keyName, newSeed } from "../lib/ohx.ts";
import { closeDialog, fail } from "../state/app.ts";
import { giveFile, pickFiles } from "../state/files.ts";
import { answerKey, identity, saveIdentity, unread, useKeyFile, useSeed } from "../state/identity.ts";
import { Icon } from "../ui/icons.tsx";
import { Labelled, Note } from "../ui/parts.tsx";
import { Ask, Dialog } from "./dialog.tsx";

// TRLC-LINKS: REQ-SND-725
function loadKey(): void {
  pickFiles(".key")
    .then(([f]) => useKeyFile(f))
    .catch(fail);
}
// TRLC-LINKS: REQ-SND-725
function saveCopy(seed: Uint8Array): void {
  void giveFile(hex(seed), "sound-studio.key", "Do not share this file").catch(fail);
}
// TRLC-LINKS: REQ-SND-725
function OwnKey({ pub, seed }: { pub: string; seed: Uint8Array }) {
  return (
    <>
      <p>
        <code class="keytext">{keyName(pub)}</code>
      </p>
      <p class="hint">
        Sounds you export are signed with this key, so that others can see that they come from the same person. The key
        is stored in this browser only. Keep a copy: without it you cannot sign as the same person again.
      </p>
      <div class="row">
        <button class="btn" onClick={() => saveCopy(seed)}>
          <Icon name="export" />
          Save a copy
        </button>
        <button class="btn" onClick={loadKey}>
          <Icon name="import" />
          Use another key
        </button>
      </div>
    </>
  );
}
// TRLC-LINKS: REQ-SND-725
function NoKey() {
  return (
    <>
      <p class="hint">
        Without a key your sounds are shared unsigned, and the studio asks the receiver before it installs them.
      </p>
      <div class="row">
        <button class="btn" onClick={() => void useSeed(newSeed()).catch(fail)}>
          <Icon name="key" />
          Make a key
        </button>
        <button class="btn" onClick={loadKey}>
          <Icon name="import" />
          Use a saved key
        </button>
      </div>
    </>
  );
}
/** Before another key takes the place of the one in use. */
// TRLC-LINKS: REQ-SND-665
export function ReplaceKey() {
  const { pub, seed } = identity.value;
  if (!pub || !seed) return null;
  return (
    <Ask title="Replace your key?" yes="Replace the key" onAnswer={(yes) => void answerKey(yes).catch(fail)}>
      <p>
        <code class="keytext">{keyName(pub)}</code>
      </p>
      <p>
        This is the key you have now. Without a copy of it you can never sign as the same person again, and those who
        have your sounds will see another maker.
      </p>
      <div class="row">
        <button class="btn" onClick={() => saveCopy(seed)}>
          <Icon name="export" />
          Save the old key
        </button>
      </div>
    </Ask>
  );
}
// TRLC-LINKS: REQ-SND-666
function Unread() {
  return (
    <Note tone="bad" title="Your name and key could not be read">
      Nothing is stored in their place. Load the page again.
    </Note>
  );
}
// TRLC-LINKS: REQ-SND-725
function KeyPart() {
  const { pub, seed } = identity.value;
  if (unread.value) return <Unread />;
  return (
    <div class="stack2">
      <span class="legend">Signing key</span>
      {pub && seed ? <OwnKey pub={pub} seed={seed} /> : <NoKey />}
    </div>
  );
}
// TRLC-LINKS: REQ-SND-725
export function KeysDialog() {
  const { author } = identity.value;
  return (
    <Dialog
      title="Your name and key"
      onClose={closeDialog}
      footer={
        <button class="btn main" onClick={closeDialog}>
          Done
        </button>
      }
    >
      <Labelled label="Name on your sounds">
        <input
          class="field"
          value={author}
          placeholder="Name or alias"
          onInput={(e) => saveIdentity({ author: e.currentTarget.value })}
        />
      </Labelled>
      <KeyPart />
    </Dialog>
  );
}
