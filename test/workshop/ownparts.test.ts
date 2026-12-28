// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// The parts that the player keeps: they are stored, and what is done to them can be undone.
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { OwnPart } from "../../src/workshop/ownpart.ts";

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../../src/lib/faust.ts", () => import("../faustmock.ts"));
vi.mock("../../src/state/db.ts", () => ({
  persistent: { value: true },
  db: {
    get: async (_: string, key: string) => store.get(key),
    all: async () => [],
    put: async (_: string, key: string, v: unknown) => void store.set(key, structuredClone(v)),
    del: async () => {},
    onChange: () => {},
  },
}));
const { dropPart, keepPart, openPart, ownParts, partNotes, takeParts } = await import("../../src/state/ownparts.ts");
const { partFile } = await import("../../src/lib/partfile.ts");
const { redo, undo } = await import("../../src/state/undo.ts");

const part = (id: string, title = id): OwnPart => ({
  ...{ id, title, says: "", author: "Ada", license: "MIT", text: "borrowed = *(2);\n", files: [] },
  ...{ nIn: 1, nOut: 1, keys: [], made: 1 },
});
const titles = () => ownParts.value.map((p) => p.title);
beforeEach(() => {
  store.clear();
  partNotes.take(undefined);
});

describe("a part that is kept", () => {
  // TRLC-LINKS: REQ-SND-990
  async function isThereNextTime(): Promise<void> {
    keepPart(part("a"));
    keepPart(part("b"));
    await vi.waitFor(() => expect(store.get("own parts")).toHaveLength(2));
    partNotes.take(undefined);
    await partNotes.load();
    expect(ownParts.value).toEqual([part("a"), part("b")]);
  }
  test("is there at the next visit", isThereNextTime);
  // TRLC-LINKS: REQ-SND-990
  function comesBackToItsPlace(): void {
    for (const id of ["a", "b", "c"]) keepPart(part(id));
    dropPart("b");
    expect(titles()).toEqual(["a", "c"]);
    undo();
    expect(titles()).toEqual(["a", "b", "c"]);
    redo();
    expect(titles()).toEqual(["a", "c"]);
    dropPart("b"); // (it is gone already)
    expect(titles()).toEqual(["a", "c"]);
  }
  test("comes back to its place when it was removed by mistake", comesBackToItsPlace);
  // TRLC-LINKS: REQ-SND-990
  function takesItsOwnPlace(): void {
    for (const p of [part("a"), part("b"), part("a", "a, softer")]) keepPart(p);
    expect(titles()).toEqual(["a, softer", "b"]);
    undo();
    expect(titles()).toEqual(["a", "b"]);
    undo();
    expect(titles()).toEqual(["a"]);
    redo();
    redo();
    expect(titles()).toEqual(["a, softer", "b"]);
  }
  test("is replaced by its new version, and has the old one back", takesItsOwnPlace);
});

describe("a part from outside", () => {
  // TRLC-LINKS: REQ-SND-991
  async function isOnlyRead(): Promise<void> {
    const r = await openPart(new File([partFile(part("a"))], "a.part.json"));
    expect(r).toMatchObject({ ok: true, part: { title: "a", stranger: true } });
    expect(titles()).toEqual([]);
    const large = await openPart(new File([new Uint8Array(1_000_001)], "a.part.json"));
    expect(large).toEqual({ ok: false, why: "The file is too large for a part." });
  }
  test("is read, and kept only when the player says so", isOnlyRead);
  // TRLC-LINKS: REQ-SND-670, REQ-SND-991
  async function fromAllThatWasSaved(): Promise<void> {
    keepPart(part("a"));
    const harm = { ...part("c"), text: 'borrowed = ffunction(float f(float), "x.h", "");' };
    const added = await takeParts([part("a", "older"), part("b"), harm, 7, { id: "d" }]);
    expect(added).toBe(1);
    expect(titles()).toEqual(["a", "b"]);
    expect(await takeParts("x")).toBe(0);
  }
  test("is taken from a file with the player's work when it is not here and is right", fromAllThatWasSaved);
});
