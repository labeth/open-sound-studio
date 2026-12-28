// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Notices that a sound plays and nothing comes out, and tries again on a new audio device.
import { effect, signal } from "@preact/signals";
import { engine } from "../audio/engine.ts";
import { SOURCES } from "../audio/phrases.ts";
import { fail, notify } from "./app.ts";
import { live, playing, starting, stop } from "./listen.ts";
import { hasPattern, source } from "./source.ts";

/** Playing, and for some seconds nothing came out, not even after a new start. */
export const silent = signal(false);
const PATIENCE = 4000; // milliseconds
const LOOK = 500;
/** An engine reports 30 times a second; one that is not heard from for this long has stopped with its device. */
const STOPPED = 1500;
/** What begins to play now is another try after a silence. */
let secondTry = false;
/** In a pattern without a beat, and between the player's own notes as long as the engine reports, silence is right. */
// TRLC-LINKS: REQ-SND-786
function mayBeSilent(now: number): boolean {
  const { kind, id } = SOURCES.find((s) => s.id === source.value)!;
  if (id === "pattern" && !hasPattern()) return true;
  return (kind === "hands" || kind === "live") && now - live.at < PATIENCE;
}
/** The first time, the studio starts the sound again by itself; then it is the player's turn. */
// TRLC-LINKS: REQ-SND-786
function nothingHeard(tried: boolean): void {
  if (tried) silent.value = true;
  else void startAgain();
}
effect(() => {
  silent.value = false;
  if (!playing.value) return;
  const tried = secondTry;
  const since = performance.now();
  const look = () => {
    const now = performance.now();
    if (now - Math.max(since, live.at) > STOPPED) engine.start().catch(() => {}); // (the player is told below)
    if (now - Math.max(since, live.sounded) > PATIENCE && !mayBeSilent(now)) nothingHeard(tried);
    else silent.value = false;
  };
  const timer = setInterval(look, LOOK);
  return () => clearInterval(timer);
});
// TRLC-LINKS: REQ-SND-786
async function startAgain(): Promise<void> {
  notify("No sound came out. The sound output was started again.");
  await tryAgain();
}
/** The same sound from its start, on a new audio device. It is the last try before the player is told. */
// TRLC-LINKS: REQ-SND-786
export async function tryAgain(): Promise<void> {
  stop();
  starting.value = true;
  try {
    await engine.renew();
    secondTry = true; // (read when the next line begins to play)
    playing.value = true;
  } catch (e) {
    fail(e);
  } finally {
    secondTry = false;
    starting.value = false;
  }
}
