// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Practice: choose a song, get ready, play, see what to work on.
import { useEffect } from "preact/hooks";
import { chosen, come, goAway, type Stage, stage } from "../../state/practice.ts";
import { Play } from "./play.tsx";
import { Ready } from "./ready.tsx";
import { Result } from "./result.tsx";
import { Songs } from "./songs.tsx";

const PAGES: Record<Stage, typeof Songs> = { songs: Songs, ready: Ready, play: Play, result: Result };
// TRLC-LINKS: REQ-SND-901
export function Practice() {
  useEffect(() => {
    come();
    return goAway;
  }, []);
  const Page = chosen.value ? PAGES[stage.value] : Songs;
  return <Page />;
}
