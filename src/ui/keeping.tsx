// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Says, for as long as it lasts, that the browser does not store the user's work, and what to do.
import { dialog } from "../state/app.ts";
import { storeAgain, type Trouble, trouble } from "../state/db.ts";
import { Note } from "./parts.tsx";

const THEN_LOAD = "What you change now is only in this window. Save it to a file, then load the page again.";
const WORDS: Record<Trouble, [title: string, text: string]> = {
  refused: [
    "This browser does not store your work",
    "What you make is only in this window, and is gone when you close it.",
  ],
  blocked: [
    "Another window holds an older store",
    "Nothing is stored from this window. Close the other windows of the studio, then load this page again.",
  ],
  newer: ["A newer version of the studio has the store", THEN_LOAD],
  closed: ["The browser has closed the store", THEN_LOAD],
  full: [
    "The browser has no room left for your work",
    "The last changes are only in this window. Delete what you do not need, and try again.",
  ],
};
// TRLC-LINKS: REQ-SND-663
export function Keeping() {
  const why = trouble.value;
  if (!why) return null;
  const [title, text] = WORDS[why];
  return (
    <div class="keeping" role="alert">
      <Note
        tone="bad"
        title={title}
        action={
          <span class="row">
            {why === "full" && (
              <button class="btn" onClick={() => void storeAgain()}>
                Try again
              </button>
            )}
            <button class="btn main" onClick={() => (dialog.value = "work")}>
              Save to a file
            </button>
          </span>
        }
      >
        {text}
      </Note>
    </div>
  );
}
