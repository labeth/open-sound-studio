// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import type { Args } from "./helpers.ts";
import { answerAsUnit } from "./otherunit.ts";
import { test } from "./trace.ts";
import { connectBridge, onlyWhatIsNotOursIsAskedAbout } from "./yes.ts";

// TRLC-LINKS: REQ-SND-650, REQ-SND-651
async function threeSounds({ page }: Args): Promise<void> {
  await answerAsUnit(page, { holds: "waiting" });
  await connectBridge(page);
  await onlyWhatIsNotOursIsAskedAbout(page);
}
test("the library's sound plays unasked, a stranger's after a question, one that was there after another", threeSounds);
