// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The table of promises (test/promises/*.json): for each control what it sends and what is shown
// then. Its lines are done in the real page, and what is on the page without a line is a fault.
import { readdirSync, readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { giveMicrophone } from "./browsers.ts";
import { fileOf } from "./files.ts";
import { campfire, invite, play } from "./guitarist.ts";
import { control, look, type Sight, withFinder } from "./look.ts";
import { answerAsUnit, type OtherUnit } from "./otherunit.ts";
import { RECEIVERS, type Receiver, SHIPPED, withEars } from "./receivers.ts";

/** A control with what is done to it: "Setup / number Octave :: type 2". Alone it is clicked. */
type Step = string;
export interface Line {
  /** "Place / kind name"; {anything} in it stands for any text. */
  control?: string;
  /** What is done to it; an entry of a menu is chosen and everything else clicked when nothing is
   * said. "look" only finds it: another line tells what it does. */
  do?: string;
  /** The control that is taken in the run, when the name has a {part}. */
  as?: string;
  /** A state that no control of this line brings about. */
  when?: string;
  open?: Step[];
  sends?: Partial<Record<Receiver, unknown>>;
  /** A text; "control = state"; with "no " in front: it is not there. */
  shows?: string[];
}
export interface Screen {
  screen: string;
  at: string;
  /** Pixels, when it is not the usual window. */
  width?: number;
  /** A unit at the simulator's address, in a state that the trial unit never has. */
  unit?: OtherUnit;
  /** An invented guitar strums Campfire on the audio input, whose delay is known. */
  guitar?: boolean;
  /** Files that are imported first. */
  files?: string[];
  open?: Step[];
  /** Texts that go on changing, such as a meter: known, and not compared. */
  changing?: string[];
  lines: Line[];
}
const TABLES = "test/promises";
export const SCREENS = readdirSync(TABLES).flatMap(
  (f) => JSON.parse(readFileSync(`${TABLES}/${f}`, "utf8")) as Screen[],
);
const LINES = SCREENS.flatMap((s) => s.lines);

/** The whole text, with {anything} for a part that may differ and {#} for a number. */
// TRLC-LINKS: REQ-SND-776
function asPattern(text: string): RegExp {
  const parts = text.split(/\{\w*\}/).map((x) => x.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  return new RegExp(`^${parts.join(".*").replaceAll("\\{#\\}", "\\d+")}$`, "s");
}
const IS_CONTROL =
  / \/ (button|link|menu|menuitem|option|text|textbox|number|search|slider|checkbox|switch|radio|row|grid|key|separator|summary) /;
const isText = (s: string) => !s.startsWith("no ") && !IS_CONTROL.test(s);
const CONTROLS = LINES.flatMap((l) => (l.control ? [asPattern(l.control)] : []));
const TEXTS = [
  ...SCREENS.flatMap((s) => s.changing ?? []),
  ...LINES.flatMap((l) => (l.shows ?? []).filter(isText)),
].map(asPattern);

// --- doing ---
/** Who works through the table: with a pointer, or with nothing but the keyboard. */
export interface Player {
  page: Page;
  keys: boolean;
}
const SMALL = new Set([
  ...["drive-buzz", "delay-three_head_echo", "cab-ircab", "amp-capture", "amp-barking"],
  ...["keys-marimba", "drums-studio", "pitch-pitch_pedal", "utility-gain_pan", "midi-guitar-to-midi"],
]);
/** The index has unit files and sizes only when it was made with SOUNDC; the tables hold for a page without them. */
// TRLC-LINKS: REQ-SND-776
function unmeasured<S>(s: S): S {
  return { ...s, ohx: null, measured: undefined };
}
/** No device of this computer is ever opened: there is no MIDI keyboard, and the list of USB devices is closed again.
 * So every browser has one, also those that cannot open USB. */
// TRLC-LINKS: REQ-SND-776
function withoutDevices(): void {
  const requestDevice = () => Promise.reject(new DOMException("No device selected.", "NotFoundError"));
  const usb = Object.assign(new EventTarget(), { requestDevice, getDevices: async () => [] });
  Object.defineProperty(navigator, "usb", { value: usb });
  Object.assign(navigator, { requestMIDIAccess: async () => ({ inputs: new Map() }) });
}
/** What the page finds on this computer: an instrument, a unit, and no device of its own. */
// TRLC-LINKS: REQ-SND-776
async function around(page: Page, { guitar, unit }: Screen): Promise<void> {
  await page.addInitScript(withoutDevices);
  await (guitar ? knownGuitar(page) : giveMicrophone(page));
  if (unit) await answerAsUnit(page, unit);
}
/** The page with a library of a few sounds, no MIDI keyboard, and everything that is sent within hearing. */
// TRLC-LINKS: REQ-SND-776
export async function openScreen(who: Player, screen: Screen): Promise<void> {
  const { at, width, guitar, files = [], open = [] } = screen;
  const { page } = who;
  await around(page, screen);
  const few = { ...SHIPPED, sounds: SHIPPED.sounds.filter((s) => SMALL.has(s.slug)).map(unmeasured) };
  await page.route("**/library/index.json", (r) => r.fulfill({ json: few }));
  if (width) await page.setViewportSize({ width, height: 844 });
  await withFinder(page);
  await withEars(page);
  await page.goto("./#/library");
  await control(page, "Top / link Trial unit 0 items");
  for (const f of files) await step(who, `Sounds / button Import :: choose ${f}`);
  if (at !== "library") await page.goto(`./#/${at}`); // (WebKit loads the page anew when it is there already)
  for (const s of open) await step(who, s);
  if (guitar) await play(page, campfire(55, 0), "with the clicks");
}
/** The eight clicks and the warm-up have been played before. */
// TRLC-LINKS: REQ-SND-776, REQ-SND-974
async function knownGuitar(page: Page): Promise<void> {
  await invite(page);
  await page.addInitScript(() => localStorage.setItem("practice input default 0", '{"offset":0,"lean":0}'));
}
type Handle = Awaited<ReturnType<typeof control>>;
type Act = (h: Handle, what: string, who: Player) => Promise<unknown>;
/** These are played or chosen in another way: a list by its arrow keys, a piano key by its letter. */
const BY_POINTER_ONLY = ".snd,[data-note]";
/** Presses a button. By keyboard it has to take the focus, and the focus has to be somewhere afterwards. */
// TRLC-LINKS: REQ-SND-753, REQ-SND-776
async function press(h: Handle, { page, keys }: Player): Promise<void> {
  if (!keys || (await h.evaluate((e, not) => e.matches(not), BY_POINTER_ONLY))) return h.click();
  await h.waitForElementState("enabled"); // a control that is off takes no focus
  await h.focus();
  expect(await h.evaluate((e) => e === document.activeElement), "takes the focus").toBe(true);
  await h.press((await h.evaluate((e) => e.matches("[type=checkbox],[type=radio]"))) ? "Space" : "Enter");
  const lost = () => page.evaluate(() => document.activeElement === document.body);
  await expect.poll(lost, { message: "the focus is lost" }).toBe(false);
}
/** Gives files to the window that the act opens. */
// TRLC-LINKS: REQ-SND-776
async function giveFiles(page: Page, names: string, opens: () => Promise<void>): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await opens();
  await (await chooser).setFiles(await Promise.all(names.split(" ").map(fileOf)));
}
// TRLC-LINKS: REQ-SND-776
async function pick(h: Handle): Promise<void> {
  const list = (await h.evaluateHandle((e) => e.closest("select")!)).asElement()!;
  await list.selectOption(await h.evaluate((e) => ({ index: (e as unknown as HTMLOptionElement).index })));
}
const ACTS: Record<string, Act> = {
  click: (h, _, who) => press(h, who),
  pick,
  // An entry of a menu in a window, and the button that takes it over.
  confirm: async (h, button, who) => {
    await pick(h);
    await act(who, button);
  },
  // An entry of a menu that asks for a file.
  file: (h, names, { page }) => giveFiles(page, names, () => pick(h)),
  choose: (h, names, who) => giveFiles(who.page, names, () => press(h, who)),
  write: (h, text) => h.fill(text),
  type: async (h, text) => {
    await h.fill(text);
    await h.press("Tab");
  },
  key: async (h, keys) => {
    for (const k of keys.split(" ")) await h.press(k);
  },
};
// TRLC-LINKS: REQ-SND-776
async function act(who: Player, key: string, how = key.includes(" / option ") ? "pick" : "click"): Promise<void> {
  if (how === "look") return shows(who.page, [key]);
  const [verb, ...rest] = how.split(" ");
  await ACTS[verb](await control(who.page, key), rest.join(" "), who);
}
// TRLC-LINKS: REQ-SND-776
function step(who: Player, text: Step): Promise<void> {
  const [key, how] = text.split(" :: ");
  return act(who, key, how);
}

// --- looking ---
const SOON = { timeout: 25_000 };
/** Three times the longest build of these tables, 24 s, measured with twice as much work as the computer has cores. */
const BUILT = { timeout: 72_000 };
/** What comes of long work is looked for once more when the page says that the work has ended. */
// TRLC-LINKS: REQ-SND-776
async function afterWork(page: Page, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    await expect(page.locator(".jobline")).toHaveCount(0, BUILT);
    await check();
  }
}
// TRLC-LINKS: REQ-SND-776
async function arrives(page: Page, [to, want]: [string, unknown]): Promise<void> {
  const read = () => RECEIVERS[to as Receiver](page, want);
  await afterWork(page, () => {
    const check = expect.poll(read, { ...SOON, message: `arrives in ${to}` });
    return typeof want === "string" ? check.toBe(want) : check.toMatchObject(want as Record<string, unknown>);
  });
}
/** Is it so on the page? */
// TRLC-LINKS: REQ-SND-776
function isShown({ controls, texts }: Sight, want: string): boolean {
  if (want.startsWith("no ")) return !isShown({ controls, texts, telling: [] }, want.slice(3));
  const [key, ...rest] = want.split(" = ");
  const state = rest.join(" = ");
  const same = (x: string) => asPattern(key).test(x);
  if (state) return controls.some((c) => same(c.key) && c.state.some((x) => asPattern(state).test(x)));
  return IS_CONTROL.test(key) ? controls.some((c) => same(c.key)) : texts.some(same);
}
// TRLC-LINKS: REQ-SND-776
async function shows(page: Page, wants: string[]): Promise<void> {
  const missing = async () => {
    const sight = await look(page);
    return wants.filter((w) => !isShown(sight, w));
  };
  await afterWork(page, () => expect.poll(missing, { ...SOON, message: "is not shown" }).toEqual([]));
}
/** What is on the page and in no line of the table. */
// TRLC-LINKS: REQ-SND-776
export async function strangers(page: Page): Promise<string[]> {
  const { controls, telling } = await look(page);
  const without = (l: string[], known: RegExp[]) => l.filter((x) => !known.some((k) => k.test(x)));
  return [
    ...new Set([
      ...without(
        controls.map((c) => c.key),
        CONTROLS,
      ),
      ...without(telling, TEXTS),
    ]),
  ];
}
/** Does one line of the table and compares what comes of it. */
// TRLC-LINKS: REQ-SND-776
export async function keepsPromise(who: Player, line: Line): Promise<void> {
  const { control, as = control, open = [], sends = {}, shows: seen = [] } = line;
  for (const s of open) await step(who, s);
  if (as) await act(who, as, line.do);
  for (const s of Object.entries(sends)) await arrives(who.page, s);
  await shows(who.page, seen);
}
