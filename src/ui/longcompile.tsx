// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { stopLong } from "../state/long.ts";

/** Among the notices, on every page: also a file that was dropped on the library is compiled. */
// TRLC-LINKS: REQ-SND-692
export function LongCompile() {
  const now = stopLong.value;
  if (!now) return null;
  return (
    <div class="notice">
      <span>The compiler is still at work on this code</span>
      <button class="btn" onClick={now.stop}>
        Stop compiling
      </button>
    </div>
  );
}
