// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Files that go to and come from the computer.
import { command, isNative } from "../lib/shell.ts";
import { slugOf } from "../lib/source.ts";
import { notify } from "./app.ts";

/** Saves a file on the computer. The app writes it and knows where it is; a browser takes it, and does not say
 * what became of it. The window of the app cannot be given a file: on macOS it is dropped without a word. */
// TRLC-LINKS: REQ-SND-673, REQ-SND-726
export async function giveFile(content: Uint8Array | string, name: string, more = ""): Promise<void> {
  const said = (text: string) => void notify([text, more].filter(Boolean).join(". "));
  if (!isNative()) {
    download(content, name);
    return said(`${name} goes to the downloads of your browser`);
  }
  const data = typeof content === "string" ? new TextEncoder().encode(content) : content;
  try {
    said(`Saved as ${await command<string>("save_file", { name, data })}`);
  } catch (e) {
    throw new Error(`${name} was not saved. ${e}`);
  }
}
// TRLC-LINKS: REQ-SND-726
function download(bytes: Uint8Array | string, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
// TRLC-LINKS: REQ-SND-726
export function fileName(title: string, extension: string): string {
  return `${slugOf(title) || "sound"}.${extension}`;
}
/** Lets the player choose files. Resolves only when something is chosen. */
// TRLC-LINKS: REQ-SND-712, REQ-SND-726
export function pickFiles(accept = "", multiple = false): Promise<File[]> {
  return new Promise((ok) => {
    const i = Object.assign(document.createElement("input"), { type: "file", accept, multiple, hidden: true });
    // In the page while the window is open: what nobody holds can be cleared away, and then no choice arrives.
    document.body.append(i);
    i.oncancel = () => i.remove();
    i.onchange = () => {
      i.remove();
      ok([...(i.files ?? [])]);
    };
    i.click();
  });
}
