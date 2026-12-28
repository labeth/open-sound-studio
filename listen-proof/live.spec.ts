// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Recordings played into the studio's page as if a guitar were on its audio input: in real time, in the browser, with
// the delay measured by the eight clicks first. For players that the network has never heard.
//   EVENTS=... STRUMS=... PLAYER=02 PART=0 PARTS=8 npx playwright test -c CONFIG listen-proof/live.spec.ts
import { expect, type Page, test } from "@playwright/test";
import { invite, play, said } from "../e2e/guitarist.ts";
import { TUNING } from "../src/lib/practice/song.ts";
import { RATE } from "../src/lib/practice/spectrum.ts";
import { faster, hands, plansFor, takesFrom } from "./patternruns.ts";
import { type Plan, perform, type Take } from "./perform.ts";
import { CHANGES } from "./strumruns.ts";
import { print, tally } from "./tally.ts";
import { dice } from "./trials.ts";

const { EVENTS = "", STRUMS = "", PLAYER = "", PART = "0", PARTS = "1", RUNS = "2", HOW = "one" } = process.env;
const LATE = 0.07; // seconds that everything comes after the click
const CLICK = 0.75; // seconds between two clicks of the page
const SHAPES = /(["'`])(?:320003|x32010|xx0232)\1(?=\s*\])/g;

/** Frets for the pitches of a chord. */
// TRLC-LINKS: REQ-SND-912
function shapeOf({ chord }: Take): string {
  const frets = TUNING.map((open, s) => {
    const note = chord.find(([, string]) => string === s);
    return note ? note[0] - open : "x";
  });
  return frets.join("-");
}
/** The page's exercise with the chord of the recording in place of its own ones, at the tempo of the plan. */
// TRLC-LINKS: REQ-SND-912
async function withChord(page: Page, shape: string, bpm: number): Promise<void> {
  await page.route("**/assets/*.js", async (r) => {
    const reply = await r.fetch();
    const text = (await reply.text()).replace(SHAPES, `$1${shape}$1`).replaceAll(/(tempo["'`]?:)70\b/g, `$1${bpm}`);
    await r.fulfill({ response: reply, body: text });
  });
}
/** `seconds` of silence before a sound at 12 kHz, for the page at 48 kHz. */
// TRLC-LINKS: REQ-SND-912
function after(seconds: number, x: Float32Array): Float32Array {
  const y = faster(x);
  const all = new Float32Array(Math.round(seconds * 48_000) + y.length);
  all.set(y, all.length - y.length);
  return all;
}
/** One string of the recording on each of the eight clicks. */
// TRLC-LINKS: REQ-SND-912
function plucks({ scene }: Take): Float32Array {
  const [string, start] = [...scene.starts].sort(([a], [b]) => b - a)[0];
  const from = Math.round((start - 0.004) * RATE);
  const one = scene.x[string].slice(from, from + 0.35 * RATE);
  const top = one.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const x = new Float32Array(13 * CLICK * RATE);
  for (let i = 0; i < 8; i++)
    x.set(
      one.map((v, k) => ((0.4 * v) / top) * Math.min(1, (one.length - k) / 600)),
      Math.round((4 + i) * CLICK * RATE),
    );
  return x;
}
// TRLC-LINKS: REQ-SND-912
async function getReady(page: Page, t: Take, plan: Plan): Promise<void> {
  await invite(page);
  await withChord(page, shapeOf(t), plan.bpm);
  await page.goto("./#/practice");
  await page
    .getByRole("button", { name: /Changing between G, C and D/ })
    .first()
    .click();
  await page.getByRole("button", { name: plan.pattern.name, exact: true }).click();
  await page.getByRole("button", { name: "G and C" }).click();
  await page.getByRole("slider", { name: "Tempo in percent" }).fill("100");
  await expect(page.getByText(`${plan.bpm} beats a minute`)).toBeVisible();
  await page.getByRole("button", { name: "Listen to my guitar" }).click();
  await expect(page.getByText("Not measured yet")).toBeVisible();
  await play(page, after(LATE, plucks(t)), "with the clicks");
  await page.getByRole("button", { name: "Play along with eight clicks" }).click();
  await expect(page.getByText(/\d+ ms from click to string/)).toBeVisible({ timeout: 25_000 });
}
const PITCH = / cents /;
/** A guitar out of tune: each strum by itself, since the change of pitch makes a sound longer or shorter, and the player
 *  would come behind the beat with it. */
// TRLC-LINKS: REQ-SND-912
function retuned(hand: Take[], change: string): Take[] {
  if (!PITCH.test(change)) return hand;
  const strings = ({ x }: Take["scene"]) => x.map((s) => CHANGES[change](s, dice("")));
  return hand.map((t) => ({ ...t, scene: { ...t.scene, x: strings(t.scene) } }));
}
/** What the page after playing calls wrong, wherever it does. */
// TRLC-LINKS: REQ-SND-912
async function wrongOn(page: Page): Promise<string> {
  const signs = ["wrong", "missed", "early", "late"].map((s) => `.marksheet li:not(.zero)[data-sign="${s}"]`);
  const all = page.locator([...signs, ".outcome.bad"].join());
  const names = await all.evaluateAll((found) => found.map((e) => e.getAttribute("data-sign") ?? "a step"));
  return names.length ? [...new Set(names)].join(", ") : "nothing wrong";
}
/** Plays one performance to the page; what its listener said, and the advice on the page. */
// TRLC-LINKS: REQ-SND-912
async function heardOf(page: Page, hand: Take[], { plan, i }: { plan: Plan; i: number }) {
  const [t] = hand;
  const lead = (plan.pattern.beats * 60) / plan.bpm;
  const names = Object.keys(CHANGES);
  const change = names[dice(`${t.name} ${plan.pattern.id} ${plan.mistake} ${i}`)(names.length)];
  const done = perform(retuned(hand, change), plan, lead);
  const x = PITCH.test(change) ? done.x : CHANGES[change](done.x, dice(t.name));
  await said(page);
  await play(page, after(LATE, x), "with the clicks");
  await page.getByRole("button", { name: /^(Start|Play again)$/ }).click();
  await expect(page.locator(".counts")).toBeVisible({ timeout: 60_000 });
  const told = await said(page);
  const title = await page.locator(".coach h3").first().innerText();
  return { done, told, change, title: `${title}\t${await wrongOn(page)}` };
}
const all = EVENTS ? hands(takesFrom(EVENTS, STRUMS, PLAYER), HOW === "varied") : [];
const mine = all
  .map((hand, n) => ({ hand, plans: plansFor(n), n }))
  .filter(({ n, plans }) => {
    return plans[0].pattern.beats === 4 && n % Number(PARTS) === Number(PART);
  });
type Session = (typeof mine)[number];
// TRLC-LINKS: REQ-SND-912
async function aSession(page: Page, { hand, n, plans }: Session): Promise<void> {
  await getReady(page, hand[0], plans[0]);
  const wrong = plans.slice(1);
  for (let i = 0; i < Number(RUNS); i++) {
    // Every other one is played as written: that these are told so is what counts most.
    const plan = i % 2 ? wrong[(n + i) % wrong.length] : plans[0];
    const { done, told, change, title } = await heardOf(page, hand, { plan, i });
    const pattern = tally({ plan, done, told });
    const what = `${plan.mistake}${plan.only === null ? "" : " once"}`;
    console.log(["CASE", hand[0].name, plan.pattern.id, plan.bpm, change, what, pattern, title].join("\t"));
  }
}
for (const s of mine) test(`${s.hand[0].name}: ${s.plans[0].pattern.name}`, ({ page }) => aSession(page, s));
test.afterAll(print);
