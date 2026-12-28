// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Ways out of the page. A browser opens them in a tab of their own; the native program has none, so it shows a text of
// its own files in a window of the page, and an address as words that can be copied.
import { signal } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Dialog } from "../dialogs/dialog.tsx";
import { isNative } from "../lib/shell.ts";
import { dialog } from "../state/app.ts";

/** The text that is read in the native program, a file beside the page. */
export const paper = signal<string | null>(null);
// TRLC-LINKS: REQ-SND-1003
function readHere(file: string): void {
  paper.value = file;
  dialog.value = "about";
}
interface Way {
  to: string;
  children: ComponentChildren;
}
// TRLC-LINKS: REQ-SND-1003
export function PaperLink({ to, children }: Way) {
  if (!isNative())
    return (
      <a href={to} target="_blank" rel="noreferrer">
        {children}
      </a>
    );
  return (
    <button class="inline" onClick={() => readHere(to)}>
      {children}
    </button>
  );
}
// TRLC-LINKS: REQ-SND-757
export function SourceLink({ to, children }: Way) {
  if (isNative())
    return (
      <span class="address">
        {children}: {to}
      </span>
    );
  return (
    <a href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
// TRLC-LINKS: REQ-SND-1003
export function Paper({ file }: { file: string }) {
  const [text, setText] = useState("Loading…");
  useEffect(() => {
    fetch(file)
      .then((r) => r.text())
      .then(setText, () => setText("This text could not be read."));
  }, [file]);
  return (
    <Dialog title={file} kind="wide" onClose={() => (paper.value = null)}>
      <pre class="paper">{text}</pre>
    </Dialog>
  );
}
