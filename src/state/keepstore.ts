// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Whether the browser keeps the store when it needs room, or may clear it by itself.
import { signal } from "@preact/signals";

/** Null as long as the browser has not said it. */
export const keptForGood = signal<boolean | null>(null);
/** An old browser, or a page that did not come over a safe connection, has none. */
const storage = navigator.storage as StorageManager | undefined;
let asked = false;
/** Asked once there is something to keep; some browsers ask the user in turn. */
// TRLC-LINKS: REQ-SND-671
export function askToKeep(): void {
  if (asked) return;
  asked = true;
  answer(storage?.persist?.());
}
/** What the browser has agreed to before, without a question. */
// TRLC-LINKS: REQ-SND-671
export function readKept(): void {
  answer(storage?.persisted?.());
}
// TRLC-LINKS: REQ-SND-671
function answer(p: Promise<boolean> | undefined): void {
  p?.then(
    (yes) => {
      keptForGood.value = yes;
    },
    () => {},
  );
}
