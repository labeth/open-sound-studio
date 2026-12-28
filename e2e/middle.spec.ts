// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Lists in which a place counts: what is done to an element that is neither the first nor the last leaves
// the others as they were, in their order.
import { expect } from "@playwright/test";
import { type Args, open, rig } from "./helpers.ts";
import { test } from "./trace.ts";

const SOUNDS = ["Buzz Distortion", "Open Crunch", "Woody 4x12", "Tape Echo"];
// TRLC-LINKS: REQ-SND-742, REQ-SND-753
async function chain({ page }: Args): Promise<void> {
  await rig(page, SOUNDS);
  const names = page.locator(".blk .face b");
  const [buzz, crunch, woody, echo] = SOUNDS;
  await expect(names).toHaveText(SOUNDS);
  await page.locator(".blk .face").nth(1).press("Alt+ArrowRight");
  await expect(names).toHaveText([buzz, woody, crunch, echo]);
  await page.locator(".blk .face").nth(2).press("Alt+ArrowLeft");
  await expect(names).toHaveText(SOUNDS);
  await page.getByRole("button", { name: "Add a sound at place 3", exact: true }).click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("searchbox").fill("clean boost");
  await picker.locator("li .take").first().click();
  await expect(names).toHaveText([buzz, crunch, "Clean Boost", woody, echo]);
  await page.locator(".blk .face").nth(3).press("Delete");
  await expect(names).toHaveText([buzz, crunch, "Clean Boost", echo]);
}
test("a sound in the middle of a chain is moved, put in and taken out", chain);

// TRLC-LINKS: REQ-SND-744
async function snapshot({ page }: Args): Promise<void> {
  await rig(page, ["overdrive"]);
  const all = page.getByRole("group", { name: "Snapshots" });
  for (const n of [2, 3])
    await all
      .getByRole("button")
      .nth(n - 1)
      .click();
  await all.getByRole("button").nth(1).click();
  await all.getByRole("button", { name: "Rename this snapshot" }).click();
  await all.getByRole("textbox").fill("Solo");
  await all.getByRole("textbox").press("Enter");
  await expect(all.getByRole("button").nth(1)).toHaveText("2Solo");
  await expect(all.getByRole("button").nth(0)).toHaveText("1Snapshot 1");
  await expect(all.getByRole("button").nth(2)).toHaveText("3Snapshot 3");
}
test("a snapshot in the middle is named", snapshot);

// TRLC-LINKS: REQ-SND-747
async function pattern({ page }: Args): Promise<void> {
  await open(page, "presets");
  await page.getByRole("button", { name: "Open Club Pulse", exact: true }).click();
  await page.locator(".end.source").click();
  const song = page.locator(".order .chip");
  for (const n of [2, 3]) {
    await page.getByRole("button", { name: "New pattern" }).click();
    await page.getByRole("button", { name: "Add the shown pattern" }).click();
    await expect(song.last()).toHaveText(`${n}`);
  }
  await expect(song).toHaveText(["1", "2", "3"]);
  const steps = page.getByRole("spinbutton", { name: "Steps" });
  const show = (n: string) => page.getByLabel("Pattern", { exact: true }).getByText(n, { exact: true }).click();
  await show("2");
  await steps.fill("8");
  await steps.press("Tab");
  for (const [n, count] of [
    ["1", "16"],
    ["2", "8"],
    ["3", "16"],
  ]) {
    await show(n);
    await expect(steps).toHaveValue(count);
  }
  await song.nth(1).click();
  await expect(song).toHaveText(["1", "3"]);
}
test("a pattern in the middle of a song is taken out", pattern);
