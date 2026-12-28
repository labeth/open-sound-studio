// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The text that is open in Create, when the browser cannot keep it.
import { describe, expect, test, vi } from "vitest";
import { notices } from "../src/state/app.ts";
import {
  drafts,
  findDrafts,
  hasRoom,
  isKept,
  keepDraft,
  leaveDraft,
  leaveOpen,
  removeDraft,
  type Text,
  textsBeside,
} from "../src/state/draft.ts";

const TEXT: Text = {
  id: "mine:a",
  lang: "faust",
  ui: null,
  presets: [],
  saved: false,
  source: "process = _;",
  title: "A",
  values: {},
};
const REFUSED = "The browser cannot keep the text that is open. Save it as a file.";
// TRLC-LINKS: REQ-SND-755, REQ-SND-794
function toldOnce(): void {
  const told = () => notices.value.filter((n) => n.text === REFUSED).length;
  const full = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  keepDraft(TEXT);
  keepDraft(TEXT);
  expect(told()).toBe(1);
  full.mockRestore();
  keepDraft(TEXT);
  expect(localStorage.getItem("")).toContain("process = _;");
}
test("a browser that does not keep the open text is reported once, not after each word", toldOnce);

describe("a text that was left", () => {
  const all = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
  /** The storage takes so many characters in all. */
  // TRLC-LINKS: REQ-SND-794
  function roomFor(most: number) {
    const set = localStorage.setItem;
    return vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
      const others = all().reduce((n, x) => n + (x === k ? 0 : localStorage.getItem(x)!.length), 0);
      if (others + v.length > most) throw new DOMException("full", "QuotaExceededError");
      set.call(localStorage, k, v);
    });
  }
  // TRLC-LINKS: REQ-SND-794, REQ-SND-795
  function takesItsRoomAlong(): void {
    for (const k of all()) localStorage.removeItem(k);
    const large = { ...TEXT, source: "x".repeat(1000) };
    const limit = roomFor(1500);
    keepDraft(large);
    const left = leaveOpen(large);
    expect([isKept(left), all()]).toEqual([true, [left.key]]);
    expect(isKept(leaveDraft(large))).toBe(false);
    expect(hasRoom()).toBe(false);
    limit.mockRestore();
    expect(hasRoom()).toBe(true);
    expect(all()).toEqual([left.key]);
    drafts.value = [];
  }
  test("takes the room of the open one, when there is no other", takesItsRoomAlong);
  /** The locks of the browser, one of which another window has. */
  // TRLC-LINKS: REQ-SND-795
  async function withAWindowAt(place: string) {
    vi.resetModules();
    const held = [{ name: place }];
    const before = navigator;
    vi.stubGlobal("navigator", { locks: { query: async () => ({ held }), request: async () => {} } });
    const fresh = await import("../src/state/draft.ts");
    const app = await import("../src/state/app.ts");
    return { ...fresh, notices: app.notices, end: () => vi.stubGlobal("navigator", before) };
  }
  // TRLC-LINKS: REQ-SND-795
  async function isNotTakenFromAWindowThatHasIt(): Promise<void> {
    const w = await withAWindowAt("draft:a");
    const listed = { ...TEXT, key: "draft:a", at: 1 };
    w.drafts.value = [listed, { ...listed, key: "draft:b" }];
    localStorage.setItem("draft:a", JSON.stringify(TEXT));
    localStorage.setItem("draft:b", JSON.stringify({ ...TEXT, source: "newer", at: 2 }));
    await w.removeDraft(listed);
    expect(localStorage.getItem("draft:a")).not.toBeNull();
    expect(w.notices.value.at(-1)!.text).toBe("A is open in another window.");
    expect(await w.stillLeft(w.drafts.value[0])).toMatchObject({ key: "draft:b", source: "newer" });
    expect(await w.stillLeft({ ...listed, key: "draft:c" })).toMatchObject({ key: "draft:c" });
    w.end();
  }
  test("is not taken from a window that has it open, and is read as it is now", isNotTakenFromAWindowThatHasIt);
  // TRLC-LINKS: REQ-SND-669
  function isInTheFileAlsoFromOtherWindows(): void {
    for (const k of all()) localStorage.removeItem(k);
    localStorage.setItem("draft:x", JSON.stringify({ ...TEXT, title: "Theirs" }));
    localStorage.setItem("draft:y", JSON.stringify({ ...TEXT, title: "Saved", saved: true }));
    drafts.value = [{ ...TEXT, title: "Not kept", key: "draft:z", at: 1 }];
    expect(textsBeside().map((d) => d.title)).toEqual(["Theirs", "Not kept"]);
    for (const k of all()) localStorage.removeItem(k);
    drafts.value = [];
  }
  test("is among the texts of all windows", isInTheFileAlsoFromOtherWindows);
});
// TRLC-LINKS: REQ-SND-794, REQ-SND-795
function writtenOnceMoreAtTheEnd(): void {
  keepDraft(TEXT);
  localStorage.removeItem(""); // another window has taken it
  keepDraft(TEXT);
  expect(localStorage.getItem("")).toBeNull();
  keepDraft(TEXT, true);
  expect(localStorage.getItem("")).toContain("process = _;");
}
test("the open text is written when the window closes, whether it changed or not", writtenOnceMoreAtTheEnd);
// TRLC-LINKS: REQ-SND-795
function closingIsNoChange(): void {
  vi.useFakeTimers({ now: 1000 });
  keepDraft({ ...TEXT, title: "Changed at 1000" });
  vi.setSystemTime(2000);
  keepDraft({ ...TEXT, title: "Changed at 1000" }, true);
  expect(JSON.parse(localStorage.getItem("")!)).toMatchObject({ at: 1000 });
  keepDraft(TEXT);
  expect(JSON.parse(localStorage.getItem("")!)).toMatchObject({ at: 2000 });
  vi.useRealTimers();
}
test("a text keeps the time of its last change when its window closes", closingIsNoChange);

// TRLC-LINKS: REQ-SND-668
async function withoutStorage(): Promise<void> {
  notices.value = [];
  const kept = globalThis.localStorage;
  const blocked = {
    configurable: true,
    get: () => {
      throw new DOMException("Not allowed.", "SecurityError");
    },
  };
  Object.defineProperty(globalThis, "localStorage", blocked);
  Object.defineProperty(globalThis, "sessionStorage", blocked);
  expect(await findDrafts()).toBeNull();
  keepDraft(TEXT);
  await removeDraft(leaveDraft(TEXT));
  keepDraft(null);
  expect(notices.value.map((n) => n.text)).toEqual([REFUSED]);
  vi.stubGlobal("localStorage", kept);
}
test("a browser that refuses its storage does not stop the studio", withoutStorage);
