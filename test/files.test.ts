// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A file is said to be saved when it is, and not before.
import { beforeEach, expect, test, vi } from "vitest";
import { notices } from "../src/state/app.ts";
import { giveFile, pickFiles } from "../src/state/files.ts";

const app = vi.hoisted(() => ({ native: false, command: vi.fn() }));
vi.mock("../src/lib/shell.ts", () => ({ isNative: () => app.native, command: app.command }));
beforeEach(() => void (notices.value = []));

// TRLC-LINKS: REQ-SND-673
async function inTheApp(): Promise<void> {
  app.native = true;
  app.command.mockResolvedValue("/media/ada/sounds/a (2).dsp");
  await giveFile("é", "a.dsp");
  expect(app.command).toHaveBeenCalledWith("save_file", { name: "a.dsp", data: new Uint8Array([0xc3, 0xa9]) });
  expect(notices.value.at(-1)!.text).toBe("Saved as /media/ada/sounds/a (2).dsp");
}
test("the app says where the file is", inTheApp);
// TRLC-LINKS: REQ-SND-673
async function whenTheAppCannot(): Promise<void> {
  app.native = true;
  app.command.mockRejectedValue("The disk is full.");
  await expect(giveFile("a", "a.dsp")).rejects.toThrow("a.dsp was not saved. The disk is full.");
  expect(notices.value).toEqual([]);
}
test("a file that the app could not write is not called saved", whenTheAppCannot);
// TRLC-LINKS: REQ-SND-673
async function inABrowser(): Promise<void> {
  app.native = false;
  const a = { click: vi.fn() };
  vi.stubGlobal("document", { createElement: () => a });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  await giveFile("a", "a.dsp", "Do not share it.");
  expect(a).toMatchObject({ href: "blob:x", download: "a.dsp" });
  expect(a.click).toHaveBeenCalled();
  expect(notices.value.at(-1)!.text).toBe("a.dsp goes to the downloads of your browser. Do not share it.");
}
test("a browser is given the file, and nothing more is said", inABrowser);
// TRLC-LINKS: REQ-SND-726
async function heldWhileOpen(): Promise<void> {
  const held = new Set<unknown>();
  const field: Partial<HTMLInputElement> = { click: vi.fn(), remove: () => held.delete(field) };
  vi.stubGlobal("document", { createElement: () => field, body: { append: (x: unknown) => held.add(x) } });
  const chosen = pickFiles(".ohx");
  expect(held.has(field), "in the page while the window is open").toBe(true);
  const files = [new File(["a"], "a.ohx")];
  Object.assign(field, { files });
  (field.onchange as () => void)();
  expect(await chosen).toEqual(files);
  expect(held.size).toBe(0);
  void pickFiles();
  (field.oncancel as () => void)();
  expect(held.size, "after no choice").toBe(0);
}
test("the field that asks for a file stays in the page until there is an answer", heldWhileOpen);
