// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// What the authors say of the parts, read from a server that answers an unknown name with the start page.
import { beforeAll, expect, test, vi } from "vitest";
import { notices } from "../../src/state/app.ts";
import { loadLibrary } from "../../src/state/library.ts";
import { authorOf, readAuthors } from "../../src/workshop/author.ts";
import { parse } from "../../src/workshop/parse.ts";

const FILES: Record<string, unknown> = {
  "library/index.json": { libs: ["ours.lib"], sounds: [] },
  "library/functions.json": [["fi.lowpass", "_ : lowpass(N, fc) : _", "A low-pass."]],
};
const OURS = "// Makes it warm.\nwarm(x) = x;";
const PROGRAM = parse('gl = library("ours.lib");\nown = library("shape.lib");\nprocess = gl.warm : own.soft;');
const asked: string[] = [];
// TRLC-LINKS: REQ-SND-968
async function serve(path: string): Promise<Response> {
  asked.push(path);
  if (path === "library/lib/ours.lib") return new Response(OURS);
  return FILES[path] ? Response.json(FILES[path]) : new Response("<!doctype html><title>Sound Studio</title>");
}
beforeAll(() => void vi.stubGlobal("fetch", serve));
// TRLC-LINKS: REQ-SND-968
async function onlyOurFilesAreAskedFor(): Promise<void> {
  readAuthors(PROGRAM); // the library is not there yet
  await loadLibrary();
  readAuthors(PROGRAM);
  await vi.waitFor(() => expect(authorOf(PROGRAM, "gl.warm")?.text).toBe("Makes it warm."));
  expect(authorOf(PROGRAM, "own.soft")).toBeNull();
  expect(asked).not.toContain("library/lib/shape.lib");
  expect(notices.value).toEqual([]);
}
test("a file that a sound carries itself is not asked for, and no fault is told", onlyOurFilesAreAskedFor);
