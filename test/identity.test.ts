// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The signing key: it cannot be had again, so it is neither replaced nor overwritten by the way.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { hex } from "../src/lib/bytes.ts";
import { emptyStore, store } from "./fakestore.ts";

// TRLC-LINKS: REQ-SND-665
async function window() {
  vi.resetModules();
  const [app, all, { db }] = await Promise.all([
    import("../src/state/app.ts"),
    import("../src/state/identity.ts"),
    import("../src/state/db.ts"),
  ]);
  return { ...app, ...all, db };
}
const seedOf = (n: number) => new Uint8Array(32).fill(n);
const file = (n: number) => new File([hex(seedOf(n))], "a.key");
beforeEach(emptyStore);
const kept = () => (store.rows.get("kv")?.get("identity") as { seed: Uint8Array } | undefined)?.seed;

describe("another key", () => {
  // TRLC-LINKS: REQ-SND-665
  async function waitsForAnAnswer(): Promise<void> {
    const { useKeyFile, identity, coming, answerKey, db } = await window();
    await useKeyFile(file(1));
    expect(coming.value).toBeNull();
    await useKeyFile(file(2));
    expect(identity.value.seed).toEqual(seedOf(1));
    expect(coming.value).toEqual(seedOf(2));
    await answerKey(false);
    expect([identity.value.seed, coming.value]).toEqual([seedOf(1), null]);
    await useKeyFile(file(2));
    await answerKey(true);
    await db.get("kv", "identity");
    expect(kept()).toEqual(seedOf(2));
  }
  test("takes the place of the one in use only after a yes", waitsForAnAnswer);
  // TRLC-LINKS: REQ-SND-665
  async function thatIsTheSame(): Promise<void> {
    const { useKeyFile, coming, notices } = await window();
    await useKeyFile(file(1));
    await useKeyFile(file(1));
    expect(coming.value).toBeNull();
    expect(notices.value.at(-1)!.text).toBe("This is the key that you have already.");
  }
  test("that is the same one is no question", thatIsTheSame);
});
// TRLC-LINKS: REQ-SND-666
async function aKeyThatCannotBeRead(): Promise<void> {
  const before = await window();
  await before.useKeyFile(file(1));
  await before.db.get("kv", "identity");
  const { db, loadIdentity, saveIdentity, useKeyFile, unread, notices } = await window();
  vi.spyOn(db, "get").mockRejectedValueOnce(new Error("Broken."));
  await loadIdentity();
  expect(unread.value).toBe(true);
  expect(notices.value[0].text).toBe("Your name and key could not be read. Broken.");
  saveIdentity({ author: "Ada" });
  await useKeyFile(file(2));
  await db.get("kv", "identity");
  expect(kept()).toEqual(seedOf(1));
}
test("a key that cannot be read is not written over", aKeyThatCannotBeRead);
