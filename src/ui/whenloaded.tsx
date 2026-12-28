// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What needs the sounds of the library, once they are there; before that, and without them, what to do.
import type { ComponentChildren } from "preact";
import { loadError, loading, loadLibrary } from "../state/library.ts";
import { Empty } from "./parts.tsx";

// TRLC-LINKS: REQ-SND-718, REQ-SND-755, REQ-SND-797
export function WhenLoaded({ children }: { children: () => ComponentChildren }) {
  if (loading.value === "loading")
    return (
      <div class="rows" aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} class="snd ghost">
            <i class="skel" />
            <i class="skel" />
            <i class="skel" />
          </div>
        ))}
      </div>
    );
  if (loading.value === "failed")
    return (
      <Empty
        title="The library did not load"
        action={
          <button class="btn main" onClick={() => void loadLibrary()}>
            Try again
          </button>
        }
      >
        {loadError.value}
      </Empty>
    );
  return children();
}
