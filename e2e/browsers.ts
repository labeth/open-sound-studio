// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// In which browser the tests run, and what each needs to be silent, to play without a click and to have a microphone
// that it makes up. Chromium has a switch that makes it silent; the others have none, so they start only below
// tools/otherbrowser.mjs, which gives them a sound output that nobody hears.
import type { Page, PlaywrightTestOptions, PlaywrightWorkerOptions } from "@playwright/test";

type Name = PlaywrightWorkerOptions["browserName"];
type Launch = PlaywrightWorkerOptions["launchOptions"];
const NAMES: readonly Name[] = ["chromium", "firefox", "webkit"];
// TRLC-LINKS: REQ-SND-700
function chosen(): Name {
  const asked = process.env.STUDIO_BROWSER ?? "chromium";
  const name = NAMES.find((n) => n === asked);
  if (!name) throw new Error(`STUDIO_BROWSER is ${asked}; the tests know ${NAMES.join(", ")}.`);
  if (name !== "chromium" && !process.env.STUDIO_SILENT) throw new Error(`Start ${name} with tools/otherbrowser.mjs.`);
  return name;
}
export const browser = chosen();
/** Muted alone, Chromium opens the computer's sound card where no sound server answers, and other programs lose it. */
const MUTE = ["--mute-audio", "--disable-audio-output"];
/** Sound without a click before it. */
const BY_ITSELF: Record<Name, Launch> = {
  chromium: { args: [...MUTE, "--autoplay-policy=no-user-gesture-required"] },
  firefox: { firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 } },
  webkit: {},
};
const MICROPHONE: Record<Name, Launch> = {
  chromium: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  firefox: { firefoxUserPrefs: { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true } },
  webkit: {},
};
// TRLC-LINKS: REQ-SND-700
function joined(a: Launch, b: Launch): Launch {
  return {
    args: [...(a.args ?? []), ...(b.args ?? [])],
    firefoxUserPrefs: { ...a.firefoxUserPrefs, ...b.firefoxUserPrefs },
  };
}
export const playsByItself = BY_ITSELF[browser];
/** As people have it: sound only after a click. */
export const heldBack: Launch = browser === "chromium" ? { args: MUTE } : {};
type Use = { launchOptions: Launch } & Pick<PlaywrightTestOptions, "permissions">;
/** With a microphone that the page may use; `args`: what Chromium is told besides. */
// TRLC-LINKS: REQ-SND-712
export function withMicrophone(...args: string[]): Use {
  const launchOptions = joined(playsByItself, MICROPHONE[browser]);
  if (browser !== "chromium") return { launchOptions, permissions: [] };
  return { launchOptions: joined(launchOptions, { args }), permissions: ["microphone"] };
}
/** WebKit makes up no microphone, so a page gets a steady tone made in the page itself. How Safari asks for a real one,
 * and what it does to its sound, is not seen this way. */
// TRLC-LINKS: REQ-SND-700, REQ-SND-712
export async function giveMicrophone(page: Page): Promise<void> {
  if (browser !== "webkit") return;
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = async () => {
      const ctx = new AudioContext({ sampleRate: 48000 });
      const [tone, size, out] = [
        new OscillatorNode(ctx, { frequency: 440 }),
        new GainNode(ctx, { gain: 0.1 }),
        ctx.createMediaStreamDestination(),
      ];
      tone.connect(size).connect(out);
      tone.start();
      return out.stream;
    };
  });
}
/** The other browsers let a test write to the clipboard without a word. */
export const mayUseTheClipboard = browser === "chromium" ? ["clipboard-read", "clipboard-write"] : [];
