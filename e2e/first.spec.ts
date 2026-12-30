// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The very first visit, and the page as plain files: in a folder of a server, and with its licences.
import { expect, type Page, test } from "@playwright/test";
import licences from "../src/licences.json" with { type: "json" };
import type { Args } from "./helpers.ts";

const NOTICE =
  "This is an independent, unofficial project for the Line 6 Helix LT. It is not affiliated with, endorsed by or approved by Line 6 or Yamaha Guitar Group. Line 6 and Helix are trademarks of their owners and are used here only to say which unit this is for. Everything here is delivered as is, without any warranty; see the LICENSE file. None of this firmware has ever run on a real unit. It may damage a unit, and sound can suddenly be very loud.";
const TITLE = "Begin quietly, and do not load anything onto a real unit yet";
const words = (page: Page) => page.getByText(TITLE);
// TRLC-LINKS: REQ-SND-994
async function areSaidOnce({ page }: Args): Promise<void> {
  await page.goto("./#/library");
  await expect(words(page)).toBeVisible();
  await page.goto("./#/practice");
  await expect(words(page), "on every page").toBeVisible();
  await page.reload();
  await expect(words(page), "as long as nobody has read them").toBeVisible();
  await page.getByRole("button", { name: "I have read this" }).click();
  await expect(words(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(words(page)).toHaveCount(0);
}
test("the first words are said until they are read, and not again", areSaidOnce);
// TRLC-LINKS: REQ-SND-757, REQ-SND-994
async function theWholeStory({ page }: Args): Promise<void> {
  await page.goto("./#/library");
  await page.getByRole("button", { name: "Read why" }).click();
  const about = page.getByRole("dialog", { name: "About Sound Studio" });
  await expect(about).toContainText("can make it unusable for good, and may damage it");
  await expect(about).toContainText("harm speakers and hearing");
  for (const [name, holds] of [
    ["the LICENSE file", "GNU GENERAL PUBLIC LICENSE"],
    ["The licences and copyright lines of all of them", "Third-party"],
  ]) {
    const at = await about.getByRole("link", { name }).getAttribute("href");
    const r = await page.request.get(at!);
    expect(r.ok(), at!).toBe(true);
    expect((await r.text()).toLowerCase()).toContain(holds.toLowerCase());
  }
}
test("About tells the dangers and has the licences as files", theWholeStory);
/** What is in the page beside the packages of licences.json. */
const MORE = [
  "Open Sans Semibold",
  "libsharc-rt",
  "hxtra",
  "flate2",
  "zlib-rs",
  "crc32fast",
  "Rust's standard library",
  "musl, the C library",
  "libc++ of LLVM",
];
// TRLC-LINKS: REQ-SND-1003
async function everyPartHasItsText({ page }: Args): Promise<void> {
  const text = await (await page.request.get("./THIRD-PARTY.txt")).text();
  for (const { name } of licences.libraries) expect(text, name).toContain(`\n${name} `);
  for (const name of MORE) expect(text, name).toContain(`\n${name}`);
  for (const words of [
    "SIL OPEN FONT LICENSE",
    "The Archivo Project Authors",
    "Google Corporation",
    "Marijn Haverbeke",
    "Derek Bui",
  ])
    expect(text).toContain(words);
}
test("the file of the licences has the text of every part", everyPartHasItsText);
// TRLC-LINKS: REQ-SND-757, REQ-SND-994
async function theNoticeIsWhole({ page }: Args): Promise<void> {
  await page.goto("./#/library");
  const notice = page.locator(".firstwords");
  await expect(notice).toContainText(NOTICE);
  await page.getByRole("button", { name: "Read why" }).click();
  const about = page.getByRole("dialog", { name: "About Sound Studio" });
  await expect(about).toContainText(NOTICE);
  const source = about.getByRole("link", { name: "The source of exactly this page" });
  await expect(source).toHaveAttribute("href", /\/open-sound-studio\/tree\/[0-9a-f]{40}$/);
}
test("the notice is said word for word, and About leads to the source of this page", theNoticeIsWhole);
// TRLC-LINKS: REQ-SND-1007
async function theDataSetHasItsCredit({ page }: Args): Promise<void> {
  const text = await (await page.request.get("./THIRD-PARTY.txt")).text();
  await page.goto("./#/library");
  await page.getByRole("button", { name: "Read why" }).click();
  const about = page.getByRole("dialog", { name: "About Sound Studio" });
  await expect(about).toContainText("was trained on recordings of this data set");
  for (const { name, licence, source, terms, file } of licences.data) {
    await expect(about.getByRole("listitem").filter({ hasText: name })).toContainText(licence);
    await expect(about.locator(`a[href="${terms}"]`)).toBeVisible();
    for (const part of [source, terms, file]) expect(text, name).toContain(part);
  }
}
test("the data set that the practice mode was trained on has its credit", theDataSetHasItsCredit);
